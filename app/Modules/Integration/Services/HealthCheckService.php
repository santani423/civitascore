<?php

namespace Modules\Integration\Services;

use App\Models\User;
use Illuminate\Support\Carbon;
use Modules\Integration\Contracts\HealthResult;
use Modules\Integration\Enums\ConnectionStatus;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Exceptions\IntegrationException;
use Modules\Integration\Models\IntegrationProvider;
use Throwable;

/**
 * Uji koneksi = autentikasi + satu panggilan baca ringan ke provider.
 * Status CONNECTED hanya diberikan setelah provider benar-benar merespons
 * valid — mengisi URL/kredensial saja hanya menghasilkan CONFIGURED.
 */
class HealthCheckService
{
    public function __construct(
        private readonly ProviderRegistry $registry,
        private readonly IntegrationAuditor $auditor,
    ) {}

    public function check(IntegrationProvider $provider, ?User $actor = null, string $trigger = 'manual'): HealthResult
    {
        $started = hrtime(true);

        try {
            $context = $this->registry->context($provider);
            $result = $this->registry->adapter($provider)->testConnection($context);
        } catch (IntegrationException $e) {
            $result = new HealthResult(false, $e->getMessage(), $e->errorCode);
        } catch (Throwable $e) {
            report($e);
            $result = new HealthResult(false, 'Galat internal saat uji koneksi (detail di log aplikasi).', IntegrationErrorCode::Unknown);
        }

        $latency = $result->latencyMs ?? (int) round((hrtime(true) - $started) / 1_000_000);
        $status = match (true) {
            $result->ok => $provider->environment === IntegrationEnvironment::Production ? ConnectionStatus::ProductionConnected : ConnectionStatus::SandboxConnected,
            $result->errorCode === IntegrationErrorCode::NotConfigured, $result->errorCode === IntegrationErrorCode::UnsupportedOperation => $this->registry->configuredStatus($provider),
            default => $result->errorCode?->connectionStatus() ?? ConnectionStatus::HealthUnknown,
        };

        $provider->forceFill([
            'connection_status' => $status,
            'last_health_check_at' => Carbon::now(),
            'last_health_status' => $result->ok ? 'ok' : ($result->errorCode->value ?? 'UNKNOWN'),
            'last_health_message' => mb_substr($result->message, 0, 500),
        ])->save();

        $this->auditor->record('connection.tested', $provider->code, $provider, [
            'environment' => $provider->environment->value,
            'trigger' => $trigger,
            'ok' => $result->ok,
            'status' => $status->value,
            'error_code' => $result->errorCode?->value,
            'latency_ms' => $latency,
        ], actor: $actor);

        return new HealthResult($result->ok, $result->message, $result->errorCode, $result->detectedVersion, $latency);
    }
}
