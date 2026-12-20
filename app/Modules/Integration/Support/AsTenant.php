<?php

namespace Modules\Integration\Support;

use App\Support\Tenancy\TenantContext;

/** Jalankan callback dalam konteks tenant tertentu (worker/console), lalu pulihkan konteks semula. */
final class AsTenant
{
    /**
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public static function run(string $universityId, callable $callback): mixed
    {
        $context = app(TenantContext::class);
        $previous = $context->universityId();
        $context->setUniversityId($universityId);

        try {
            return $callback();
        } finally {
            $context->setUniversityId($previous);
        }
    }
}
