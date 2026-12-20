<?php

namespace Modules\Integration\Exceptions;

use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Modules\Integration\Enums\IntegrationErrorCode;
use Modules\Integration\Support\LogSanitizer;
use RuntimeException;
use Throwable;

/**
 * Galat ternormalisasi dari provider/adaptor. Pesan selalu disanitasi
 * (tidak pernah memuat token/password) sehingga aman disimpan & ditampilkan.
 */
class IntegrationException extends RuntimeException
{
    /** @param  array<string, mixed>  $context */
    public function __construct(
        public readonly IntegrationErrorCode $errorCode,
        string $message,
        public readonly array $context = [],
        public readonly ?int $httpStatus = null,
        ?Throwable $previous = null,
    ) {
        parent::__construct(LogSanitizer::scrubString($message), 0, $previous);
    }

    /**
     * Bila lolos ke HTTP (mis. tarik referensi/kamus), tampilkan pesan
     * tersanitasi + kode — tanpa trace. Galat provider → 502, konfigurasi → 409.
     */
    public function render(Request $request): JsonResponse
    {
        $status = match ($this->errorCode) {
            IntegrationErrorCode::NotConfigured, IntegrationErrorCode::UnsupportedOperation, IntegrationErrorCode::Conflict => 409,
            IntegrationErrorCode::Validation => 422,
            default => 502,
        };

        return ApiResponse::error($this->getMessage(), ['code' => $this->errorCode->value], $status);
    }

    public static function notConfigured(string $message): self
    {
        return new self(IntegrationErrorCode::NotConfigured, $message);
    }

    public static function unsupported(string $message): self
    {
        return new self(IntegrationErrorCode::UnsupportedOperation, $message);
    }
}
