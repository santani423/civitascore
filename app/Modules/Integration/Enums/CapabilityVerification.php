<?php

namespace Modules\Integration\Enums;

/**
 * Seberapa kuat dasar dokumentasi sebuah kapabilitas adapter.
 * Hanya DOCUMENTED yang boleh dijalankan sinkronisasinya; NEEDS_VERIFICATION
 * boleh diuji di sandbox oleh Integration Admin; RESEARCH_REQUIRED diblokir.
 */
enum CapabilityVerification: string
{
    case Documented = 'DOCUMENTED';
    case NeedsVerification = 'NEEDS_VERIFICATION';
    case ResearchRequired = 'RESEARCH_REQUIRED';

    public function label(): string
    {
        return match ($this) {
            self::Documented => 'Terdokumentasi resmi',
            self::NeedsVerification => 'Perlu verifikasi di sandbox',
            self::ResearchRequired => 'Perlu riset (diblokir)',
        };
    }
}
