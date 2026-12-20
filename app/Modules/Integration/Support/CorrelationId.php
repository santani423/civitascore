<?php

namespace Modules\Integration\Support;

use Illuminate\Support\Str;

/** Correlation ID: satu per batch (`INT-<ulid>`), diturunkan per record & per panggilan. */
final class CorrelationId
{
    public static function new(): string
    {
        return 'INT-'.Str::ulid();
    }

    public static function forRecord(string $batchCorrelationId, string $recordId): string
    {
        return mb_substr($batchCorrelationId.':'.$recordId, 0, 100);
    }
}
