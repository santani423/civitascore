<?php

require_once __DIR__.'/../Support/helpers.php';

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Storage;
use Modules\Admission\Models\Application;
use Modules\Admission\Models\CbtQuestion;
use Modules\Admission\Tests\Support\PmbWorld;
use Modules\AuditLog\Models\AuditLog;
use Modules\FileManagement\Models\FileUpload;

beforeEach(function (): void {
    Storage::fake(config('pmb.storage_disk', 'local'));
    $this->w = PmbWorld::create($this);
    $this->cfg = pmbConfigure($this->w);
});

it('membangkitkan bukti pendaftaran PDF + QR setelah kirim; dapat diunduh pendaftar & petugas dan diverifikasi publik', function (): void {
    $token = pmbApplicantToken($this->w, 'bukti@example.test', 'Dewi Lestari');
    $appId = pmbSubmitApplication($this->w, $token, $this->cfg['wavePath'], 85);

    Artisan::call('pmb:tick');

    $proofs = fn () => FileUpload::query()->withoutGlobalScopes()->where('fileable_id', $appId)->where('path', 'like', '%/submission-proof/%')->get();
    expect($proofs())->toHaveCount(1)
        ->and($proofs()->first()->mime_type)->toBe('application/pdf')
        ->and(Storage::disk(config('pmb.storage_disk'))->get($proofs()->first()->path))->toStartWith('%PDF');

    $mine = pmbOk($this->w->asApplicant($token, 'GET', "applications/{$appId}/submission-proof"))->json('data');
    expect($mine['url'])->toContain('/pmb/files/')->and($mine['verification_url'])->toContain('/pmb/verifikasi-pendaftaran/');

    // Pendaftar lain tidak bisa mengambil bukti milik orang lain.
    $other = pmbApplicantToken($this->w, 'lain@example.test', 'Orang Lain');
    $this->w->asApplicant($other, 'GET', "applications/{$appId}/submission-proof")->assertNotFound();

    // Verifikasi publik: nama tersamar, nomor resmi, status.
    $code = basename($mine['verification_url']);
    $public = pmbOk($this->w->asPublic('GET', "public/submission-proofs/{$code}"))->json('data');
    $number = Application::query()->withoutGlobalScopes()->find($appId)->registration_number;
    expect($public['valid'])->toBeTrue()
        ->and($public['registration_number'])->toBe($number)
        ->and($public['name_masked'])->toBe('D*** L******')
        ->and($public['status'])->toContain('menunggu verifikasi');

    // Kode dipalsukan → 404 (HMAC tidak cocok).
    $this->w->asPublic('GET', 'public/submission-proofs/'.substr($code, 0, -1).(str_ends_with($code, '0') ? '1' : '0'))->assertNotFound();
    $this->w->asPublic('GET', 'public/submission-proofs/bukan-kode')->assertNotFound();

    // Petugas: unduh & bangkitkan ulang (wajib alasan, versi lama tetap ada, teraudit).
    pmbOk($this->w->asStaff('admission_verifier', 'GET', "applications/{$appId}/submission-proof"));
    $this->w->asStaff('admission_administrator', 'POST', "applications/{$appId}/submission-proof/regenerate", [])->assertUnprocessable();
    pmbOk($this->w->asStaff('admission_administrator', 'POST', "applications/{$appId}/submission-proof/regenerate", ['reason' => 'Nama di profil diperbaiki']));
    expect($proofs())->toHaveCount(2)
        ->and(AuditLog::query()->where('auditable_id', $appId)->where('reason', 'Nama di profil diperbaiki')->exists())->toBeTrue();
});

it('bukti pendaftaran tetap terbit untuk data lama/impor tanpa first_submitted_at (temuan E2E: HTTP 500)', function (): void {
    $token = pmbApplicantToken($this->w, 'impor@example.test', 'Data Impor');
    $appId = pmbSubmitApplication($this->w, $token, $this->cfg['wavePath'], 80);

    // Data hasil impor/migrasi: tanggal kirim pertama kosong, bukti belum pernah dibangkitkan.
    Application::query()->withoutGlobalScopes()->whereKey($appId)->update(['first_submitted_at' => null]);

    // Bangkitkan ulang agar templat PDF benar-benar dirender dengan data ini.
    pmbOk($this->w->asStaff('admission_administrator', 'POST', "applications/{$appId}/submission-proof/regenerate", ['reason' => 'Uji data impor']));
    $proof = pmbOk($this->w->asApplicant($token, 'GET', "applications/{$appId}/submission-proof"))->json('data');
    $code = basename($proof['verification_url']);
    $public = pmbOk($this->w->asPublic('GET', "public/submission-proofs/{$code}"))->json('data');
    expect($public['submitted_at'])->not->toBeNull(); // jatuh ke submitted_at

    // Kedua tanggal kosong pun tidak boleh membuat PDF gagal.
    Application::query()->withoutGlobalScopes()->whereKey($appId)->update(['submitted_at' => null]);
    pmbOk($this->w->asStaff('admission_administrator', 'POST', "applications/{$appId}/submission-proof/regenerate", ['reason' => 'Uji data tanpa tanggal kirim']));
    expect(pmbOk($this->w->asPublic('GET', "public/submission-proofs/{$code}"))->json('data.submitted_at'))->toBeNull();
});

it('bukti pendaftaran ditolak untuk draf yang belum dikirim', function (): void {
    $token = pmbApplicantToken($this->w, 'draf@example.test');
    $appId = pmbSubmitApplication($this->w, $token, $this->cfg['wavePath'], 70, submit: false);

    $this->w->asApplicant($token, 'GET', "applications/{$appId}/submission-proof")->assertStatus(409);
});

it('B2: tanggal lahir profil dikirim sebagai YYYY-MM-DD (bisa diisi ke input date)', function (): void {
    $token = pmbApplicantToken($this->w, 'lahir@example.test');
    pmbSubmitApplication($this->w, $token, $this->cfg['wavePath'], 80);

    expect(pmbOk($this->w->asApplicant($token, 'GET', 'profile'))->json('data.birth_date'))->toBe('2005-01-01');
});

it('B9: contoh nomor pendaftaran di situs publik mengikuti format nomor yang benar-benar diterbitkan', function (): void {
    $token = pmbApplicantToken($this->w, 'format@example.test');
    $appId = pmbSubmitApplication($this->w, $token, $this->cfg['wavePath'], 80);
    $issued = Application::query()->withoutGlobalScopes()->find($appId)->registration_number;

    $example = pmbOk($this->w->asPublic('GET', 'public/site'))->json('data.registration_number_example');
    expect($example)->toBe('PMB27-REG-000001')
        ->and($issued)->toMatch('/^PMB27-REG-\d{6}$/');
});

it('B3: kunci jawaban CBT terlihat oleh panitia ujian, tersembunyi bagi peran lain, dan perubahannya teraudit tanpa membocorkan kunci', function (): void {
    $w = PmbWorld::create($this, 'UPMB3');
    $cfg = pmbConfigure($w, withCbt: true);
    $component = collect(pmbOk($w->asStaff('admission_selection_committee', 'GET', "selection-schemes/{$cfg['scheme']}"))->json('data.components'))->firstWhere('code', 'TPA');
    $schedule = pmbOk($w->asStaff('admission_administrator', 'POST', "waves/{$cfg['wave']}/exam-schedules", [
        'selection_component_id' => $component['id'], 'wave_path_ids' => [$cfg['wavePath']], 'mode' => 'cbt', 'title' => 'TPA', 'exam_date' => now()->toDateString(), 'cbt_duration_minutes' => 60,
    ]))->json('data.id');

    $created = pmbOk($w->asStaff('admission_administrator', 'POST', "exam-schedules/{$schedule}/cbt-questions", [
        'question' => 'Ibu kota Indonesia?', 'correct_option' => 'B', 'points' => 1,
        'options' => [['key' => 'A', 'text' => 'Bandung'], ['key' => 'B', 'text' => 'Jakarta']],
    ]))->json('data');
    expect($created['correct_option'])->toBe('B');

    $list = pmbOk($w->asStaff('admission_administrator', 'GET', "exam-schedules/{$schedule}/cbt-questions"))->json('data');
    expect($list[0]['correct_option'])->toBe('B');
    $w->asStaff('admission_verifier', 'GET', "exam-schedules/{$schedule}/cbt-questions")->assertForbidden();

    // Ubah hanya teks soal: kunci lama dipertahankan (tidak perlu diisi ulang).
    $updated = pmbOk($w->asStaff('admission_administrator', 'PATCH', "cbt-questions/{$created['id']}", ['question' => 'Ibu kota negara Indonesia?']))->json('data');
    expect($updated['correct_option'])->toBe('B');
    pmbOk($w->asStaff('admission_administrator', 'PATCH', "cbt-questions/{$created['id']}", ['correct_option' => 'A']));

    // Model tetap menyembunyikan kunci untuk serialisasi umum (peserta).
    expect(CbtQuestion::query()->withoutGlobalScopes()->find($created['id'])->toArray())->not->toHaveKey('correct_option');

    $logs = AuditLog::query()->where('auditable_id', $created['id'])->orderBy('created_at')->get();
    expect($logs)->toHaveCount(3);
    $keyChange = $logs->last();
    expect($keyChange->new_values)->toHaveKey('answer_key_fingerprint')
        ->and(json_encode([$keyChange->old_values, $keyChange->new_values]))->not->toContain('"A"')->not->toContain('"B"');
});
