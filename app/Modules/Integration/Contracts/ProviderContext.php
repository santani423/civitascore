<?php

namespace Modules\Integration\Contracts;

use Modules\Integration\Enums\IntegrationEnvironment;
use Modules\Integration\Models\IntegrationCredential;
use Modules\Integration\Models\IntegrationProvider;

/**
 * Semua yang dibutuhkan adapter untuk satu panggilan: provider, environment
 * aktif, URL, kredensial terdekripsi (hanya di memori proses backend), dan
 * correlation ID. Tidak pernah diserialisasi ke respons/log.
 */
final class ProviderContext
{
    /** @param  array<string, string>  $secrets */
    public function __construct(
        public readonly IntegrationProvider $provider,
        public readonly IntegrationEnvironment $environment,
        public readonly ?string $baseUrl,
        public readonly ?IntegrationCredential $credential,
        public readonly array $secrets,
        public readonly string $correlationId,
        public readonly ?string $syncRecordId = null,
    ) {}

    public function secret(string $key): ?string
    {
        $value = $this->secrets[$key] ?? null;

        return $value === null || $value === '' ? null : (string) $value;
    }

    public function withRecord(string $recordId, string $correlationId): self
    {
        return new self($this->provider, $this->environment, $this->baseUrl, $this->credential, $this->secrets, $correlationId, $recordId);
    }
}
