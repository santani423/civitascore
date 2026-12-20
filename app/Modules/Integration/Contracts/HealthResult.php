<?php

namespace Modules\Integration\Contracts;

use Modules\Integration\Enums\IntegrationErrorCode;

final class HealthResult
{
    public function __construct(
        public readonly bool $ok,
        public readonly string $message,
        public readonly ?IntegrationErrorCode $errorCode = null,
        public readonly ?string $detectedVersion = null,
        public readonly ?int $latencyMs = null,
    ) {}
}
