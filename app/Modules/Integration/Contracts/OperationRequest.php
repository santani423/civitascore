<?php

namespace Modules\Integration\Contracts;

use Modules\Integration\Enums\OperationType;

final class OperationRequest
{
    /**
     * @param  array<string, mixed>  $payload  record yang sudah dipetakan (nama kolom provider)
     * @param  array<string, mixed>  $key  kunci untuk update/delete
     * @param  array<int, string>  $keyFields  kolom pembentuk ID komposit bila provider tidak mengembalikan ID tunggal
     */
    public function __construct(
        public readonly string $operation,
        public readonly OperationType $type,
        public readonly array $payload = [],
        public readonly array $key = [],
        public readonly ?string $externalIdField = null,
        public readonly array $keyFields = [],
        public readonly ?string $idempotencyKey = null,
        public readonly ?string $internalRef = null,
    ) {}
}
