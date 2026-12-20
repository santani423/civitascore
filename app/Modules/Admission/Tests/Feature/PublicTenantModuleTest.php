<?php

require_once __DIR__.'/../Support/helpers.php';

use Modules\Admission\Tests\Support\PmbWorld;
use Modules\Tenancy\Models\PlatformModule;
use Modules\Tenancy\Models\UniversityModule;

/*
 * Audit temuan 17: endpoint publik PMB memeriksa status modul `admission`
 * per tenant, bukan hanya status universitas.
 */

function pmbSetModule(PmbWorld $w, ?bool $enabled): void
{
    $module = PlatformModule::query()->firstOrCreate(['key' => 'admission'], ['name' => 'Penerimaan Mahasiswa Baru', 'is_active' => true]);
    UniversityModule::query()->where('university_id', $w->university->getKey())->where('module_id', $module->getKey())->delete();

    if ($enabled !== null) {
        UniversityModule::query()->create(['university_id' => $w->university->getKey(), 'module_id' => $module->getKey(), 'is_enabled' => $enabled, 'enabled_at' => now()]);
    }
}

it('menutup endpoint publik PMB untuk tenant yang modul admission-nya dinonaktifkan', function (): void {
    $w = PmbWorld::create($this);

    // Belum tercatat → tetap dibuka (mode kompatibel).
    pmbSetModule($w, null);
    $w->asPublic('GET', 'public/site')->assertOk();

    pmbSetModule($w, false);
    $w->asPublic('GET', 'public/site')->assertStatus(404)->assertJsonPath('errors.code', 'PMB_MODULE_DISABLED');
    $w->asPublic('POST', 'applicant/auth/login', ['login' => 'x@example.test', 'password' => 'salah'])->assertStatus(404);

    pmbSetModule($w, true);
    $w->asPublic('GET', 'public/site')->assertOk();

    // Mode ketat: baris yang belum tercatat ikut ditutup.
    pmbSetModule($w, null);
    config(['pmb.require_module_enabled' => true]);
    $w->asPublic('GET', 'public/site')->assertStatus(404);
});

it('melaporkan status modul di pemeriksaan kesiapan', function (): void {
    $w = PmbWorld::create($this);
    $check = fn () => collect(pmbOk($w->asStaff('admission_administrator', 'GET', 'system/readiness'))->json('data.checks'))->firstWhere('key', 'admission_module');

    pmbSetModule($w, null);
    expect($check()['status'])->toBe('warn');

    pmbSetModule($w, false);
    expect($check()['status'])->toBe('fail');

    pmbSetModule($w, true);
    expect($check()['status'])->toBe('ok');
});
