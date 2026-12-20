<?php

require_once __DIR__.'/../Support/helpers.php';

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Modules\Admission\Exceptions\InvalidTransitionException;
use Modules\Admission\Models\AdmissionDecision;
use Modules\Admission\Models\ApplicantAccount;
use Modules\Admission\Models\Application;
use Modules\Admission\Models\DuplicateFlag;
use Modules\Admission\Models\Quota;
use Modules\Admission\Models\ReRegistration;
use Modules\Admission\Models\StudentConversion;
use Modules\Admission\Tests\Support\PmbWorld;

/*
 * Bug lama manual-book 61 (B4, B7, B8, B11) dan celah validasi yang terlihat
 * saat isian "ID teknis" diganti pemilih: akun sekunder duplikat, kuota &
 * cakupan prodi pada koreksi hasil.
 */

beforeEach(function (): void {
    Storage::fake('local');
    config(['pmb.storage_disk' => 'local']);
});

function legacyPublishDecision(PmbWorld $w, string $applicationId, string $programId): AdmissionDecision
{
    $w->tenant();
    $application = Application::query()->withoutGlobalScopes()->findOrFail($applicationId);

    return AdmissionDecision::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $application->university_id, 'application_id' => $applicationId, 'decision' => 'accepted', 'source' => 'selection_run',
        'study_program_id' => $programId, 'study_system_id' => $w->system->getKey(), 'publication_status' => 'published', 'published_at' => now(),
    ]);
}

it('B11: akun sekunder indikasi duplikat hanya salah satu akun pada indikasi tersebut', function (): void {
    $w = PmbWorld::create($this);
    pmbApplicantToken($w, 'budi@example.test');
    pmbApplicantToken($w, 'budi.lain@example.test', 'Budi Lain');
    pmbApplicantToken($w, 'citra@example.test', 'Citra Dewi');
    $w->tenant();
    $id = fn (string $email) => ApplicantAccount::query()->withoutGlobalScopes()->where('email', $email)->value('id');
    $flag = DuplicateFlag::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $w->university->getKey(), 'applicant_account_id' => $id('budi.lain@example.test'), 'related_account_id' => $id('budi@example.test'),
        'type' => 'heuristic_match', 'status' => 'open',
    ]);

    // Akun pihak ketiga (sebelumnya diterima dan dinonaktifkan).
    $w->asStaff('admission_administrator', 'PATCH', "duplicate-flags/{$flag->getKey()}", ['status' => 'confirmed_duplicate', 'note' => 'Data identik.', 'secondary_account_id' => $id('citra@example.test')])
        ->assertStatus(422)->assertJsonPath('errors.secondary_account_id.0', 'Akun sekunder harus salah satu akun pada indikasi duplikat ini.');
    $w->tenant();
    expect(ApplicantAccount::query()->withoutGlobalScopes()->findOrFail($id('citra@example.test'))->status->value)->not->toBe('deactivated');

    pmbOk($w->asStaff('admission_administrator', 'PATCH', "duplicate-flags/{$flag->getKey()}", ['status' => 'confirmed_duplicate', 'note' => 'Data identik.', 'secondary_account_id' => $id('budi.lain@example.test')]));
    $w->tenant();
    expect(ApplicantAccount::query()->withoutGlobalScopes()->findOrFail($id('budi.lain@example.test'))->status->value)->toBe('deactivated')
        ->and(ApplicantAccount::query()->withoutGlobalScopes()->findOrFail($id('budi@example.test'))->status->value)->not->toBe('deactivated');
});

it('B11: koreksi hasil memakai kandidat ber-scope dan menolak kuota/usulan yang tidak sah', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);
    $a = pmbSubmitApplication($w, pmbApplicantToken($w, 'ani@example.test', 'Ani Lestari'), $cfg['wavePath'], 85);
    $b = pmbSubmitApplication($w, pmbApplicantToken($w, 'bayu@example.test', 'Bayu Saputra'), $cfg['wavePath'], 80, $w->otherProgram->getKey());
    legacyPublishDecision($w, $a, $w->program->getKey());
    legacyPublishDecision($w, $b, $w->otherProgram->getKey());

    $rows = collect(pmbOk($w->asStaff('admission_selection_committee', 'GET', 'result-corrections/candidates'))->json('data'));
    expect($rows->pluck('application_id')->sort()->values()->all())->toBe(collect([$a, $b])->sort()->values()->all())
        ->and($rows->firstWhere('application_id', $a)['quota_options'])->toHaveCount(2)
        ->and($rows->firstWhere('application_id', $a)['name'])->toBe('Ani Lestari');
    expect(collect(pmbOk($w->asStaff('admission_selection_committee', 'GET', 'result-corrections/candidates', ['search' => 'Bayu']))->json('data'))->pluck('application_id')->all())->toBe([$b]);

    // Petugas ber-scope prodi hanya melihat & mengoreksi prodinya.
    $scoped = $w->staffWithRole('admission_selection_committee', ['type' => 'study_program', 'id' => $w->program->getKey()]);
    expect(collect(pmbOk($w->asStaff($scoped, 'GET', 'result-corrections/candidates'))->json('data'))->pluck('application_id')->all())->toBe([$a]);
    $w->asStaff($scoped, 'POST', 'result-corrections', ['application_ids' => [$b], 'reason' => 'Salah input nilai rapor.'])
        ->assertStatus(403)->assertJsonPath('message', 'Sebagian aplikasi di luar cakupan program studi Anda.');

    // Usulan untuk aplikasi yang tidak diajukan.
    $w->asStaff('admission_selection_committee', 'POST', 'result-corrections', ['application_ids' => [$a], 'reason' => 'Salah input nilai rapor.', 'proposed' => [$b => ['decision' => 'rejected']]])
        ->assertStatus(422)->assertJsonValidationErrors("proposed.{$b}");

    // Kuota jalur lain pada periode yang sama.
    $otherPath = pmbOk($w->asStaff('admission_administrator', 'POST', 'admission-paths', ['code' => 'PRS', 'name' => 'Prestasi', 'category' => 'achievement', 'requires_exam' => false, 'is_active' => true]))->json('data.id');
    $w->tenant();
    $foreignQuota = Quota::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $w->university->getKey(), 'period_id' => $cfg['period'], 'admission_path_id' => $otherPath,
        'study_program_id' => $w->program->getKey(), 'study_system_id' => $w->system->getKey(), 'capacity' => 3,
    ]);
    $w->asStaff('admission_selection_committee', 'POST', 'result-corrections', ['application_ids' => [$a], 'reason' => 'Salah input nilai rapor.', 'proposed' => [$a => ['decision' => 'accepted', 'quota_id' => $foreignQuota->getKey()]]])
        ->assertStatus(422)->assertJsonValidationErrors(["proposed.{$a}.quota_id" => 'Kuota tujuan tidak sesuai periode/jalur pendaftaran ini.']);

    // Kuota sah dari daftar pilihan diterima.
    $validQuota = $rows->firstWhere('application_id', $a)['quota_options'][0]['id'];
    pmbOk($w->asStaff('admission_selection_committee', 'POST', 'result-corrections', ['application_ids' => [$a], 'reason' => 'Salah input nilai rapor.', 'proposed' => [$a => ['decision' => 'accepted', 'quota_id' => $validQuota]]]))
        ->assertStatus(201);
});

it('B8: kode syarat & target perbaikan dikirim bersama label', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);
    $token = pmbApplicantToken($w, 'budi@example.test');
    $id = pmbSubmitApplication($w, $token, $cfg['wavePath'], 85);

    $detail = pmbOk($w->asStaff('admission_verifier', 'GET', "applications/{$id}"))->json('data');
    expect($detail['unmet_for_verification'])->toContain('PAYMENT_NOT_SATISFIED')
        ->and($detail['unmet_for_verification_labels'])->toHaveCount(count($detail['unmet_for_verification']))
        ->and($detail['unmet_for_verification_labels'])->toContain('Biaya pendaftaran belum lunas')
        ->and(collect($detail['unmet_for_verification_labels'])->filter(fn ($l) => str_starts_with($l, 'DOCUMENT_NOT_APPROVED')))->toBeEmpty();

    pmbPayRegistration($w, $token, $id);
    pmbOk($w->asStaff('admission_verifier', 'POST', "applications/{$id}/claim"));
    $doc = pmbOk($w->asStaff('admission_verifier', 'GET', "applications/{$id}/documents"))->json('data.documents.0');
    $lock = pmbOk($w->asStaff('admission_verifier', 'GET', "applications/{$id}"))->json('data.lock_version');
    pmbOk($w->asStaff('admission_verifier', 'POST', "applications/{$id}/request-revision", [
        'targets' => ['fields' => ['full_name'], 'documents' => [$doc['type_code']]], 'note_for_applicant' => 'Perbaiki nama dan dokumen.', 'lock_version' => $lock,
    ]));

    $labels = pmbOk($w->asApplicant($token, 'GET', "applications/{$id}"))->json('data.revision_target_labels');
    expect($labels['fields'])->toBe([['key' => 'full_name', 'label' => 'Nama lengkap']])
        ->and($labels['documents'])->toBe([['code' => $doc['type_code'], 'label' => $doc['type']]]);

    // Galat transisi membawa label di samping kode (klien lama tetap menerima `unmet`).
    $w->tenant();
    $payload = (new InvalidTransitionException('Belum lengkap.', ['PAYMENT_NOT_SATISFIED', 'DOCUMENT_NOT_APPROVED:'.$doc['type_code'], 'KODE_BARU']))->render()->getData(true);
    expect($payload['errors']['unmet'])->toHaveCount(3)
        ->and($payload['errors']['unmet_labels'])->toBe(['Biaya pendaftaran belum lunas', 'Dokumen belum disetujui: '.$doc['type'], 'KODE_BARU']);
});

it('B7: penghitung langkah konversi tidak melebihi jumlah langkah baku', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);
    $id = pmbSubmitApplication($w, pmbApplicantToken($w, 'budi@example.test'), $cfg['wavePath'], 85);
    $decision = legacyPublishDecision($w, $id, $w->program->getKey());
    $rr = ReRegistration::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $w->university->getKey(), 'application_id' => $id, 'decision_id' => $decision->getKey(),
        'status' => 'enrolled', 'confirmed_at' => now(), 'deadline_at' => now()->addDays(7),
    ]);
    StudentConversion::query()->withoutGlobalScopes()->forceCreate([
        'university_id' => $w->university->getKey(), 'application_id' => $id, 're_registration_id' => $rr->getKey(), 'status' => 'succeeded',
        'steps_completed' => ['student_created', 'user_linked', 'finance_posted', 'documents_linked', 'scholarship_forwarded'],
    ]);

    $row = pmbOk($w->asStaff('admission_registrar', 'GET', 'conversions'))->json('data.0');
    expect($row['steps_completed'])->toHaveCount(5)
        ->and($row['steps_done'])->toBe(4)
        ->and($row['steps_total'])->toBe(4);
});

it('B4: transaksi sukses dapat dicari lewat nomor pendaftaran untuk diajukan refund', function (): void {
    $w = PmbWorld::create($this);
    $cfg = pmbConfigure($w);
    $token = pmbApplicantToken($w, 'budi@example.test');
    $id = pmbSubmitApplication($w, $token, $cfg['wavePath'], 85);
    pmbPayRegistration($w, $token, $id);
    $w->tenant();
    $number = Application::query()->withoutGlobalScopes()->findOrFail($id)->registration_number;

    $rows = pmbOk($w->asStaff('finance_administrator', 'GET', 'transactions', ['status' => 'success', 'search' => $number]))->json('data');
    expect($rows)->toHaveCount(1)->and($rows[0]['registration_number'])->toBe($number);
    expect(pmbOk($w->asStaff('finance_administrator', 'GET', 'transactions', ['status' => 'success', 'search' => 'Budi']))->json('data'))->toHaveCount(1);

    // Pengaju refund harus orang lain dari verifikator bukti bayar (BR-20).
    $requester = $w->staffWithRole('finance_administrator');
    pmbOk($w->asStaff($requester, 'POST', 'refunds', [
        'transaction_id' => $rows[0]['id'], 'amount' => 10000, 'reason_code' => 'OVERPAYMENT', 'reason_note' => 'Kelebihan bayar.',
        'beneficiary_bank' => 'BCA', 'beneficiary_account' => '1234567890', 'beneficiary_name' => 'Budi Santoso',
    ], ['Idempotency-Key' => (string) Str::uuid()]))->assertStatus(201);
});
