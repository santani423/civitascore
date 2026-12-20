<?php

namespace Modules\Integration\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;
use Modules\Integration\Catalog\ProviderCatalog;
use Modules\Integration\Contracts\ProviderContext;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Exceptions\IntegrationException;
use Modules\Integration\Support\LogSanitizer;

/**
 * Satu-satunya jalur HTTP keluar ke provider nasional:
 * - TLS wajib (https). HTTP polos hanya untuk provider yang memang
 *   terpasang di jaringan kampus (Neo Feeder) DAN host privat/terdaftar.
 * - Timeout, rate limit per provider, header korelasi, tanpa redirect.
 * - Kegagalan dipetakan ke IntegrationErrorCode; respons non-JSON dianggap
 *   VERSION_MISMATCH (kontrak berubah) — tidak pernah dianggap sukses.
 * - Setiap panggilan dicatat ringkasannya (CallLogger), tanpa rahasia.
 */
class HttpTransport
{
    public const USER_AGENT = 'OneAtma-Integration/1.0';

    public function __construct(private readonly CallLogger $logger) {}

    /**
     * @param  array{json?: array<string, mixed>, query?: array<string, mixed>, token?: string|null}  $options
     * @param  array<string, mixed>  $summary  ringkasan permintaan yang aman dicatat
     * @return array<string, mixed>
     *
     * @throws IntegrationException
     */
    public function send(ProviderContext $context, string $method, string $url, array $options, string $operation, array $summary = []): array
    {
        $this->assertUrlAllowed($context, $url);
        $this->throttle($context);

        $started = hrtime(true);
        $status = null;

        try {
            $response = $this->request($context, $options)->send($method, $url, array_filter([
                'json' => $options['json'] ?? null,
                'query' => $options['query'] ?? null,
            ], fn ($v) => $v !== null));
            $status = $response->status();
            $body = $this->decode($response);
        } catch (ConnectionException $e) {
            $code = str_contains(strtolower($e->getMessage()), 'timed out') || str_contains($e->getMessage(), 'cURL error 28')
                ? IntegrationErrorCode::Timeout : IntegrationErrorCode::Network;
            $error = new IntegrationException($code, $code === IntegrationErrorCode::Timeout
                ? 'Provider tidak merespons dalam batas waktu.' : 'Tidak dapat terhubung ke provider (jaringan/DNS/TLS).', previous: $e);
            $this->logFailure($context, $operation, $method, $url, null, $started, $error, $summary);

            throw $error;
        } catch (IntegrationException $e) {
            $this->logFailure($context, $operation, $method, $url, $status, $started, $e, $summary);

            throw $e;
        }

        $this->logger->log($context, $operation, $method, $url, $status, $this->elapsed($started), 'success', request: $summary, response: self::shape($body));

        return $body;
    }

    /** Catat kegagalan level protokol yang dideteksi adapter (mis. error_code ≠ 0). */
    public function logProviderError(ProviderContext $context, string $operation, string $method, string $url, IntegrationException $error, array $summary = []): void
    {
        $this->logger->log($context, $operation, $method, $url, $error->httpStatus, 0, 'provider_error', $error->errorCode, $error->getMessage(), $summary);
    }

    /** @param  array{token?: string|null}  $options */
    private function request(ProviderContext $context, array $options): PendingRequest
    {
        $timeout = max(1, min(120, (int) $context->provider->timeout_seconds));
        $request = Http::timeout($timeout)
            ->connectTimeout(min(10, $timeout))
            ->acceptJson()
            ->withUserAgent(self::USER_AGENT)
            ->withHeaders(['X-Correlation-ID' => $context->correlationId])
            ->withOptions(['allow_redirects' => false, 'verify' => true]);

        if (! empty($options['token'])) {
            $request = $request->withToken((string) $options['token']);
        }

        return $request;
    }

    /** @return array<string, mixed> */
    private function decode(Response $response): array
    {
        $status = $response->status();

        if ($status >= 300) {
            $hint = self::providerMessage($response->json());
            $suffix = $hint !== null ? " Pesan provider: {$hint}" : '';

            throw match (true) {
                $status === 401, $status === 403 => new IntegrationException(IntegrationErrorCode::AuthFailed, "Autentikasi/otorisasi ditolak provider (HTTP {$status}).{$suffix}", httpStatus: $status),
                $status === 429 => new IntegrationException(IntegrationErrorCode::RateLimited, 'Provider membatasi laju permintaan (HTTP 429).', httpStatus: $status),
                $status === 409 => new IntegrationException(IntegrationErrorCode::Conflict, "Provider melaporkan konflik data (HTTP 409).{$suffix}", httpStatus: $status),
                $status >= 500 => new IntegrationException(IntegrationErrorCode::ProviderUnavailable, "Provider sedang bermasalah (HTTP {$status}).", httpStatus: $status),
                $status < 400 => new IntegrationException(IntegrationErrorCode::ProviderRejected, "Provider mengalihkan permintaan (HTTP {$status}); redirect tidak diikuti — periksa base URL.", httpStatus: $status),
                default => new IntegrationException(IntegrationErrorCode::ProviderRejected, "Permintaan ditolak provider (HTTP {$status}).{$suffix}", httpStatus: $status),
            };
        }

        $json = $response->json();

        if (! is_array($json)) {
            throw new IntegrationException(IntegrationErrorCode::VersionMismatch, 'Respons provider bukan JSON yang dikenali — kemungkinan URL/versi API tidak sesuai.', httpStatus: $status);
        }

        return $json;
    }

    private function assertUrlAllowed(ProviderContext $context, string $url): void
    {
        $parts = parse_url($url);
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));

        if ($host === '' || isset($parts['user']) || isset($parts['pass'])) {
            throw IntegrationException::notConfigured('Base URL provider tidak valid.');
        }

        if ($scheme === 'https') {
            return;
        }

        $catalog = ProviderCatalog::find($context->provider->code) ?? [];

        if ($scheme === 'http' && ($catalog['allows_private_http'] ?? false) && $this->isPrivateHost($host, (array) $context->provider->setting('private_hosts', []))) {
            return;
        }

        throw IntegrationException::notConfigured('Koneksi wajib memakai HTTPS. HTTP hanya diizinkan untuk Neo Feeder di jaringan internal kampus (host privat/terdaftar).');
    }

    /** @param  array<int, string>  $allowList */
    private function isPrivateHost(string $host, array $allowList): bool
    {
        $host = trim($host, '[]');

        if (in_array($host, array_map('strtolower', $allowList), true) || $host === 'localhost' || ! str_contains($host, '.') && ! str_contains($host, ':')) {
            return true;
        }

        if (filter_var($host, FILTER_VALIDATE_IP)) {
            return filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;
        }

        return false;
    }

    private function throttle(ProviderContext $context): void
    {
        $limit = max(1, (int) $context->provider->rate_limit_per_minute);
        $key = 'integration-provider:'.$context->provider->university_id.':'.$context->provider->code;

        if (RateLimiter::tooManyAttempts($key, $limit)) {
            throw new IntegrationException(IntegrationErrorCode::RateLimited, "Batas {$limit} panggilan/menit ke provider ini tercapai; dicoba lagi otomatis.");
        }

        RateLimiter::hit($key, 60);
    }

    /** @param  array<string, mixed>  $summary */
    private function logFailure(ProviderContext $context, string $operation, string $method, string $url, ?int $status, int|float $started, IntegrationException $error, array $summary): void
    {
        $this->logger->log($context, $operation, $method, $url, $status ?? $error->httpStatus, $this->elapsed($started), 'failure', $error->errorCode, $error->getMessage(), $summary);
    }

    private function elapsed(int|float $started): int
    {
        return (int) round((hrtime(true) - $started) / 1_000_000);
    }

    /**
     * Bentuk respons (kunci + jumlah baris), bukan isinya.
     *
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>
     */
    public static function shape(array $body): array
    {
        $shape = [];

        foreach (array_slice($body, 0, 20, true) as $key => $value) {
            $shape[$key] = match (true) {
                is_array($value) && array_is_list($value) => ['rows' => count($value)],
                is_array($value) => ['keys' => array_slice(array_keys($value), 0, 20)],
                in_array($key, ['error_code', 'error_desc', 'message', 'status', 'code'], true) => is_string($value) ? mb_substr(LogSanitizer::scrubString($value), 0, 300) : $value,
                default => gettype($value),
            };
        }

        return $shape;
    }

    public static function providerMessage(mixed $json): ?string
    {
        if (! is_array($json)) {
            return null;
        }

        foreach (['error_desc', 'message', 'error', 'detail'] as $key) {
            if (isset($json[$key]) && is_string($json[$key]) && trim($json[$key]) !== '') {
                return mb_substr(LogSanitizer::scrubString(trim($json[$key])), 0, 300);
            }
        }

        return null;
    }
}
