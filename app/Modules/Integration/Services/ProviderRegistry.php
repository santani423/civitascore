<?php

namespace Modules\Integration\Services;

use Illuminate\Support\Collection;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Contracts\ProviderAdapter;
use Modules\Integration\Contracts\ProviderContext;
use Modules\Integration\Enums\AccessStatus;
use Modules\Integration\Enums\ConnectionStatus;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Exceptions\IntegrationException;
use Modules\Integration\Models\IntegrationProvider;
use Modules\Integration\Support\CorrelationId;

/**
 * Registry provider per universitas. Provider dibuat dari katalog dalam
 * keadaan NONAKTIF, tanpa URL production, tanpa kredensial — aktivasi
 * selalu langkah sadar Integration Admin (docs/integrasi/08, 09).
 */
class ProviderRegistry
{
    public function __construct(private readonly CredentialVault $vault) {}

    /** @return Collection<int, IntegrationProvider> */
    public function ensureProviders(): Collection
    {
        $existing = IntegrationProvider::query()->get()->keyBy('code');

        foreach (ProviderCatalog::all() as $code => $entry) {
            if ($existing->has($code)) {
                continue;
            }

            $sandboxUrl = $entry['environments']['sandbox']['base_url'] ?? null;

            $existing[$code] = IntegrationProvider::create([
                'code' => $code,
                'environment' => IntegrationEnvironment::Sandbox,
                // URL contoh berplaceholder ("[alamat-neo-feeder]") tidak disalin.
                'sandbox_base_url' => is_string($sandboxUrl) && ! str_contains($sandboxUrl, '[') ? $sandboxUrl : null,
                'production_base_url' => null,
                'api_version' => $entry['api_version'],
                'access_status' => $entry['default_access_status'],
                'connection_status' => $entry['default_access_status'] === AccessStatus::AccessPending ? ConnectionStatus::AccessPending : ConnectionStatus::NotConfigured,
                'is_enabled' => false,
                'timeout_seconds' => 20,
                'retry_max_attempts' => 5,
                'retry_backoff_seconds' => [60, 300, 900, 3600, 3600],
                'rate_limit_per_minute' => 60,
                'token_ttl_minutes' => $entry['token_ttl_minutes'],
            ]);
        }

        return $existing->values()->sortBy(fn (IntegrationProvider $p) => array_search($p->code, ProviderCatalog::codes(), true))->values();
    }

    public function provider(string $code): IntegrationProvider
    {
        ProviderCatalog::get($code);

        return IntegrationProvider::query()->where('code', $code)->first()
            ?? $this->ensureProviders()->firstOrFail(fn (IntegrationProvider $p) => $p->code === $code);
    }

    public function hasAdapter(IntegrationProvider $provider): bool
    {
        return (ProviderCatalog::find($provider->code)['adapter'] ?? null) !== null;
    }

    public function adapter(IntegrationProvider $provider): ProviderAdapter
    {
        $class = ProviderCatalog::find($provider->code)['adapter'] ?? null;

        if ($class === null) {
            throw IntegrationException::unsupported('Belum ada adapter untuk provider ini: API resmi belum tersedia/terverifikasi.');
        }

        return app($class);
    }

    /** @throws IntegrationException */
    public function context(IntegrationProvider $provider, ?IntegrationEnvironment $environment = null, ?string $correlationId = null): ProviderContext
    {
        $environment ??= $provider->environment;

        if (! $provider->access_status->allowsAdapter()) {
            throw IntegrationException::notConfigured('Status akses provider '.$provider->access_status->label().' — koneksi API tidak diizinkan.');
        }

        $baseUrl = $provider->baseUrl($environment) ?? throw IntegrationException::notConfigured("Base URL {$environment->label()} belum diisi.");
        $credential = $this->vault->active($provider, $environment) ?? throw IntegrationException::notConfigured("Kredensial {$environment->label()} belum tersedia atau sudah kedaluwarsa/dicabut.");

        return new ProviderContext(
            provider: $provider,
            environment: $environment,
            baseUrl: $baseUrl,
            credential: $credential,
            secrets: array_map('strval', (array) $credential->secret_payload),
            correlationId: $correlationId ?? CorrelationId::new(),
        );
    }

    /** Status konfigurasi (bukan konektivitas): dipanggil setiap kali URL/kredensial/environment berubah. */
    public function configuredStatus(IntegrationProvider $provider): ConnectionStatus
    {
        if (! $this->hasAdapter($provider) || ! $provider->access_status->allowsAdapter()) {
            return ConnectionStatus::NotConfigured;
        }

        $ready = $provider->baseUrl() !== null && $this->vault->active($provider, $provider->environment) !== null;

        if (! $ready) {
            return $provider->access_status === AccessStatus::AccessPending ? ConnectionStatus::AccessPending : ConnectionStatus::NotConfigured;
        }

        return ConnectionStatus::Configured;
    }

    /** Konfigurasi berubah → status koneksi lama tidak berlaku lagi; wajib uji ulang. */
    public function refreshConfiguredStatus(IntegrationProvider $provider): IntegrationProvider
    {
        $provider->forceFill(['connection_status' => $this->configuredStatus($provider)])->save();

        return $provider;
    }

    public function isConnectedFor(IntegrationProvider $provider, IntegrationEnvironment $environment): bool
    {
        return $provider->connection_status === ($environment === IntegrationEnvironment::Production
            ? ConnectionStatus::ProductionConnected : ConnectionStatus::SandboxConnected);
    }
}
