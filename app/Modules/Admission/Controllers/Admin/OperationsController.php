<?php

namespace Modules\Admission\Controllers\Admin;

use App\Support\Http\ApiResponse;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Modules\Admission\Enums\OutboxStatus;
use Modules\Admission\Models\OutboxEvent;
use Modules\Admission\Support\SystemReadiness;
use Modules\AuditLog\Enums\AuditAction;
use Modules\AuditLog\Services\AuditLogService;

/**
 * Operasional PMB: gerbang kesiapan sistem dan pemantauan outbox
 * (notifikasi, konversi, kartu ujian, ekspor) — event gagal dapat diperiksa
 * dan dikirim ulang dengan jejak audit.
 */
class OperationsController extends AdminController
{
    public function readiness(SystemReadiness $readiness, TenantContext $tenant): JsonResponse
    {
        return ApiResponse::success($readiness->run($tenant->universityId()));
    }

    public function outbox(Request $request): JsonResponse
    {
        $request->validate([
            'status' => ['nullable', Rule::in(OutboxStatus::values())],
            'event_type' => ['nullable', 'string', 'max:80'],
        ]);

        $query = OutboxEvent::query()
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')->toString()))
            ->when($request->filled('event_type'), fn ($q) => $q->where('event_type', $request->string('event_type')->toString()))
            ->orderByDesc('created_at');

        $counts = OutboxEvent::query()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');
        $overdue = OutboxEvent::query()->where('status', OutboxStatus::Pending->value)->where('available_at', '<', now()->subMinutes(10))->count();

        $response = $this->paginate($query, $request, fn (OutboxEvent $e) => [
            'id' => $e->getKey(),
            'event_type' => $e->event_type,
            'aggregate_type' => $e->aggregate_type,
            'aggregate_id' => $e->aggregate_id,
            // Payload bisa memuat data pribadi; cukup kunci event untuk diagnosis.
            'event_key' => $e->payload['event_key'] ?? null,
            'status' => $e->status->value,
            'attempts' => $e->attempts,
            'available_at' => $e->available_at?->toIso8601String(),
            'dispatched_at' => $e->dispatched_at?->toIso8601String(),
            'last_error' => $e->last_error,
            'created_at' => $e->created_at?->toIso8601String(),
        ], 50);

        $body = $response->getData(true);
        $body['meta']['counts'] = [
            'pending' => (int) ($counts[OutboxStatus::Pending->value] ?? 0),
            'dispatched' => (int) ($counts[OutboxStatus::Dispatched->value] ?? 0),
            'failed' => (int) ($counts[OutboxStatus::Failed->value] ?? 0),
            'overdue' => $overdue,
        ];

        return $response->setData($body);
    }

    /** Mengembalikan event gagal permanen ke antrean; percobaan dihitung ulang dari nol. */
    public function retryOutbox(Request $request, string $outboxEvent, AuditLogService $audit): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:500']]);
        $event = OutboxEvent::query()->findOrFail($outboxEvent);

        if ($event->status !== OutboxStatus::Failed) {
            return ApiResponse::error('Hanya event berstatus gagal yang dapat dikirim ulang.', status: 409);
        }

        $old = ['status' => $event->status->value, 'attempts' => $event->attempts, 'last_error' => $event->last_error];
        $event->forceFill(['status' => OutboxStatus::Pending, 'attempts' => 0, 'available_at' => now()])->save();
        $audit->record($event, AuditAction::Updated, $old, ['status' => OutboxStatus::Pending->value, 'attempts' => 0], $data['reason']);

        return ApiResponse::success(['id' => $event->getKey(), 'status' => $event->status->value]);
    }
}
