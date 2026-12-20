<?php

namespace Modules\Integration\Controllers;

use App\Support\Http\ApiResponse;
use App\Support\Http\Exceptions\ConflictException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Enums\AccessStatus;
use Modules\Integration\Enums\CredentialStatus;
use Modules\Integration\Enums\CredentialType;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Enums\SyncStatus;
use Modules\Integration\Models\IntegrationCredential;
use Modules\Integration\Models\IntegrationExternalReference;
use Modules\Integration\Models\IntegrationMapping;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Models\IntegrationSyncBatch;
use Modules\Integration\Models\IntegrationSyncRecord;
use Modules\Integration\Services\CredentialVault;
use Modules\Integration\Services\HealthCheckService;
use Modules\Integration\Services\IntegrationAuditor;
use Modules\Integration\Services\ProviderRegistry;
use Modules\Integration\Support\IntegrationPermission;
use Modules\Integration\Support\LogSanitizer;
use Modules\Integration\Support\Presenter;

/** Registry provider, konfigurasi, kredensial (tersamar), dan uji koneksi. */
class ProviderController extends IntegrationController
{
    public function __construct(
        private readonly ProviderRegistry $registry,
        private readonly CredentialVault $vault,
        private readonly HealthCheckService $health,
        private readonly IntegrationAuditor $auditor,
    ) {}

    public function overview(): JsonResponse
    {
        $providers = $this->registry->ensureProviders();
        $statusCounts = IntegrationSyncRecord::query()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status')->map(fn ($v) => (int) $v);
        $failures = [SyncStatus::Rejected, SyncStatus::FailedAuth, SyncStatus::NeedsManualReview, SyncStatus::Conflict, SyncStatus::RetryWait];

        return ApiResponse::success([
            'providers' => $providers->map(fn (IntegrationProvider $p) => Presenter::provider($p))->values(),
            'record_status_counts' => $statusCounts,
            'pending_approvals' => IntegrationSyncBatch::query()->where('status', SyncStatus::PendingApproval->value)->count(),
            'open_errors' => IntegrationSyncRecord::query()->whereIn('status', array_map(fn ($s) => $s->value, $failures))->count(),
            'active_mappings' => IntegrationMapping::query()->where('status', 'active')->count(),
            'draft_mappings' => IntegrationMapping::query()->where('status', 'draft')->count(),
            'recent_batches' => IntegrationSyncBatch::query()->with(['creator', 'approver'])->latest()->limit(5)->get()->map(fn ($b) => Presenter::batch($b))->values(),
            'enums' => [
                'sync_status' => SyncStatus::options(),
                'access_status' => AccessStatus::options(),
                'environments' => IntegrationEnvironment::options(),
            ],
        ]);
    }

    public function index(): JsonResponse
    {
        return ApiResponse::success($this->registry->ensureProviders()->map(fn (IntegrationProvider $p) => Presenter::provider($p))->values());
    }

    public function show(Request $request, string $code): JsonResponse
    {
        $provider = $this->provider($code);
        $data = Presenter::provider($provider, detail: true);
        $data['configured_status'] = $this->registry->configuredStatus($provider)->value;
        $data['active_credentials'] = collect(IntegrationEnvironment::cases())->mapWithKeys(fn (IntegrationEnvironment $env) => [
            $env->value => $this->vault->active($provider, $env) !== null,
        ]);

        if ($this->user($request)->hasPermissionTo(IntegrationPermission::CREDENTIALS_READ)) {
            $data['credentials'] = IntegrationCredential::query()->where('integration_provider_id', $provider->id)->latest('version')->limit(20)->get()
                ->map(fn (IntegrationCredential $c) => $this->vault->masked($c))->values();
        }

        $data['mappings'] = IntegrationMapping::query()->where('provider_code', $provider->code)->orderBy('internal_entity')->orderByDesc('version')->get()
            ->map(fn (IntegrationMapping $m) => Presenter::mapping($m))->values();

        return ApiResponse::success($data);
    }

    public function update(Request $request, string $code): JsonResponse
    {
        $provider = $this->provider($code);
        $catalog = ProviderCatalog::get($code);
        $data = $request->validate([
            'environment' => ['sometimes', Rule::enum(IntegrationEnvironment::class)],
            'confirm_production' => ['sometimes', 'boolean'],
            'sandbox_base_url' => ['sometimes', 'nullable', 'string', 'max:500', 'regex:#^(https?|mock)://[^\s]+$#i'],
            'production_base_url' => ['sometimes', 'nullable', 'string', 'max:500', 'regex:#^https?://[^\s]+$#i'],
            'api_version' => ['sometimes', 'nullable', 'string', 'max:40'],
            'access_status' => ['sometimes', Rule::enum(AccessStatus::class)],
            'access_note' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'timeout_seconds' => ['sometimes', 'integer', 'between:3,120'],
            'retry_max_attempts' => ['sometimes', 'integer', 'between:1,10'],
            'retry_backoff_seconds' => ['sometimes', 'array', 'min:1', 'max:10'],
            'retry_backoff_seconds.*' => ['integer', 'between:5,86400'],
            'rate_limit_per_minute' => ['sometimes', 'integer', 'between:1,600'],
            'token_ttl_minutes' => ['sometimes', 'nullable', 'integer', 'between:1,1440'],
            'scopes' => ['sometimes', 'nullable', 'array', 'max:30'],
            'scopes.*' => ['string', 'max:100'],
            'permission_note' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'provider_owner' => ['sometimes', 'nullable', 'string', 'max:150'],
            'integration_admin_id' => ['sometimes', 'nullable', 'string', Rule::exists('users', 'id')],
            'settings' => ['sometimes', 'array'],
        ]);

        if (isset($data['environment']) && $data['environment'] === IntegrationEnvironment::Production->value) {
            if ($catalog['sandbox_only'] ?? false) {
                throw ValidationException::withMessages(['environment' => 'Provider ini hanya memiliki sandbox.']);
            }

            if ($provider->environment !== IntegrationEnvironment::Production && ! ($data['confirm_production'] ?? false)) {
                throw ValidationException::withMessages(['confirm_production' => 'Konfirmasi peralihan ke production wajib (data nyata akan dikirim setelah disetujui).']);
            }
        }

        foreach (['sandbox_base_url', 'production_base_url'] as $urlField) {
            if (isset($data[$urlField]) && str_contains((string) $data[$urlField], '@')) {
                throw ValidationException::withMessages([$urlField => 'URL tidak boleh memuat kredensial.']);
            }
        }

        if (array_key_exists('settings', $data)) {
            $unknown = array_diff(array_keys($data['settings']), Presenter::SETTING_KEYS);

            if ($unknown !== []) {
                throw ValidationException::withMessages(['settings' => 'Kunci pengaturan tidak dikenal: '.implode(', ', $unknown)]);
            }

            if (isset($data['settings']['simulate']) && $code !== 'mock') {
                throw ValidationException::withMessages(['settings.simulate' => 'Simulasi hanya untuk mock provider.']);
            }

            $data['settings'] = array_replace((array) ($provider->settings ?? []), $data['settings']);
        }

        if (isset($data['access_status']) && ! ($catalog['adapter'] ?? null) && AccessStatus::from($data['access_status'])->allowsAdapter()) {
            throw ValidationException::withMessages(['access_status' => 'Provider ini belum memiliki adapter terverifikasi; status akses tidak dapat diubah menjadi granted/pending.']);
        }

        unset($data['confirm_production']);
        $before = $provider->only(array_keys($data));
        $provider->fill($data)->save();
        $this->registry->refreshConfiguredStatus($provider);

        $this->auditor->record('provider.updated', $provider->code, $provider, [
            'changed' => array_keys(array_filter($data, fn ($v, $k) => ($before[$k] ?? null) != $v, ARRAY_FILTER_USE_BOTH)),
            'environment' => $provider->environment->value,
        ]);

        return ApiResponse::success(Presenter::provider($provider->refresh(), detail: true), 'Konfigurasi provider disimpan. Jalankan uji koneksi untuk memverifikasi.');
    }

    public function enable(string $code): JsonResponse
    {
        $provider = $this->provider($code);

        if (! $this->registry->hasAdapter($provider) || ! $provider->access_status->allowsAdapter()) {
            throw new ConflictException('Provider tanpa adapter/akses resmi tidak dapat diaktifkan.', 'PROVIDER_NOT_SUPPORTED');
        }

        $provider->forceFill(['is_enabled' => true])->save();
        $this->auditor->record('provider.enabled', $provider->code, $provider, ['environment' => $provider->environment->value]);

        return ApiResponse::success(Presenter::provider($provider), 'Provider diaktifkan.');
    }

    public function disable(string $code): JsonResponse
    {
        $provider = $this->provider($code);
        $provider->forceFill(['is_enabled' => false])->save();
        $this->auditor->record('provider.disabled', $provider->code, $provider, ['environment' => $provider->environment->value]);

        return ApiResponse::success(Presenter::provider($provider), 'Provider dinonaktifkan. Antrean ditunda tanpa menghitung percobaan.');
    }

    public function testConnection(Request $request, string $code): JsonResponse
    {
        $provider = $this->provider($code);
        $result = $this->health->check($provider, $this->user($request));

        return ApiResponse::success([
            'ok' => $result->ok,
            'message' => $result->message,
            'error_code' => $result->errorCode?->value,
            'latency_ms' => $result->latencyMs,
            'provider' => Presenter::provider($provider->refresh()),
        ], $result->ok ? 'Koneksi berhasil.' : 'Koneksi gagal.');
    }

    public function credentials(string $code): JsonResponse
    {
        $provider = $this->provider($code);

        return ApiResponse::success(IntegrationCredential::query()->where('integration_provider_id', $provider->id)->latest('version')->get()
            ->map(fn (IntegrationCredential $c) => $this->vault->masked($c))->values());
    }

    public function storeCredential(Request $request, string $code): JsonResponse
    {
        $provider = $this->provider($code);
        $data = $request->validate([
            'environment' => ['required', Rule::enum(IntegrationEnvironment::class)],
            'credential_type' => ['required', Rule::enum(CredentialType::class)],
            'secrets' => ['required', 'array', 'min:1', 'max:10'],
            'label' => ['nullable', 'string', 'max:150'],
            'expires_at' => ['nullable', 'date', 'after:now'],
        ]);

        $credential = $this->vault->store(
            $provider,
            IntegrationEnvironment::from($data['environment']),
            CredentialType::from($data['credential_type']),
            $data['secrets'],
            $this->user($request),
            $data['label'] ?? null,
            isset($data['expires_at']) ? Carbon::parse($data['expires_at']) : null,
        );
        $this->registry->refreshConfiguredStatus($provider);

        return ApiResponse::success($this->vault->masked($credential), 'Kredensial disimpan terenkripsi. Nilai rahasia tidak akan ditampilkan lagi.', status: 201);
    }

    public function revokeCredential(Request $request, IntegrationCredential $credential): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:500']]);

        if ($credential->status !== CredentialStatus::Active) {
            throw new ConflictException('Hanya kredensial aktif yang dapat dicabut.', 'CREDENTIAL_NOT_ACTIVE');
        }

        $this->vault->revoke($credential, $this->user($request), $data['reason']);
        $this->registry->refreshConfiguredStatus($credential->provider);

        return ApiResponse::success($this->vault->masked($credential->refresh()), 'Kredensial dicabut; rahasia & token dihapus.');
    }

    public function dictionary(string $code, string $operation): JsonResponse
    {
        $provider = $this->provider($code);

        if (! $this->registry->isConnectedFor($provider, $provider->environment)) {
            throw new ConflictException('Uji koneksi harus berhasil sebelum membaca kamus provider.', 'CONNECTION_NOT_VERIFIED');
        }

        $columns = $this->registry->adapter($provider)->describeOperation($this->registry->context($provider), $operation);
        $mapping = IntegrationMapping::query()->where('provider_code', $code)->where('external_entity', $operation)->latest('version')->first();
        $mapped = $mapping ? array_column((array) $mapping->fields, 'external_field') : [];

        return ApiResponse::success([
            'operation' => $operation,
            'available' => $columns !== null,
            'columns' => $columns ?? [],
            'mapped_not_in_provider' => $columns === null ? [] : array_values(array_diff($mapped, $columns)),
            'provider_not_mapped' => $columns === null ? [] : array_values(array_diff($columns, $mapped)),
            'note' => $columns === null ? 'Provider tidak menyediakan kamus untuk operasi ini.' : null,
        ]);
    }

    /** Status sinkron per data untuk ditampilkan (read-only) di halaman modul lain. */
    public function entityStatus(Request $request): JsonResponse
    {
        $data = $request->validate([
            'entity' => ['required', 'string', 'max:60'],
            'id' => ['required', 'string', 'max:64'],
        ]);

        $refs = IntegrationExternalReference::query()->where('internal_entity', $data['entity'])->where('internal_id', $data['id'])->get()
            ->map(fn ($r) => Presenter::reference($r))->values();
        $latest = IntegrationSyncRecord::query()->where('internal_entity', $data['entity'])->where('internal_id', $data['id'])->latest()->limit(5)->get()
            ->map(fn (IntegrationSyncRecord $r) => [
                'id' => $r->id, 'provider_code' => $r->provider_code, 'environment' => $r->environment->value, 'external_entity' => $r->external_entity,
                'status' => $r->status->value, 'status_label' => $r->status->label(), 'last_error_message' => LogSanitizer::scrubString((string) $r->last_error_message) ?: null,
                'updated_at' => $r->updated_at?->toIso8601String(),
            ])->values();

        return ApiResponse::success(['references' => $refs, 'recent_records' => $latest]);
    }
}
