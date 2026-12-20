<?php

namespace Modules\Integration\Controllers;

use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Models\IntegrationAuditEvent;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationLog;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationSyncBatch;
use Modules\Integration\Models\IntegrationSyncRecord;
use Modules\Integration\Services\MappingService;
use Modules\Integration\Services\ReconciliationService;
use Modules\Integration\Services\SyncEngine;
use Modules\Integration\Sources\EntitySourceRegistry;
use Modules\Integration\Support\Presenter;

/** Batch & record sinkronisasi, persetujuan, retry, error log, rekonsiliasi, audit. */
class SyncController extends IntegrationController
{
    private const FAILURE_STATUSES = ['REJECTED', 'FAILED_AUTH', 'FAILED_VALIDATION', 'NEEDS_MANUAL_REVIEW', 'CONFLICT', 'RETRY_WAIT'];

    public function __construct(
        private readonly SyncEngine $engine,
        private readonly MappingService $mappings,
        private readonly EntitySourceRegistry $sources,
        private readonly ReconciliationService $reconciliation,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = IntegrationSyncBatch::query()->with(['creator', 'approver'])
            ->when($request->filled('provider_code'), fn ($q) => $q->where('provider_code', $request->string('provider_code')))
            ->when($request->filled('status'), fn ($q) => $q->whereIn('status', explode(',', (string) $request->string('status'))))
            ->when($request->filled('internal_entity'), fn ($q) => $q->where('internal_entity', $request->string('internal_entity')))
            ->latest();

        return $this->paginate($query, $request, fn (IntegrationSyncBatch $b) => Presenter::batch($b));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mapping_id' => ['required', 'string', Rule::exists('integration_mappings', 'id')],
            'filters' => ['nullable', 'array'],
            'submit' => ['sometimes', 'boolean'],
        ]);

        $mapping = IntegrationMapping::query()->findOrFail($data['mapping_id']);
        $provider = $this->provider($mapping->provider_code);
        $allowed = $this->sources->has($mapping->internal_entity) ? $this->sources->get($mapping->internal_entity)->filters() : [];
        $filters = array_filter(array_intersect_key($data['filters'] ?? [], array_flip($allowed)), fn ($v) => $v !== null && $v !== '' && $v !== []);

        $batch = $this->engine->createBatch($provider, $mapping, $filters, $this->user($request));

        if (($data['submit'] ?? false) && $batch->status === SyncStatus::Validated) {
            $batch = $this->engine->submit($batch, $this->user($request));
        }

        return ApiResponse::success(Presenter::batch($batch->load(['creator', 'approver'])), 'Batch dibuat dan divalidasi.', status: 201);
    }

    public function show(IntegrationSyncBatch $batch): JsonResponse
    {
        $batch->load(['creator', 'approver', 'approvals.actor']);
        $counts = $batch->records()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status')->map(fn ($v) => (int) $v);

        return ApiResponse::success([
            ...Presenter::batch($batch),
            'status_counts' => $counts,
            'approvals' => $batch->approvals->map(fn ($a) => ['action' => $a->action, 'actor' => $a->actor?->name, 'note' => $a->note, 'created_at' => $a->created_at?->toIso8601String()])->values(),
        ]);
    }

    public function records(Request $request, IntegrationSyncBatch $batch): JsonResponse
    {
        $mapping = $batch->mapping;
        $query = $batch->records()->getQuery()
            ->when($request->filled('status'), fn ($q) => $q->whereIn('status', explode(',', (string) $request->string('status'))))
            ->when($request->filled('search'), fn ($q) => $q->where('internal_label', 'like', '%'.$request->string('search').'%'))
            ->orderBy('internal_label');

        return $this->paginate($query, $request, fn (IntegrationSyncRecord $r) => Presenter::record($r), 50);
    }

    public function submit(Request $request, IntegrationSyncBatch $batch): JsonResponse
    {
        return ApiResponse::success(Presenter::batch($this->engine->submit($batch, $this->user($request))->load(['creator', 'approver'])), 'Batch diajukan.');
    }

    public function approve(Request $request, IntegrationSyncBatch $batch): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:1000']]);

        return ApiResponse::success(Presenter::batch($this->engine->approve($batch, $this->user($request), $data['note'] ?? null)->load(['creator', 'approver'])), 'Batch disetujui dan diantrekan.');
    }

    public function reject(Request $request, IntegrationSyncBatch $batch): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:5', 'max:1000']]);

        return ApiResponse::success(Presenter::batch($this->engine->reject($batch, $this->user($request), $data['note'])->load(['creator', 'approver'])), 'Batch ditolak.');
    }

    public function cancel(Request $request, IntegrationSyncBatch $batch): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:1000']]);

        return ApiResponse::success(Presenter::batch($this->engine->cancel($batch, $this->user($request), $data['note'] ?? null)->load(['creator', 'approver'])), 'Record yang belum terkirim dibatalkan.');
    }

    public function approvals(Request $request): JsonResponse
    {
        $query = IntegrationSyncBatch::query()->with(['creator', 'approver'])->where('status', SyncStatus::PendingApproval->value)->oldest('submitted_at');

        return $this->paginate($query, $request, fn (IntegrationSyncBatch $b) => [
            ...Presenter::batch($b),
            'can_approve' => $b->created_by !== $this->user($request)->id,
        ]);
    }

    public function record(IntegrationSyncRecord $record): JsonResponse
    {
        $mapping = $record->batch?->mapping;
        $payload = $record->payload === null ? null : ($mapping ? $this->mappings->maskPayload($mapping, (array) $record->payload) : array_map(fn () => '[DISAMARKAN]', (array) $record->payload));
        $key = $record->key_payload === null ? null : ($mapping ? $this->mappings->maskPayload($mapping, (array) $record->key_payload) : null);

        return ApiResponse::success([
            ...Presenter::record($record, $payload, $key),
            'batch' => $record->batch ? Presenter::batch($record->batch) : null,
            'logs' => IntegrationLog::query()->where('integration_sync_record_id', $record->id)->latest('created_at')->limit(50)->get()->map(fn ($l) => Presenter::log($l))->values(),
        ]);
    }

    public function retry(Request $request, IntegrationSyncRecord $record): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:5', 'max:1000']]);

        return ApiResponse::success(Presenter::record($this->engine->retry($record, $this->user($request), $data['note'])), 'Record diantrekan ulang.');
    }

    public function errors(Request $request): JsonResponse
    {
        $query = IntegrationSyncRecord::query()->whereIn('status', self::FAILURE_STATUSES)
            ->when($request->filled('provider_code'), fn ($q) => $q->where('provider_code', $request->string('provider_code')))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')))
            ->when($request->filled('error_code'), fn ($q) => $q->where('last_error_code', $request->string('error_code')))
            ->latest('updated_at');

        return $this->paginate($query, $request, fn (IntegrationSyncRecord $r) => Presenter::record($r));
    }

    public function logs(Request $request): JsonResponse
    {
        $query = IntegrationLog::query()
            ->when($request->filled('provider_code'), fn ($q) => $q->where('provider_code', $request->string('provider_code')))
            ->when($request->filled('correlation_id'), fn ($q) => $q->where('correlation_id', 'like', $request->string('correlation_id').'%'))
            ->when($request->filled('outcome'), fn ($q) => $q->where('outcome', $request->string('outcome')))
            ->latest('created_at');

        return $this->paginate($query, $request, fn (IntegrationLog $l) => Presenter::log($l), 50);
    }

    public function references(Request $request): JsonResponse
    {
        $query = IntegrationExternalReference::query()
            ->when($request->filled('provider_code'), fn ($q) => $q->where('provider_code', $request->string('provider_code')))
            ->when($request->filled('internal_entity'), fn ($q) => $q->where('internal_entity', $request->string('internal_entity')))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')))
            ->latest('updated_at');

        return $this->paginate($query, $request, fn (IntegrationExternalReference $r) => Presenter::reference($r), 50);
    }

    public function reconcile(Request $request, string $code): JsonResponse
    {
        $data = $request->validate(['internal_entity' => ['nullable', 'string', 'max:60']]);

        return ApiResponse::success($this->reconciliation->run($this->provider($code), $data['internal_entity'] ?? null, $this->user($request)), 'Rekonsiliasi selesai. Data kampus tidak diubah.');
    }

    public function audit(Request $request): JsonResponse
    {
        $query = IntegrationAuditEvent::query()->with('actor')
            ->when($request->filled('provider_code'), fn ($q) => $q->where('provider_code', $request->string('provider_code')))
            ->when($request->filled('event'), fn ($q) => $q->where('event', 'like', $request->string('event').'%'))
            ->latest('created_at');

        return $this->paginate($query, $request, fn (IntegrationAuditEvent $e) => Presenter::audit($e), 50);
    }
}
