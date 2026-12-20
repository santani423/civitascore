<?php

namespace Modules\Integration\Support;

/** Hasil pemetaan satu record internal ke format provider. */
final class MappedRecord
{
    /**
     * @param  array<string, mixed>  $payload  record (nama kolom provider)
     * @param  array<string, mixed>  $key  kunci (update/komposit)
     * @param  array<string, array<int, string>>  $errors  galat per kolom eksternal
     */
    public function __construct(
        public readonly string $internalId,
        public readonly string $label,
        public readonly array $payload,
        public readonly array $key,
        public readonly array $errors,
        public readonly string $hash,
    ) {}

    public function valid(): bool
    {
        return $this->errors === [];
    }
}
