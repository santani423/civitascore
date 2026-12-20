<?php

namespace Modules\Integration\Services;

use App\Models\User;
use Illuminate\Support\Carbon;
use Modules\Integration\Enums\MappingStatus;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Models\IntegrationSyncRecord;
use Modules\Integration\Sources\EntitySourceRegistry;
use Throwable;

/**
 * Rekonsiliasi: membandingkan kondisi data kampus saat ini dengan apa yang
 * terakhir tersinkron (external ref + payload hash).
 *
 * - Data lokal berubah sejak sinkron → ref ditandai `stale` (perlu batch
 *   update); data provider TIDAK pernah menimpa data kampus.
 * - Data lokal terhapus → `stale` dengan alasan orphan.
 * - Record ACCEPTED tanpa ID eksternal & record gagal → daftar tindak lanjut.
 *
 * Verifikasi sisi provider (membaca ulang data di Neo Feeder/SISTER)
 * memerlukan fungsi baca yang sudah diuji di sandbox — lihat docs/11.
 */
class ReconciliationService
{
    public function __construct(
        private readonly EntitySourceRegistry $sources,
        private readonly MappingService $mapper,
        private readonly IntegrationAuditor $auditor,
    ) {}

    /** @return array<string, mixed> */
    public function run(IntegrationProvider $provider, ?string $internalEntity = null, ?User $actor = null): array
    {
        $environment = $provider->environment;
        $summary = ['checked' => 0, 'in_sync' => 0, 'stale' => 0, 'orphan' => 0, 'restored' => 0, 'skipped_no_mapping' => 0];
        $mappings = [];

        $refs = IntegrationExternalReference::query()
            ->where('provider_code', $provider->code)->where('environment', $environment->value)
            ->when($internalEntity, fn ($q) => $q->where('internal_entity', $internalEntity))
            ->whereIn('status', ['active', 'stale']);

        foreach ($refs->lazyById(200) as $ref) {
            $summary['checked']++;
            $key = $ref->internal_entity.'|'.$ref->external_entity;
            $mapping = $mappings[$key] ??= IntegrationMapping::query()->where('provider_code', $provider->code)
                ->where('internal_entity', $ref->internal_entity)->where('external_entity', $ref->external_entity)
                ->where('status', MappingStatus::Active->value)->latest('version')->first() ?? false;

            if ($mapping === false || ! $this->sources->has($ref->internal_entity)) {
                $summary['skipped_no_mapping']++;

                continue;
            }

            $source = $this->sources->get($ref->internal_entity);
            $model = $source->find($ref->internal_id);

            if ($model === null) {
                $summary['orphan']++;
                $this->mark($ref, 'stale', 'Data internal tidak ditemukan (terhapus/berpindah).');

                continue;
            }

            try {
                $mapped = $this->mapper->map($mapping, $provider, $environment, $source, $model);
            } catch (Throwable $e) {
                report($e);
                $summary['skipped_no_mapping']++;

                continue;
            }

            if ($mapped->hash === $ref->payload_hash) {
                $summary['in_sync']++;

                if ($ref->status === 'stale') {
                    $summary['restored']++;
                    $this->mark($ref, 'active', null);
                } else {
                    $ref->forceFill(['verified_at' => Carbon::now()])->save();
                }

                continue;
            }

            $summary['stale']++;
            $this->mark($ref, 'stale', $mapped->valid()
                ? 'Data kampus berubah sejak sinkron terakhir — perlu batch update sesuai kebijakan source of truth.'
                : 'Data kampus berubah dan kini tidak lolos validasi mapping.');
        }

        $records = IntegrationSyncRecord::query()->where('provider_code', $provider->code)->where('environment', $environment->value)
            ->when($internalEntity, fn ($q) => $q->where('internal_entity', $internalEntity))
            ->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status')->map(fn ($v) => (int) $v)->all();

        $result = [
            ...$summary,
            'environment' => $environment->value,
            'internal_entity' => $internalEntity,
            'accepted_unverified' => $records[SyncStatus::Accepted->value] ?? 0,
            'needs_review' => ($records[SyncStatus::NeedsManualReview->value] ?? 0) + ($records[SyncStatus::Conflict->value] ?? 0),
            'failed' => ($records[SyncStatus::Rejected->value] ?? 0) + ($records[SyncStatus::FailedAuth->value] ?? 0),
            'retry_wait' => $records[SyncStatus::RetryWait->value] ?? 0,
            'remote_verification' => 'not_performed',
            'ran_at' => Carbon::now()->toIso8601String(),
        ];

        $settings = (array) ($provider->settings ?? []);
        $settings['last_reconciliation'] = $result;
        $provider->forceFill(['settings' => $settings])->save();

        $this->auditor->record('reconciliation.run', $provider->code, $provider, $result, actor: $actor);

        return $result;
    }

    private function mark(IntegrationExternalReference $ref, string $status, ?string $reason): void
    {
        $metadata = (array) ($ref->metadata ?? []);
        $metadata['reconciliation_note'] = $reason;
        $metadata['reconciled_at'] = Carbon::now()->toIso8601String();
        $ref->forceFill(['status' => $status, 'metadata' => $metadata, 'verified_at' => $status === 'active' ? Carbon::now() : $ref->verified_at])->save();
    }
}
