<?php

namespace Modules\Integration\Adapters\Mock;

use Illuminate\Support\Facades\Cache;
use Modules\Integration\Contracts\HealthResult;
use Modules\Integration\Contracts\OperationRequest;
use Modules\Integration\Contracts\OperationResult;
use Modules\Integration\Contracts\ProviderAdapter;
use Modules\Integration\Contracts\ProviderContext;
use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Enums\OperationType;
use Modules\Integration\Exceptions\IntegrationException;
use Modules\Integration\Services\CallLogger;

/**
 * Provider simulasi — TIDAK PERNAH melakukan koneksi jaringan. Dipakai untuk
 * pelatihan operator, UAT alur (approval, retry, rekonsiliasi) dan test
 * otomatis. Perilaku diatur lewat settings.simulate:
 *   mode            ok | auth_fail | timeout | unavailable | version_mismatch
 *   reject_refs     [internalRef]  → PROVIDER_REJECTED
 *   conflict_refs   [internalRef]  → CONFLICT
 *   no_id_refs      [internalRef]  → diterima tanpa ID (ACCEPTED, belum terverifikasi)
 *   fail_first      N → N percobaan pertama per record gagal NETWORK (uji retry)
 *   references      {operasi: [baris]} untuk tarik data referensi
 * Hasil pengujian dengan mock berlabel MOCK TESTED — bukan bukti koneksi resmi.
 */
class MockProviderAdapter implements ProviderAdapter
{
    public function __construct(private readonly CallLogger $logger) {}

    public function code(): string
    {
        return 'mock';
    }

    public function testConnection(ProviderContext $context): HealthResult
    {
        $this->guard($context, 'testConnection');
        $this->log($context, 'testConnection', 'success');

        return new HealthResult(true, 'Mock merespons (SIMULASI — bukan koneksi ke sistem nasional).', detectedVersion: 'mock-1', latencyMs: 1);
    }

    public function execute(ProviderContext $context, OperationRequest $request): OperationResult
    {
        $this->guard($context, $request->operation);
        $simulate = (array) $context->provider->setting('simulate', []);
        $ref = (string) $request->internalRef;

        $failFirst = (int) ($simulate['fail_first'] ?? 0);

        if ($failFirst > 0) {
            $counter = 'integration-mock-fail:'.$request->idempotencyKey;
            $attempt = (int) Cache::increment($counter);
            Cache::put($counter, $attempt, 3600);

            if ($attempt <= $failFirst) {
                $this->log($context, $request->operation, 'failure', IntegrationErrorCode::Network);

                throw new IntegrationException(IntegrationErrorCode::Network, "Simulasi gangguan jaringan (percobaan {$attempt}/{$failFirst}).");
            }
        }

        if (in_array($ref, (array) ($simulate['reject_refs'] ?? []), true)) {
            $this->log($context, $request->operation, 'failure', IntegrationErrorCode::ProviderRejected);

            throw new IntegrationException(IntegrationErrorCode::ProviderRejected, 'Simulasi: provider menolak data (validasi sisi provider).');
        }

        if (in_array($ref, (array) ($simulate['conflict_refs'] ?? []), true)) {
            $this->log($context, $request->operation, 'failure', IntegrationErrorCode::Conflict);

            throw new IntegrationException(IntegrationErrorCode::Conflict, 'Simulasi: data sudah ada di provider dengan isi berbeda.');
        }

        $this->log($context, $request->operation, 'success', request: ['fields' => array_keys($request->payload)]);

        if ($request->type === OperationType::Read) {
            return new OperationResult(true, summary: ['rows' => 0, 'simulated' => true]);
        }

        if (in_array($ref, (array) ($simulate['no_id_refs'] ?? []), true)) {
            return new OperationResult(true, null, ['simulated' => true, 'note' => 'tanpa ID']);
        }

        $externalId = 'MOCK-'.strtoupper(substr(hash('sha256', $request->operation.'|'.$ref), 0, 20));

        return new OperationResult(true, $externalId, ['simulated' => true, $request->externalIdField ?? 'id' => $externalId]);
    }

    public function describeOperation(ProviderContext $context, string $operation): ?array
    {
        $this->guard($context, 'describe');

        return match ($operation) {
            'mock.student.upsert' => ['nim', 'nama', 'nik', 'jenis_kelamin'],
            'mock.lecturer.link' => ['nidn'],
            default => null,
        };
    }

    public function fetchReference(ProviderContext $context, string $operation): array
    {
        $this->guard($context, $operation);
        $rows = (array) data_get($context->provider->settings ?? [], "simulate.references.{$operation}", []);
        $this->log($context, $operation, 'success', response: ['rows' => count($rows)]);

        return array_values(array_filter($rows, 'is_array'));
    }

    private function guard(ProviderContext $context, string $operation): void
    {
        if ($context->environment !== IntegrationEnvironment::Sandbox) {
            throw IntegrationException::notConfigured('Mock provider hanya tersedia di sandbox.');
        }

        if ($context->secret('api_key') === null) {
            throw new IntegrationException(IntegrationErrorCode::AuthFailed, 'API key mock belum diisi.');
        }

        $mode = (string) $context->provider->setting('simulate.mode', 'ok');
        $error = match ($mode) {
            'auth_fail' => new IntegrationException(IntegrationErrorCode::AuthFailed, 'Simulasi: kredensial ditolak.'),
            'timeout' => new IntegrationException(IntegrationErrorCode::Timeout, 'Simulasi: provider tidak merespons dalam batas waktu.'),
            'unavailable' => new IntegrationException(IntegrationErrorCode::ProviderUnavailable, 'Simulasi: provider sedang tidak tersedia (HTTP 503).'),
            'version_mismatch' => new IntegrationException(IntegrationErrorCode::VersionMismatch, 'Simulasi: respons tidak sesuai kontrak versi API.'),
            default => null,
        };

        if ($error !== null) {
            $this->log($context, $operation, 'failure', $error->errorCode, $error->getMessage());

            throw $error;
        }
    }

    /**
     * @param  array<string, mixed>  $request
     * @param  array<string, mixed>  $response
     */
    private function log(ProviderContext $context, string $operation, string $outcome, ?IntegrationErrorCode $error = null, ?string $message = null, array $request = [], array $response = []): void
    {
        $this->logger->log($context, $operation, 'MOCK', 'mock://local/'.$operation, null, 0, $outcome, $error, $message, $request, $response);
    }
}
