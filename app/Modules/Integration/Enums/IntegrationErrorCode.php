<?php

namespace Modules\Integration\Enums;

/**
 * Kode galat ternormalisasi (ErrorMapper). Menentukan status record dan
 * apakah boleh dicoba ulang otomatis.
 */
enum IntegrationErrorCode: string
{
    case AuthFailed = 'AUTH_FAILED';
    case TokenExpired = 'TOKEN_EXPIRED';
    case Network = 'NETWORK';
    case Timeout = 'TIMEOUT';
    case RateLimited = 'RATE_LIMITED';
    case ProviderUnavailable = 'PROVIDER_UNAVAILABLE';
    case ProviderRejected = 'PROVIDER_REJECTED';
    case Validation = 'VALIDATION';
    case VersionMismatch = 'VERSION_MISMATCH';
    case Conflict = 'CONFLICT';
    case UnsupportedOperation = 'UNSUPPORTED_OPERATION';
    case NotConfigured = 'NOT_CONFIGURED';
    case Unknown = 'UNKNOWN';

    public function retryable(): bool
    {
        return in_array($this, [self::Network, self::Timeout, self::RateLimited, self::ProviderUnavailable, self::TokenExpired], true);
    }

    public function syncStatus(): SyncStatus
    {
        return match ($this) {
            self::AuthFailed => SyncStatus::FailedAuth,
            self::Validation, self::VersionMismatch => SyncStatus::FailedValidation,
            self::ProviderRejected => SyncStatus::Rejected,
            self::Conflict => SyncStatus::Conflict,
            self::Network, self::Timeout, self::RateLimited, self::ProviderUnavailable, self::TokenExpired => SyncStatus::RetryWait,
            self::UnsupportedOperation, self::NotConfigured, self::Unknown => SyncStatus::NeedsManualReview,
        };
    }

    public function connectionStatus(): ConnectionStatus
    {
        return match ($this) {
            self::AuthFailed, self::TokenExpired => ConnectionStatus::AuthFailed,
            self::Network, self::Timeout, self::ProviderUnavailable => ConnectionStatus::NetworkError,
            self::NotConfigured => ConnectionStatus::NotConfigured,
            default => ConnectionStatus::HealthUnknown,
        };
    }

    public function label(): string
    {
        return match ($this) {
            self::AuthFailed => 'Autentikasi ditolak provider',
            self::TokenExpired => 'Token kedaluwarsa',
            self::Network => 'Gangguan jaringan',
            self::Timeout => 'Waktu tunggu habis',
            self::RateLimited => 'Batas laju terlampaui',
            self::ProviderUnavailable => 'Provider tidak tersedia',
            self::ProviderRejected => 'Data ditolak provider',
            self::Validation => 'Validasi gagal',
            self::VersionMismatch => 'Versi API/kolom tidak cocok',
            self::Conflict => 'Konflik data',
            self::UnsupportedOperation => 'Operasi tidak didukung',
            self::NotConfigured => 'Provider belum dikonfigurasi',
            self::Unknown => 'Galat tidak dikenal',
        };
    }
}
