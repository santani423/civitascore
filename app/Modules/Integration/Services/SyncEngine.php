<?php

namespace Modules\Integration\Services;

use App\Models\User;
use App\Support\Http\Exceptions\ConflictException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Contracts\OperationRequest;
use Modules\Integration\Enums\AccessStatus;
use Modules\Integration\Enums\CapabilityVerification;
use Modules\Integration\Enums\ConnectionStatus;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Enums\OperationType;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Exceptions\IntegrationException;
use Modules\Integration\Jobs\ProcessSyncRecord;
use Modules\Integration\Models\IntegrationApproval;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Models\IntegrationSyncBatch;
use Modules\Integration\Models\IntegrationSyncRecord;
use Modules\Integration\Sources\EntitySourceRegistry;
use Modules\Integration\Support\AsTenant;
use Modules\Integration\Support\CorrelationId;
use Modules\Integration\Support\LogSanitizer;
use Throwable;

/**
 * Mesin sinkronisasi:
 *   Modul → EntitySource → Mapping/Validasi → Batch (preview) → Approval
 *   (maker-checker untuk operasi tulis) → Queue → Adapter → Respons →
 *   External Ref → Status → Audit → Rekonsiliasi.
 *
 * Jaminan:
 * - SYNCED hanya bila provider mengonfirmasi sukses DAN mengembalikan ID
 *   eksternal (atau kunci komposit) yang tersimpan sebagai external ref.
 * - Idempotency key = hash(provider, env, operasi, entitas, id, payload):
 *   payload identik tidak dikirim dua kali.
 * - Data provider tidak pernah menimpa data kampus; perbedaan → CONFLICT.
 * - Status SENT tanpa respons (worker mati) → NEEDS_MANUAL_REVIEW, tidak
 *   dikirim ulang otomatis.
 */
class SyncEngine
{
    public const LEASE_MINUTES = 10;

    public const DEFAULT_MAX_BATCH = 500;

    public const DISABLED_POSTPONE_MINUTES = 15;

    /** Record yang dianggap "sudah/sedang dikirim" untuk deduplikasi. */
    private const DEDUP_STATUSES = [
        SyncStatus::PendingApproval, SyncStatus::Approved, SyncStatus::Queued, SyncStatus::Sent,
        SyncStatus::Accepted, SyncStatus::Synced, SyncStatus::RetryWait,
    ];

    private const IN_FLIGHT = [SyncStatus::Approved, SyncStatus::Queued, SyncStatus::Sent, SyncStatus::RetryWait];

    public function __construct(
        private readonly ProviderRegistry $registry,
        private readonly MappingService $mapper,
        private readonly EntitySourceRegistry $sources,
        private readonly IntegrationAuditor $auditor,
    ) {}

    /**
     * Pratinjau tanpa menyimpan apa pun. Boleh memakai mapping DRAFT dan
     * provider yang belum terhubung — untuk menyiapkan data.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function preview(IntegrationProvider $provider, IntegrationMapping $mapping, array $filters, int $limit = 20): array
    {
        $this->assertMappingBelongs($provider, $mapping);
        $source = $this->sources->get($mapping->internal_entity);
        $query = $source->query($filters);
        $total = (clone $query)->count();
        $rows = [];
        $valid = 0;

        foreach ($query->limit(max(1, min(100, $limit)))->get() as $model) {
            $mapped = $this->mapper->map($mapping, $provider, $provider->environment, $source, $model);
            $outcome = $mapped->valid() ? $this->outcome($provider, $mapping, $mapped->internalId, $mapped->hash) : ['state' => 'invalid', 'message' => null];
            $valid += $mapped->valid() ? 1 : 0;

            $rows[] = [
                'internal_id' => $mapped->internalId,
                'label' => $mapped->label,
                'valid' => $mapped->valid(),
                'errors' => $mapped->errors,
                'payload' => $this->mapper->maskPayload($mapping, $mapped->payload),
                'key' => $this->mapper->maskPayload($mapping, $mapped->key),
                'payload_hash' => $mapped->hash,
                'state' => $outcome['state'],
                'state_message' => $outcome['message'],
            ];
        }

        return [
            'total_matching' => $total,
            'sampled' => count($rows),
            'valid_in_sample' => $valid,
            'invalid_in_sample' => count($rows) - $valid,
            'environment' => $provider->environment->value,
            'mapping_version' => $mapping->version,
            'mapping_status' => $mapping->status->value,
            'rows' => $rows,
        ];
    }

    /** @param  array<string, mixed>  $filters */
    public function createBatch(IntegrationProvider $provider, IntegrationMapping $mapping, array $filters, ?User $actor, string $trigger = 'manual'): IntegrationSyncBatch
    {
        $this->assertMappingBelongs($provider, $mapping);

        if ($mapping->status !== MappingStatus::Active) {
            throw new ConflictException('Mapping belum aktif. Tinjau dan aktifkan mapping sebelum membuat batch.', 'MAPPING_NOT_ACTIVE');
        }

        $this->assertProviderReady($provider, $mapping);

        if ((string) $mapping->api_version !== (string) $provider->api_version) {
            throw new ConflictException("Versi API mapping ({$mapping->api_version}) berbeda dengan versi provider ({$provider->api_version}). Perbarui & aktifkan mapping untuk versi ini.", 'API_VERSION_MISMATCH');
        }

        $source = $this->sources->get($mapping->internal_entity);
        $query = $source->query($filters);
        $count = (clone $query)->count();
        $max = (int) $provider->setting('max_batch_size', self::DEFAULT_MAX_BATCH);

        if ($count === 0) {
            throw new ConflictException('Tidak ada data yang cocok dengan filter.', 'EMPTY_SELECTION');
        }

        if ($count > $max) {
            throw new ConflictException("Pilihan berisi {$count} data; batas satu batch {$max}. Persempit filter.", 'BATCH_TOO_LARGE');
        }

        $environment = $provider->environment;

        $batch = DB::transaction(function () use ($provider, $mapping, $filters, $actor, $trigger, $source, $query, $environment): IntegrationSyncBatch {
            $batch = IntegrationSyncBatch::create([
                'integration_provider_id' => $provider->id,
                'provider_code' => $provider->code,
                'environment' => $environment,
                'internal_entity' => $mapping->internal_entity,
                'external_entity' => $mapping->external_entity,
                'operation_type' => $mapping->operation_type,
                'integration_mapping_id' => $mapping->id,
                'mapping_version' => $mapping->version,
                'api_version' => $provider->api_version,
                'trigger' => $trigger,
                'status' => SyncStatus::LocalDraft,
                'correlation_id' => CorrelationId::new(),
                'selection' => $filters,
                'created_by' => $actor?->id,
            ]);

            $seen = [];

            foreach ($query->lazy(100) as $model) {
                $mapped = $this->mapper->map($mapping, $provider, $environment, $source, $model);

                if (isset($seen[$mapped->internalId])) {
                    continue;
                }

                $seen[$mapped->internalId] = true;
                $id = (string) Str::ulid();
                $idempotencyKey = MappingService::idempotencyKey($provider->code, $environment, $mapping->external_entity, $mapping->internal_entity, $mapped->internalId, $mapped->hash);

                $attributes = [
                    'integration_sync_batch_id' => $batch->id,
                    'provider_code' => $provider->code,
                    'environment' => $environment,
                    'internal_entity' => $mapping->internal_entity,
                    'internal_id' => $mapped->internalId,
                    'internal_label' => $mapped->label,
                    'external_entity' => $mapping->external_entity,
                    'operation_type' => $mapping->operation_type,
                    'payload_hash' => $mapped->hash,
                    'idempotency_key' => $idempotencyKey,
                    'correlation_id' => CorrelationId::forRecord($batch->correlation_id, $id),
                    'api_version' => $provider->api_version,
                ];

                $outcome = $mapped->valid() ? $this->outcome($provider, $mapping, $mapped->internalId, $mapped->hash) : null;

                if ($outcome === null) {
                    $attributes += ['status' => SyncStatus::FailedValidation, 'validation_errors' => $mapped->errors];
                } elseif ($outcome['state'] === 'unchanged') {
                    $attributes += ['status' => SyncStatus::Cancelled, 'last_error_code' => 'UNCHANGED', 'last_error_message' => $outcome['message']];
                } elseif ($duplicate = $this->findDuplicate($idempotencyKey)) {
                    $attributes += ['status' => SyncStatus::Cancelled, 'duplicate_of_id' => $duplicate->id,
                        'last_error_code' => 'DUPLICATE', 'last_error_message' => 'Payload identik sudah diproses/dalam antrean (record '.$duplicate->id.').'];
                } elseif ($outcome['state'] === 'conflict') {
                    $attributes += ['status' => SyncStatus::Conflict, 'last_error_code' => IntegrationErrorCode::Conflict->value, 'last_error_message' => $outcome['message'], 'payload' => $mapped->payload, 'key_payload' => $mapped->key];
                } else {
                    $attributes += ['status' => SyncStatus::Validated, 'payload' => $mapped->payload, 'key_payload' => $mapped->key];
                }

                (new IntegrationSyncRecord)->forceFill(['id' => $id])->fill($attributes)->save();
            }

            return $this->refreshBatch($batch);
        });

        $this->auditor->record('batch.created', $provider->code, $batch, [
            'environment' => $environment->value, 'internal_entity' => $mapping->internal_entity, 'external_entity' => $mapping->external_entity,
            'mapping_version' => $mapping->version, 'trigger' => $trigger, 'filters' => $filters,
            'total' => $batch->total_records, 'valid' => $batch->valid_records, 'invalid' => $batch->invalid_records,
        ], $batch->correlation_id, $actor);

        return $batch;
    }

    /** Ajukan batch: operasi tulis → menunggu persetujuan; baca/tautkan → langsung antre. */
    public function submit(IntegrationSyncBatch $batch, ?User $actor): IntegrationSyncBatch
    {
        $this->assertBatchStatus($batch, [SyncStatus::Validated]);
        $provider = $this->providerOf($batch);
        $this->assertProviderReady($provider, $batch->mapping);

        if ($batch->operation_type->writes()) {
            DB::transaction(function () use ($batch): void {
                $batch->records()->where('status', SyncStatus::Validated->value)->update(['status' => SyncStatus::PendingApproval->value, 'updated_at' => Carbon::now()]);
                $batch->forceFill(['status' => SyncStatus::PendingApproval, 'submitted_at' => Carbon::now()])->save();
            });
            $this->auditor->record('batch.submitted', $batch->provider_code, $batch, ['records' => $batch->valid_records], $batch->correlation_id, $actor);

            return $batch->refresh();
        }

        $batch->forceFill(['submitted_at' => Carbon::now()])->save();

        return $this->queue($batch, $actor, 'Operasi baca/tautkan — tidak mengubah data provider; disetujui otomatis.', system: true);
    }

    public function approve(IntegrationSyncBatch $batch, User $actor, ?string $note = null): IntegrationSyncBatch
    {
        $this->assertBatchStatus($batch, [SyncStatus::PendingApproval]);

        if ($batch->created_by !== null && $batch->created_by === $actor->id) {
            throw new ConflictException('Pembuat batch tidak boleh menyetujui batch sendiri (maker-checker).', 'MAKER_CHECKER');
        }

        $this->assertProviderReady($this->providerOf($batch), $batch->mapping);

        return $this->queue($batch, $actor, $note);
    }

    public function reject(IntegrationSyncBatch $batch, User $actor, string $note): IntegrationSyncBatch
    {
        $this->assertBatchStatus($batch, [SyncStatus::PendingApproval]);

        DB::transaction(function () use ($batch, $actor, $note): void {
            $batch->records()->where('status', SyncStatus::PendingApproval->value)->update([
                'status' => SyncStatus::Cancelled->value, 'last_error_code' => 'REJECTED_BY_APPROVER', 'last_error_message' => mb_substr($note, 0, 1000), 'updated_at' => Carbon::now(),
            ]);
            $batch->forceFill(['status' => SyncStatus::Cancelled, 'decision_note' => $note, 'approved_by' => $actor->id, 'approved_at' => Carbon::now(), 'completed_at' => Carbon::now()])->save();
            IntegrationApproval::create(['integration_sync_batch_id' => $batch->id, 'action' => 'rejected', 'actor_id' => $actor->id, 'note' => $note]);
        });

        $this->auditor->record('batch.rejected', $batch->provider_code, $batch, ['note' => $note], $batch->correlation_id, $actor);

        return $this->refreshBatch($batch);
    }

    public function cancel(IntegrationSyncBatch $batch, User $actor, ?string $note = null): IntegrationSyncBatch
    {
        $this->assertBatchStatus($batch, [SyncStatus::LocalDraft, SyncStatus::Validated, SyncStatus::FailedValidation, SyncStatus::Conflict, SyncStatus::PendingApproval, SyncStatus::Queued, SyncStatus::NeedsManualReview]);

        $cancelled = $batch->records()->whereIn('status', array_map(fn (SyncStatus $s) => $s->value, [
            SyncStatus::Validated, SyncStatus::PendingApproval, SyncStatus::Approved, SyncStatus::Queued, SyncStatus::RetryWait, SyncStatus::FailedValidation, SyncStatus::Conflict,
        ]))->update(['status' => SyncStatus::Cancelled->value, 'last_error_code' => 'CANCELLED', 'last_error_message' => 'Dibatalkan operator.', 'next_attempt_at' => null, 'updated_at' => Carbon::now()]);

        $batch->forceFill(['decision_note' => $note ?? $batch->decision_note])->save();
        $this->auditor->record('batch.cancelled', $batch->provider_code, $batch, ['records_cancelled' => $cancelled, 'note' => $note], $batch->correlation_id, $actor);

        return $this->refreshBatch($batch);
    }

    /** Kirim ulang record yang gagal (payload yang sama yang dulu disetujui). */
    public function retry(IntegrationSyncRecord $record, User $actor, string $note): IntegrationSyncRecord
    {
        $allowed = [SyncStatus::RetryWait, SyncStatus::FailedAuth, SyncStatus::NeedsManualReview, SyncStatus::Rejected];

        if (! in_array($record->status, $allowed, true)) {
            throw new ConflictException('Record berstatus '.$record->status->label().' tidak dapat dikirim ulang.', 'NOT_RETRYABLE');
        }

        if ($record->payload === null && $record->operation_type->writes()) {
            throw new ConflictException('Payload record tidak tersedia; buat batch baru.', 'PAYLOAD_MISSING');
        }

        $batch = $record->batch;
        $this->assertProviderReady($this->providerOf($batch), $batch->mapping);

        if ($ref = $this->activeReference($record)) {
            if ($ref->payload_hash === $record->payload_hash) {
                throw new ConflictException('Data ini sudah tersinkron (external ref aktif dengan payload sama); pengiriman ulang dibatalkan.', 'ALREADY_SYNCED');
            }
        }

        $record->forceFill([
            'status' => SyncStatus::Queued, 'attempts' => 0, 'next_attempt_at' => null,
            'last_error_code' => null, 'last_error_message' => null,
        ])->save();

        if (in_array($batch->status, [SyncStatus::Synced, SyncStatus::NeedsManualReview, SyncStatus::Rejected, SyncStatus::FailedAuth], true)) {
            $batch->forceFill(['status' => SyncStatus::Queued, 'completed_at' => null])->save();
        }

        $this->auditor->record('record.retried', $record->provider_code, $record, ['note' => $note, 'internal_entity' => $record->internal_entity], $record->correlation_id, $actor);
        ProcessSyncRecord::dispatch($record->id, $record->university_id)->afterCommit();

        return $record->refresh();
    }

    /** Diproses worker (job/command). Aman dipanggil berulang (lease atomik). */
    public function processRecord(string $recordId): ?IntegrationSyncRecord
    {
        $record = IntegrationSyncRecord::query()->withoutGlobalScopes()->with('batch')->find($recordId);

        if ($record === null || ! in_array($record->status, [SyncStatus::Queued, SyncStatus::RetryWait], true)) {
            return $record;
        }

        return AsTenant::run($record->university_id, fn () => $this->processClaimed($record));
    }

    private function processClaimed(IntegrationSyncRecord $record): IntegrationSyncRecord
    {
        $batch = $record->batch;
        $provider = IntegrationProvider::query()->find($batch->integration_provider_id);

        if ($provider === null) {
            return $this->finish($record, SyncStatus::NeedsManualReview, 'NOT_CONFIGURED', 'Provider tidak ditemukan.');
        }

        if ($provider->environment !== $record->environment) {
            return $this->finish($record, SyncStatus::NeedsManualReview, 'ENVIRONMENT_CHANGED', 'Environment provider berubah sejak batch disetujui ('.$record->environment->value.' → '.$provider->environment->value.'). Data tidak dikirim; buat batch baru.');
        }

        if (! $provider->is_enabled) {
            $record->forceFill(['status' => SyncStatus::RetryWait, 'next_attempt_at' => Carbon::now()->addMinutes(self::DISABLED_POSTPONE_MINUTES), 'last_error_code' => 'PROVIDER_DISABLED', 'last_error_message' => 'Provider dinonaktifkan; ditunda tanpa menghitung percobaan.'])->save();

            return $record;
        }

        if ($record->operation_type === OperationType::Insert && ($ref = $this->activeReference($record)) && $ref->payload_hash === $record->payload_hash) {
            return $this->finish($record, SyncStatus::Cancelled, 'DUPLICATE', 'Sudah tersinkron oleh record '.$ref->last_sync_record_id.'; tidak dikirim ulang.');
        }

        $claimed = IntegrationSyncRecord::query()->whereKey($record->id)
            ->whereIn('status', [SyncStatus::Queued->value, SyncStatus::RetryWait->value])
            ->where(fn ($q) => $q->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', Carbon::now()))
            ->update([
                'status' => SyncStatus::Sent->value,
                'sent_at' => Carbon::now(),
                'attempts' => DB::raw('attempts + 1'),
                'next_attempt_at' => Carbon::now()->addMinutes(self::LEASE_MINUTES),
                'updated_at' => Carbon::now(),
            ]);

        if ($claimed === 0) {
            return $record->refresh();
        }

        $record->refresh();
        $mapping = $batch->mapping;
        $capability = ProviderCatalog::capability($provider->code, $record->internal_entity, $record->external_entity);

        try {
            $context = $this->registry->context($provider, $record->environment, $record->correlation_id)->withRecord($record->id, (string) $record->correlation_id);
            $result = $this->registry->adapter($provider)->execute($context, new OperationRequest(
                operation: $record->external_entity,
                type: $record->operation_type,
                payload: (array) ($record->payload ?? []),
                key: (array) ($record->key_payload ?? []),
                externalIdField: $mapping?->external_id_field ?? ($capability['external_id_field'] ?? null),
                keyFields: (array) ($mapping?->key_fields ?? $capability['key_fields'] ?? []),
                idempotencyKey: $record->idempotency_key,
                internalRef: $record->internal_entity.':'.$record->internal_id,
            ));

            if (! $result->accepted) {
                throw new IntegrationException(IntegrationErrorCode::ProviderRejected, 'Provider tidak mengonfirmasi keberhasilan operasi.');
            }

            $record->forceFill([
                'status' => SyncStatus::Accepted,
                'accepted_at' => Carbon::now(),
                'next_attempt_at' => null,
                'last_error_code' => null,
                'last_error_message' => null,
                'response_summary' => LogSanitizer::sanitize($result->summary),
            ])->save();

            if ($record->operation_type === OperationType::Read) {
                $record->forceFill(['status' => SyncStatus::Synced, 'synced_at' => Carbon::now()])->save();
            } elseif ($result->externalId !== null && $result->externalId !== '') {
                $this->storeReference($record, $result->externalId, $result->summary);
                $record->forceFill(['status' => SyncStatus::Synced, 'synced_at' => Carbon::now(), 'external_id' => mb_substr($result->externalId, 0, 150)])->save();
            } else {
                $record->forceFill(['last_error_message' => 'Diterima provider tanpa ID eksternal — belum dapat diverifikasi; tinjau melalui rekonsiliasi.'])->save();
            }

            if ($record->status === SyncStatus::Synced) {
                $provider->forceFill(['last_successful_sync_at' => Carbon::now()])->save();
            }
        } catch (IntegrationException $e) {
            $this->handleFailure($record, $provider, $e->errorCode, $e->getMessage());
        } catch (Throwable $e) {
            report($e);
            $this->handleFailure($record, $provider, IntegrationErrorCode::Unknown, 'Galat internal saat memproses record (detail di log aplikasi).');
        }

        $this->refreshBatch($batch);

        return $record;
    }

    /** Record SENT yang lease-nya habis: hasil di provider tidak diketahui → tinjau manual. */
    public function recoverStale(): int
    {
        $stale = IntegrationSyncRecord::query()->withoutGlobalScopes()->where('status', SyncStatus::Sent->value)
            ->where('next_attempt_at', '<', Carbon::now())->get();

        foreach ($stale as $record) {
            AsTenant::run($record->university_id, function () use ($record): void {
                $this->finish($record, SyncStatus::NeedsManualReview, IntegrationErrorCode::Unknown->value,
                    'Pengiriman terputus sebelum respons diterima; status di provider tidak diketahui. Periksa data di provider sebelum mengirim ulang.');
                $this->refreshBatch($record->batch);
            });
        }

        return $stale->count();
    }

    /** @return array<int, string> ID record yang jatuh tempo diproses (lintas tenant) */
    public function dueRecordIds(int $limit = 200): array
    {
        return IntegrationSyncRecord::query()->withoutGlobalScopes()
            ->whereIn('status', [SyncStatus::Queued->value, SyncStatus::RetryWait->value])
            ->where(fn ($q) => $q->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', Carbon::now()))
            ->orderBy('updated_at')->limit($limit)->pluck('id')->all();
    }

    public function refreshBatch(IntegrationSyncBatch $batch): IntegrationSyncBatch
    {
        $counts = IntegrationSyncRecord::query()->withoutGlobalScopes()->where('integration_sync_batch_id', $batch->id)
            ->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status')->map(fn ($v) => (int) $v)->all();

        $n = fn (SyncStatus ...$statuses) => array_sum(array_map(fn (SyncStatus $s) => $counts[$s->value] ?? 0, $statuses));
        $total = array_sum($counts);
        $invalid = $n(SyncStatus::FailedValidation);
        $skipped = $n(SyncStatus::Cancelled);
        $synced = $n(SyncStatus::Synced);
        $failed = $n(SyncStatus::Rejected, SyncStatus::FailedAuth, SyncStatus::NeedsManualReview, SyncStatus::Conflict);
        $inFlight = $n(...self::IN_FLIGHT);
        $accepted = $n(SyncStatus::Accepted);

        $status = $batch->status;
        $conflicts = $n(SyncStatus::Conflict);

        if (in_array($batch->status, [SyncStatus::Queued, SyncStatus::Approved, SyncStatus::Synced, SyncStatus::NeedsManualReview, SyncStatus::Rejected, SyncStatus::FailedAuth], true)) {
            $status = match (true) {
                $inFlight > 0 => SyncStatus::Queued,
                $failed > 0 || $accepted > 0 => SyncStatus::NeedsManualReview,
                $synced > 0 => SyncStatus::Synced,
                default => SyncStatus::Cancelled,
            };
        } elseif ($batch->status === SyncStatus::LocalDraft) {
            $status = match (true) {
                $n(SyncStatus::Validated) > 0 => SyncStatus::Validated,
                $invalid > 0 => SyncStatus::FailedValidation,
                $conflicts > 0 => SyncStatus::Conflict,
                default => SyncStatus::Cancelled,
            };
        } elseif (in_array($batch->status, [SyncStatus::Validated, SyncStatus::PendingApproval, SyncStatus::FailedValidation, SyncStatus::Conflict], true)
            && $n(SyncStatus::Validated, SyncStatus::PendingApproval) === 0) {
            $status = SyncStatus::Cancelled;
        }

        $batch->forceFill([
            'status' => $status,
            'total_records' => $total,
            'valid_records' => max(0, $total - $invalid - $skipped - $conflicts),
            'invalid_records' => $invalid,
            'skipped_records' => $skipped,
            'synced_records' => $synced,
            'failed_records' => $failed,
            'completed_at' => $inFlight === 0 && in_array($status, [SyncStatus::Synced, SyncStatus::NeedsManualReview, SyncStatus::Cancelled], true)
                ? ($batch->completed_at ?? Carbon::now()) : null,
        ])->save();

        return $batch;
    }

    // ------------------------------------------------------------------

    private function queue(IntegrationSyncBatch $batch, ?User $actor, ?string $note, bool $system = false): IntegrationSyncBatch
    {
        DB::transaction(function () use ($batch, $actor, $note, $system): array {
            $ids = $batch->records()->whereIn('status', [SyncStatus::PendingApproval->value, SyncStatus::Validated->value])->pluck('id')->all();
            $batch->records()->whereIn('id', $ids)->update(['status' => SyncStatus::Queued->value, 'next_attempt_at' => null, 'updated_at' => Carbon::now()]);
            $batch->forceFill([
                'status' => SyncStatus::Queued, 'approved_by' => $actor?->id, 'approved_at' => Carbon::now(),
                'decision_note' => $note, 'queued_at' => Carbon::now(),
            ])->save();
            IntegrationApproval::create(['integration_sync_batch_id' => $batch->id, 'action' => $system ? 'auto_approved' : 'approved', 'actor_id' => $actor?->id, 'note' => $note]);
            $this->auditor->record($system ? 'batch.auto_approved' : 'batch.approved', $batch->provider_code, $batch, ['records' => count($ids), 'note' => $note], $batch->correlation_id, $actor);

            // Diproses setelah commit (worker antrean; scheduler integration:process sebagai jaring pengaman).
            foreach ($ids as $id) {
                ProcessSyncRecord::dispatch($id, $batch->university_id)->afterCommit();
            }

            return $ids;
        });

        return $batch->refresh();
    }

    private function handleFailure(IntegrationSyncRecord $record, IntegrationProvider $provider, IntegrationErrorCode $code, string $message): void
    {
        $max = max(1, (int) $provider->retry_max_attempts);

        if ($code->retryable() && $record->attempts < $max) {
            $backoff = array_values((array) ($provider->retry_backoff_seconds ?: [60, 300, 900, 3600]));
            $delay = (int) ($backoff[min($record->attempts - 1, count($backoff) - 1)] ?? 300);
            $record->forceFill([
                'status' => SyncStatus::RetryWait, 'next_attempt_at' => Carbon::now()->addSeconds(max(1, $delay)),
                'last_error_code' => $code->value, 'last_error_message' => mb_substr($message, 0, 1000),
            ])->save();

            return;
        }

        $status = $code->retryable() ? SyncStatus::NeedsManualReview : $code->syncStatus();
        $prefix = $code->retryable() ? "Batas {$max} percobaan habis (dead letter). " : '';
        $this->finish($record, $status, $code->value, $prefix.$message);

        if ($code === IntegrationErrorCode::AuthFailed && $provider->connection_status->isConnected()) {
            $provider->forceFill(['connection_status' => ConnectionStatus::AuthFailed, 'last_health_message' => mb_substr($message, 0, 500)])->save();
        }
    }

    private function finish(IntegrationSyncRecord $record, SyncStatus $status, string $code, string $message): IntegrationSyncRecord
    {
        $record->forceFill([
            'status' => $status, 'next_attempt_at' => null,
            'last_error_code' => mb_substr($code, 0, 40), 'last_error_message' => mb_substr(LogSanitizer::scrubString($message), 0, 1000),
        ])->save();

        return $record;
    }

    /** @param  array<string, mixed>  $summary */
    private function storeReference(IntegrationSyncRecord $record, string $externalId, array $summary): void
    {
        IntegrationExternalReference::query()->updateOrCreate([
            'university_id' => $record->university_id,
            'provider_code' => $record->provider_code,
            'environment' => $record->environment->value,
            'internal_entity' => $record->internal_entity,
            'internal_id' => $record->internal_id,
            'external_entity' => $record->external_entity,
        ], [
            'external_id' => mb_substr($externalId, 0, 150),
            'payload_hash' => $record->payload_hash,
            'status' => 'active',
            'last_sync_record_id' => $record->id,
            'last_synced_at' => Carbon::now(),
            'metadata' => ['api_version' => $record->api_version, 'operation' => $record->operation_type->value],
        ]);
    }

    private function activeReference(IntegrationSyncRecord $record): ?IntegrationExternalReference
    {
        return IntegrationExternalReference::query()
            ->where('provider_code', $record->provider_code)->where('environment', $record->environment->value)
            ->where('internal_entity', $record->internal_entity)->where('internal_id', $record->internal_id)
            ->where('external_entity', $record->external_entity)->where('status', 'active')->first();
    }

    /** @return array{state: string, message: string|null} new|unchanged|conflict|update */
    private function outcome(IntegrationProvider $provider, IntegrationMapping $mapping, string $internalId, string $hash): array
    {
        $ref = IntegrationExternalReference::query()
            ->where('provider_code', $provider->code)->where('environment', $provider->environment->value)
            ->where('internal_entity', $mapping->internal_entity)->where('internal_id', $internalId)
            ->where('external_entity', $mapping->external_entity)->first();

        if ($ref === null) {
            return ['state' => $mapping->operation_type === OperationType::Update ? 'update' : 'new', 'message' => null];
        }

        if ($ref->payload_hash === $hash && $ref->status === 'active') {
            return ['state' => 'unchanged', 'message' => 'Sudah tersinkron dengan isi yang sama (external ID '.$ref->external_id.').'];
        }

        if ($mapping->operation_type === OperationType::Insert) {
            return ['state' => 'conflict', 'message' => 'Data sudah ada di provider (external ID '.$ref->external_id.') dengan isi berbeda. Tidak ditimpa otomatis: perbarui melalui mapping operasi update sesuai kebijakan source of truth.'];
        }

        return ['state' => 'update', 'message' => null];
    }

    private function findDuplicate(string $idempotencyKey): ?IntegrationSyncRecord
    {
        return IntegrationSyncRecord::query()->where('idempotency_key', $idempotencyKey)
            ->whereIn('status', array_map(fn (SyncStatus $s) => $s->value, self::DEDUP_STATUSES))->first();
    }

    private function providerOf(IntegrationSyncBatch $batch): IntegrationProvider
    {
        return IntegrationProvider::query()->findOrFail($batch->integration_provider_id);
    }

    private function assertMappingBelongs(IntegrationProvider $provider, IntegrationMapping $mapping): void
    {
        if ($mapping->provider_code !== $provider->code) {
            throw new ConflictException('Mapping bukan milik provider ini.', 'MAPPING_PROVIDER_MISMATCH');
        }
    }

    /** Gerbang keamanan sebelum data boleh diantrekan ke provider. */
    private function assertProviderReady(IntegrationProvider $provider, ?IntegrationMapping $mapping): void
    {
        if (! $this->registry->hasAdapter($provider) || ! $provider->access_status->allowsAdapter()) {
            throw new ConflictException('Provider belum memiliki akses/adapter resmi ('.$provider->access_status->label().').', 'PROVIDER_NOT_SUPPORTED');
        }

        if (! $provider->is_enabled) {
            throw new ConflictException('Provider sedang dinonaktifkan.', 'PROVIDER_DISABLED');
        }

        if ($provider->environment === IntegrationEnvironment::Production && $provider->access_status !== AccessStatus::AccessGranted) {
            throw new ConflictException('Environment production hanya dapat dipakai setelah akses resmi berstatus ACCESS_GRANTED.', 'PRODUCTION_ACCESS_REQUIRED');
        }

        if (! $this->registry->isConnectedFor($provider, $provider->environment)) {
            throw new ConflictException('Koneksi '.$provider->environment->label().' belum terverifikasi. Jalankan uji koneksi yang berhasil terlebih dahulu.', 'CONNECTION_NOT_VERIFIED');
        }

        if ($mapping === null) {
            return;
        }

        $capability = ProviderCatalog::capability($provider->code, $mapping->internal_entity, $mapping->external_entity);

        if ($capability === null || $capability['verification'] === CapabilityVerification::ResearchRequired) {
            throw new ConflictException('Operasi ini belum terdokumentasi resmi (RESEARCH_REQUIRED) sehingga diblokir.', 'CAPABILITY_RESEARCH_REQUIRED');
        }

        $verified = (array) $provider->setting('verified_capabilities', []);

        if ($capability['verification'] === CapabilityVerification::NeedsVerification
            && $provider->environment === IntegrationEnvironment::Production
            && ! in_array($mapping->external_entity, $verified, true)) {
            throw new ConflictException('Operasi berstatus NEEDS_VERIFICATION: uji di sandbox lalu tandai terverifikasi sebelum dipakai di production.', 'CAPABILITY_NOT_VERIFIED');
        }
    }

    /** @param  array<int, SyncStatus>  $allowed */
    private function assertBatchStatus(IntegrationSyncBatch $batch, array $allowed): void
    {
        if (! in_array($batch->status, $allowed, true)) {
            throw new ConflictException('Batch berstatus '.$batch->status->label().'; aksi ini tidak tersedia.', 'INVALID_BATCH_STATUS');
        }
    }
}
