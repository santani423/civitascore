<?php

namespace Modules\Integration\Services;

use Modules\Integration\Contracts\ProviderContext;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Models\IntegrationLog;
use Modules\Integration\Support\LogSanitizer;
use Throwable;

/**
 * Log teknis setiap panggilan provider. Yang disimpan hanya ringkasan
 * tersanitasi (nama fungsi, nama kolom, jumlah baris) — tidak pernah token,
 * password, atau nilai data pribadi. Kegagalan menulis log tidak boleh
 * menggagalkan sinkronisasi.
 */
class CallLogger
{
    /**
     * @param  array<string, mixed>  $request
     * @param  array<string, mixed>  $response
     */
    public function log(
        ProviderContext $context,
        string $operation,
        string $method,
        string $endpoint,
        ?int $statusCode,
        int $durationMs,
        string $outcome,
        ?IntegrationErrorCode $error = null,
        ?string $errorMessage = null,
        array $request = [],
        array $response = [],
    ): void {
        try {
            IntegrationLog::create([
                'provider_code' => $context->provider->code,
                'environment' => $context->environment->value,
                'integration_sync_record_id' => $context->syncRecordId,
                'correlation_id' => $context->correlationId,
                'operation' => mb_substr($operation, 0, 100),
                'http_method' => $method,
                'endpoint' => mb_substr(self::safeEndpoint($endpoint), 0, 255),
                'status_code' => $statusCode,
                'duration_ms' => $durationMs,
                'outcome' => $outcome,
                'error_code' => $error?->value,
                'error_message' => $errorMessage === null ? null : mb_substr(LogSanitizer::scrubString($errorMessage), 0, 1000),
                'request_summary' => $request === [] ? null : LogSanitizer::sanitize($request),
                'response_summary' => $response === [] ? null : LogSanitizer::sanitize($response),
            ]);
        } catch (Throwable $e) {
            report($e);
        }
    }

    /** Buang userinfo & nilai query string; nama parameter tetap terlihat. */
    public static function safeEndpoint(string $url): string
    {
        $parts = parse_url($url);

        if ($parts === false || ! isset($parts['host'])) {
            return LogSanitizer::scrubString(strtok($url, '?') ?: $url);
        }

        $safe = ($parts['scheme'] ?? 'https').'://'.$parts['host'].(isset($parts['port']) ? ':'.$parts['port'] : '').($parts['path'] ?? '');

        if (! empty($parts['query'])) {
            parse_str($parts['query'], $query);
            $safe .= '?'.implode('&', array_map(fn ($k) => $k.'=…', array_keys($query)));
        }

        return $safe;
    }
}
