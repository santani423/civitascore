<?php

namespace Modules\Integration\Services;

use Illuminate\Support\Carbon;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Contracts\ProviderContext;
use Modules\Integration\Exceptions\IntegrationException;

/**
 * Siklus hidup token akses provider. Token disimpan terenkripsi pada baris
 * kredensial (bukan cache/log), dengan margin keamanan sebelum kedaluwarsa.
 * TTL: konfigurasi provider → katalog (SISTER 60 menit) → 30 menit bila
 * provider tidak mendokumentasikan masa berlaku (Neo Feeder).
 */
class TokenManager
{
    public const SAFETY_MARGIN_SECONDS = 120;

    public const DEFAULT_TTL_MINUTES = 30;

    /**
     * @param  callable(): string  $issue  meminta token baru ke provider
     *
     * @throws IntegrationException
     */
    public function token(ProviderContext $context, callable $issue): string
    {
        $credential = $context->credential ?? throw IntegrationException::notConfigured('Kredensial aktif belum tersedia.');
        $credential->refresh();

        if ($credential->access_token && $credential->token_expires_at?->isFuture()) {
            return $credential->access_token;
        }

        $token = $issue();
        $ttl = $context->provider->token_ttl_minutes
            ?? (ProviderCatalog::find($context->provider->code)['token_ttl_minutes'] ?? null)
            ?? self::DEFAULT_TTL_MINUTES;

        $credential->forceFill([
            'access_token' => $token,
            'token_expires_at' => Carbon::now()->addMinutes(max(1, (int) $ttl))->subSeconds(self::SAFETY_MARGIN_SECONDS),
            'last_used_at' => Carbon::now(),
        ])->save();

        return $token;
    }

    public function invalidate(ProviderContext $context): void
    {
        $context->credential?->forceFill(['access_token' => null, 'token_expires_at' => null])->save();
    }
}
