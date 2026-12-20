<?php

namespace Modules\Admission\Support;

use Illuminate\Support\Facades\DB;

/**
 * Status modul `admission` per universitas (tabel university_modules).
 *
 * Aturan (audit temuan 17):
 *  - baris ada & is_enabled = false → PMB ditutup untuk tenant itu;
 *  - baris ada & is_enabled = true  → PMB dibuka;
 *  - baris belum ada → dibuka (kompatibel dengan tenant lama yang belum
 *    dicatat), kecuali `pmb.require_module_enabled` = true (mode ketat).
 *    Pemeriksaan kesiapan menandai kondisi ini sebagai "perhatian".
 */
final class AdmissionModuleGate
{
    public const MODULE_KEY = 'admission';

    /** @return bool|null null = belum tercatat di university_modules */
    public static function state(string $universityId): ?bool
    {
        $value = DB::table('university_modules')
            ->join('modules', 'modules.id', '=', 'university_modules.module_id')
            ->where('modules.key', self::MODULE_KEY)
            ->where('university_modules.university_id', $universityId)
            ->value('university_modules.is_enabled');

        return $value === null ? null : (bool) $value;
    }

    public static function allows(string $universityId): bool
    {
        $state = self::state($universityId);

        return $state ?? ! config('pmb.require_module_enabled', false);
    }
}
