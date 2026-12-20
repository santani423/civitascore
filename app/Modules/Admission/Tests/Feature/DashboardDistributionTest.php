<?php

require_once __DIR__.'/../Support/helpers.php';

use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Storage;
use Modules\Admission\Services\Reporting\ReportService;
use Modules\Admission\Tests\Support\PmbWorld;

/*
 * Audit temuan 9: sebaran per jalur/prodi/gelombang dan perbandingan
 * antarperiode tersedia lengkap dengan label untuk dashboard.
 */

beforeEach(function (): void {
    Storage::fake(config('pmb.storage_disk', 'local'));
    config(['pmb.captcha.driver' => 'none']);
});

it('mengirim sebaran per jalur, prodi, dan gelombang beserta labelnya serta menghormati scope prodi', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);
    pmbSubmitApplication($w, pmbApplicantToken($w, 'a@example.test'), $cfg['wavePath'], 85);
    pmbSubmitApplication($w, pmbApplicantToken($w, 'b@example.test', 'Citra'), $cfg['wavePath'], 80, $w->otherProgram->getKey());

    $s = pmbOk($w->asStaff('admission_administrator', 'GET', 'dashboard/summary', ['period_id' => $cfg['period']]))->json('data');
    expect($s['kpi_05_by_path'][$cfg['path']])->toBe(2)
        ->and($s['kpi_05_labels']['paths'][$cfg['path']])->toBe('Reguler')
        ->and($s['kpi_05_by_program_first_choice'][$w->program->getKey()])->toBe(1)
        ->and($s['kpi_05_labels']['programs'][$w->otherProgram->getKey()])->toBe($w->otherProgram->name)
        ->and($s['kpi_05_labels']['waves'][$cfg['wave']])->toBe('PMB27 · Gelombang 1');

    // Petugas ber-scope prodi TI hanya melihat pendaftar TI.
    $scoped = $w->staffWithRole('admission_verifier', ['type' => 'study_program', 'id' => $w->program->getKey()]);
    $scopedSummary = pmbOk($w->asStaff($scoped, 'GET', 'dashboard/summary', ['period_id' => $cfg['period']]))->json('data');
    expect($scopedSummary['kpi_05_by_path'][$cfg['path']])->toBe(1)
        ->and($scopedSummary['kpi_05_labels']['programs'])->not->toHaveKey($w->otherProgram->getKey());
});

it('membandingkan periode per hari relatif dari snapshot harian', function (): void {
    // Waktu dibekukan: gelombang dibuka "1 jam lalu", jadi tanpa ini test gagal bila
    // dijalankan 00:00–00:59 WIB (gelombang terbuka kemarin menurut WIB → snapshot hari ini = H+1).
    $this->travelTo(CarbonImmutable::parse('2027-02-10 10:00', 'Asia/Jakarta'));
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);
    pmbSubmitApplication($w, pmbApplicantToken($w, 'a@example.test'), $cfg['wavePath'], 85);

    app(TenantContext::class)->setUniversityId($w->university->getKey());
    app(ReportService::class)->snapshotDaily(CarbonImmutable::now('Asia/Jakarta'));
    app(TenantContext::class)->setUniversityId(null);

    $series = pmbOk($w->asStaff('admission_administrator', 'GET', 'dashboard/comparison', ['period_ids' => [$cfg['period']], 'metric' => 'submitted', 'max_day' => 30]))->json('data');
    expect($series)->toHaveKey('PMB27')
        ->and($series['PMB27'][0]['day'])->toBe(0)
        ->and($series['PMB27'][0]['value'])->toEqual(1);
});

it('H+n dihitung per tanggal kalender zona universitas, juga dekat tengah malam dan di zona barat UTC', function (string $timezone): void {
    // Gelombang dibuka 22:30 waktu lokal (now − 1 jam); snapshot tanggal yang sama = H+0, besoknya = H+1.
    $this->travelTo(CarbonImmutable::parse('2027-02-10 23:30', $timezone));
    $w = PmbWorld::create($this);
    $w->university->forceFill(['timezone' => $timezone])->save();
    $cfg = pmbConfigure($w);
    pmbSubmitApplication($w, pmbApplicantToken($w, 'malam@example.test'), $cfg['wavePath'], 85);

    app(TenantContext::class)->setUniversityId($w->university->getKey());
    $local = CarbonImmutable::now($timezone);
    app(ReportService::class)->snapshotDaily($local);
    app(ReportService::class)->snapshotDaily($local->addDay());
    app(TenantContext::class)->setUniversityId(null);

    $series = pmbOk($w->asStaff('admission_administrator', 'GET', 'dashboard/comparison', ['period_ids' => [$cfg['period']], 'metric' => 'submitted', 'max_day' => 30]))->json('data');
    expect(array_column($series['PMB27'], 'day'))->toBe([0, 1])
        ->and(array_column($series['PMB27'], 'value'))->toEqual([1, 1]);
})->with(['WIB' => 'Asia/Jakarta', 'zona barat UTC' => 'America/New_York']);
