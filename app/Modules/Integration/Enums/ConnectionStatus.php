<?php

namespace Modules\Integration\Enums;

/**
 * Status koneksi provider. CONNECTED hanya diberikan oleh HealthCheckService
 * setelah autentikasi ke provider benar-benar berhasil — menyimpan URL atau
 * kredensial saja paling jauh menghasilkan CONFIGURED.
 */
enum ConnectionStatus: string
{
    case NotConfigured = 'NOT_CONFIGURED';
    case AccessPending = 'ACCESS_PENDING';
    case Configured = 'CONFIGURED';
    case AuthFailed = 'AUTH_FAILED';
    case NetworkError = 'NETWORK_ERROR';
    case SandboxConnected = 'SANDBOX_CONNECTED';
    case ProductionConnected = 'PRODUCTION_CONNECTED';
    case SyncError = 'SYNC_ERROR';
    case HealthUnknown = 'HEALTH_UNKNOWN';

    public function label(): string
    {
        return match ($this) {
            self::NotConfigured => 'Belum dikonfigurasi',
            self::AccessPending => 'Menunggu akses resmi',
            self::Configured => 'Terkonfigurasi (belum diuji)',
            self::AuthFailed => 'Autentikasi gagal',
            self::NetworkError => 'Gangguan jaringan',
            self::SandboxConnected => 'Terhubung (sandbox)',
            self::ProductionConnected => 'Terhubung (production)',
            self::SyncError => 'Galat sinkronisasi',
            self::HealthUnknown => 'Kesehatan tidak diketahui',
        };
    }

    public function isConnected(): bool
    {
        return $this === self::SandboxConnected || $this === self::ProductionConnected;
    }

    /** @return array<int, array{value: string, label: string}> */
    public static function options(): array
    {
        return array_map(fn (self $case) => ['value' => $case->value, 'label' => $case->label()], self::cases());
    }
}
