<?php

namespace Modules\Integration\Enums;

/**
 * Status ketersediaan akses resmi sebuah provider bagi kampus — terpisah
 * dari status koneksi teknis. Nilai bawaan berasal dari ProviderCatalog
 * (hasil riset, docs/integrasi/01); Integration Admin dapat memperbaruinya
 * (mis. ACCESS_GRANTED setelah akun resmi diterima) dengan catatan.
 */
enum AccessStatus: string
{
    case AccessGranted = 'ACCESS_GRANTED';
    case AccessPending = 'ACCESS_PENDING';
    case ResearchRequired = 'RESEARCH_REQUIRED';
    case NotConfigured = 'NOT_CONFIGURED';
    case PortalOnly = 'PORTAL_ONLY';
    case NotSupported = 'NOT_SUPPORTED';

    public function label(): string
    {
        return match ($this) {
            self::AccessGranted => 'Akses resmi diterima',
            self::AccessPending => 'Menunggu akses resmi',
            self::ResearchRequired => 'Perlu riset/konfirmasi resmi',
            self::NotConfigured => 'Belum dikonfigurasi',
            self::PortalOnly => 'Hanya portal (tanpa API)',
            self::NotSupported => 'Tidak didukung',
        };
    }

    /** Hanya status ini yang mengizinkan adapter dipanggil. */
    public function allowsAdapter(): bool
    {
        return $this === self::AccessGranted || $this === self::AccessPending;
    }

    /** @return array<int, array{value: string, label: string}> */
    public static function options(): array
    {
        return array_map(fn (self $case) => ['value' => $case->value, 'label' => $case->label()], self::cases());
    }
}
