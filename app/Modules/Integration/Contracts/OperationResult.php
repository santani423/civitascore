<?php

namespace Modules\Integration\Contracts;

/**
 * Hasil operasi yang sudah divalidasi adapter. `accepted` = provider
 * menyatakan sukses secara eksplisit (mis. Neo Feeder error_code 0).
 * `externalId` wajib terisi untuk insert/link agar record boleh SYNCED.
 */
final class OperationResult
{
    /**
     * @param  array<string, mixed>  $summary  ringkasan respons (akan disanitasi lagi sebelum disimpan)
     * @param  array<int, array<string, mixed>>  $rows  baris untuk operasi baca
     */
    public function __construct(
        public readonly bool $accepted,
        public readonly ?string $externalId = null,
        public readonly array $summary = [],
        public readonly array $rows = [],
    ) {}
}
