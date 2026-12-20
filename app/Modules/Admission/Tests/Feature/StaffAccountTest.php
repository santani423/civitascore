<?php

require_once __DIR__.'/../Support/helpers.php';

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Modules\Admission\Support\ScopeResolver;
use Modules\Admission\Tests\Support\PmbWorld;
use Modules\AuditLog\Models\AuditLog;
use Modules\Tenancy\Models\UserUniversity;
use Modules\UserManagement\Models\Role;
use Modules\UserManagement\Models\UserRole;

/*
 * Audit 4.6 — akun petugas PMB: buat, role & scope prodi, ubah, tangguhkan /
 * aktifkan, cabut akses, reset akses, audit, tanpa eskalasi hak.
 */

beforeEach(function (): void {
    Notification::fake();
});

function pmbRoleId(string $slug): string
{
    return Role::query()->whereNull('university_id')->where('slug', $slug)->firstOrFail()->getKey();
}

function pmbCreateStaff(PmbWorld $w, User|string $actor, array $payload): TestResponse
{
    return $w->asStaff($actor, 'POST', 'staff-accounts', $payload, ['Idempotency-Key' => (string) Str::uuid()]);
}

it('membuat akun petugas ber-scope prodi dengan undangan atur kata sandi dan jejak audit', function (): void {
    $w = PmbWorld::create($this);

    $created = pmbOk(pmbCreateStaff($w, 'admission_administrator', [
        'name' => 'Rina Verifikator', 'email' => 'Rina@Kampus.test',
        'roles' => [['role_id' => pmbRoleId('admission_verifier'), 'scope_type' => 'study_program', 'scope_id' => $w->program->getKey()]],
    ]))->assertStatus(201)->json('data');

    expect($created['email'])->toBe('rina@kampus.test')
        ->and($created['existing_user'])->toBeFalse()
        ->and($created['invite'])->toBe('sent')
        ->and($created['must_change_password'])->toBeTrue()
        ->and($created['roles'][0]['scope_label'])->toBe($w->program->name);

    $user = User::query()->findOrFail($created['id']);
    Notification::assertSentTo($user, ResetPassword::class);
    expect(UserUniversity::query()->where('user_id', $user->getKey())->where('university_id', $w->university->getKey())->value('status')->value)->toBe('active');

    // Scope benar-benar membatasi data: hanya prodi TI.
    $w->tenant();
    expect(app(ScopeResolver::class)->programIdsFor($user, 'pmb_applications.read'))->toBe([$w->program->getKey()]);

    $audit = AuditLog::query()->where('auditable_id', $user->getKey())->where('action', 'created')->get()->first(fn ($a) => ($a->new_values['pmb_staff'] ?? false) === true);
    expect($audit)->not->toBeNull()->and($audit->user_id)->toBe($w->staff['admission_administrator']->getKey())
        ->and($audit->new_values['roles'][0])->toStartWith('admission_verifier@study_program:');

    // Kata sandi tidak pernah dikembalikan.
    expect($created)->not->toHaveKey('password');
});

it('menolak eskalasi: role yang izinnya tidak dimiliki pelaku dan role di luar PMB', function (): void {
    $w = PmbWorld::create($this);

    // Admin PMB tidak memegang pmb_results.approve → tidak boleh membuat Pejabat Pengesah (pemisahan tugas).
    pmbCreateStaff($w, 'admission_administrator', ['name' => 'X', 'email' => 'x@kampus.test', 'roles' => [['role_id' => pmbRoleId('admission_approver')]]])
        ->assertStatus(403)->assertJsonPath('message', fn ($m) => str_contains($m, 'pmb_results.approve'));

    // Role non-PMB (keuangan) tidak dapat dikelola dari PMB.
    pmbCreateStaff($w, 'admission_administrator', ['name' => 'X', 'email' => 'x@kampus.test', 'roles' => [['role_id' => pmbRoleId('finance_administrator')]]])
        ->assertStatus(422)->assertJsonValidationErrors(['roles.0.role_id'], 'errors');

    // Petugas tanpa pmb_staff.update tidak dapat membuat akun.
    pmbCreateStaff($w, 'admission_verifier', ['name' => 'X', 'email' => 'x@kampus.test', 'roles' => [['role_id' => pmbRoleId('admission_verifier')]]])
        ->assertStatus(403);

    // Opsi role menandai yang tidak dapat diberikan beserta izin yang kurang.
    $options = collect(pmbOk($w->asStaff('admission_administrator', 'GET', 'staff-accounts/options'))->json('data.roles'))->keyBy('slug');
    expect($options['admission_verifier']['grantable'])->toBeTrue()
        ->and($options['admission_approver']['grantable'])->toBeFalse()
        ->and($options['admission_approver']['missing_permissions'])->toContain('pmb_results.approve')
        ->and($options->has('finance_administrator'))->toBeFalse();

    expect(User::query()->where('email', 'x@kampus.test')->exists())->toBeFalse();
});

it('membatasi admin ber-scope prodi agar tidak memberi scope lebih luas', function (): void {
    $w = PmbWorld::create($this);
    $scopedAdmin = $w->staffWithRole('admission_administrator', ['type' => 'study_program', 'id' => $w->program->getKey()]);

    pmbCreateStaff($w, $scopedAdmin, ['name' => 'Global', 'email' => 'g@kampus.test', 'roles' => [['role_id' => pmbRoleId('admission_verifier')]]])
        ->assertStatus(403);
    pmbCreateStaff($w, $scopedAdmin, ['name' => 'Lain', 'email' => 'l@kampus.test', 'roles' => [['role_id' => pmbRoleId('admission_verifier'), 'scope_type' => 'study_program', 'scope_id' => $w->otherProgram->getKey()]]])
        ->assertStatus(403);
    // Fakultas berisi prodi lain (SI) → lebih luas dari scope TI.
    pmbCreateStaff($w, $scopedAdmin, ['name' => 'Fak', 'email' => 'f@kampus.test', 'roles' => [['role_id' => pmbRoleId('admission_verifier'), 'scope_type' => 'faculty', 'scope_id' => $w->faculty->getKey()]]])
        ->assertStatus(403);
    pmbOk(pmbCreateStaff($w, $scopedAdmin, ['name' => 'Sama', 'email' => 's@kampus.test', 'roles' => [['role_id' => pmbRoleId('admission_verifier'), 'scope_type' => 'study_program', 'scope_id' => $w->program->getKey()]]]))
        ->assertStatus(201);

    // Admin global boleh memberi scope fakultas.
    pmbOk(pmbCreateStaff($w, 'admission_administrator', ['name' => 'Fak', 'email' => 'f@kampus.test', 'roles' => [['role_id' => pmbRoleId('admission_verifier'), 'scope_type' => 'faculty', 'scope_id' => $w->faculty->getKey()]]]))
        ->assertStatus(201);
});

it('menangguhkan, mengaktifkan, mereset, dan mencabut akses dengan perlindungan akun', function (): void {
    $w = PmbWorld::create($this);
    $admin = $w->staff['admission_administrator'];
    $verifier = $w->staff['admission_verifier'];
    $verifier->createToken('perangkat-1');

    // Tidak boleh mengubah akun sendiri; tidak boleh menyentuh akun dengan hak di luar hak pelaku.
    $w->asStaff($admin, 'POST', "staff-accounts/{$admin->getKey()}/suspend", ['reason' => 'uji coba'])->assertStatus(403);
    $w->asStaff($admin, 'POST', "staff-accounts/{$w->staff['admission_approver']->getKey()}/suspend", ['reason' => 'uji coba'])->assertStatus(403);
    $w->asStaff($admin, 'POST', "staff-accounts/{$w->staff['finance_administrator']->getKey()}/suspend", ['reason' => 'uji coba'])
        ->assertStatus(403)->assertJsonPath('message', fn ($m) => str_contains($m, 'di luar hak Anda'));

    // Alasan wajib.
    $w->asStaff($admin, 'POST', "staff-accounts/{$verifier->getKey()}/suspend", [])->assertStatus(422);

    pmbOk($w->asStaff($admin, 'POST', "staff-accounts/{$verifier->getKey()}/suspend", ['reason' => 'Cuti panjang']));
    expect($verifier->tokens()->count())->toBe(0);
    $w->asStaff($verifier, 'GET', 'applications')->assertStatus(403);
    $w->asStaff($admin, 'POST', "staff-accounts/{$verifier->getKey()}/suspend", ['reason' => 'Cuti panjang'])->assertStatus(409);

    $suspended = collect(pmbOk($w->asStaff($admin, 'GET', 'staff-accounts?status=suspended'))->json('data'))->pluck('id');
    expect($suspended)->toContain($verifier->getKey());

    pmbOk($w->asStaff($admin, 'POST', "staff-accounts/{$verifier->getKey()}/activate", ['reason' => 'Kembali bertugas']));
    pmbOk($w->asStaff($verifier, 'GET', 'applications'));

    $reset = pmbOk($w->asStaff($admin, 'POST', "staff-accounts/{$verifier->getKey()}/reset-access", ['reason' => 'Perangkat hilang']))->json('data');
    expect($reset['link'])->toBe('sent');
    Notification::assertSentTo($verifier, ResetPassword::class);
    expect($verifier->refresh()->must_change_password)->toBeTrue();

    pmbOk($w->asStaff($admin, 'POST', "staff-accounts/{$verifier->getKey()}/revoke-access", ['reason' => 'Tidak lagi di panitia']));
    expect(UserRole::query()->where('user_id', $verifier->getKey())->exists())->toBeFalse()
        ->and(UserUniversity::query()->where('user_id', $verifier->getKey())->value('status')->value)->toBe('inactive');
    $w->asStaff($verifier, 'GET', 'applications')->assertStatus(403);
    expect(collect(pmbOk($w->asStaff($admin, 'GET', 'staff-accounts'))->json('data'))->pluck('id'))->not->toContain($verifier->getKey());

    // Setiap tindakan tercatat dengan alasan.
    $reasons = AuditLog::query()->where('auditable_id', $verifier->getKey())->pluck('reason')->filter()->values()->all();
    expect($reasons)->toContain('Cuti panjang', 'Kembali bertugas', 'Perangkat hilang', 'Tidak lagi di panitia');
});

it('mengubah role & scope serta melindungi role yang tidak dapat diberikan pelaku', function (): void {
    $w = PmbWorld::create($this);
    $admin = $w->staff['admission_administrator'];
    $registrarAndVerifier = $w->staffWithRole('admission_verifier');
    UserRole::query()->create(['user_id' => $registrarAndVerifier->getKey(), 'role_id' => pmbRoleId('admission_approver'), 'university_id' => $w->university->getKey(), 'assigned_at' => now()]);

    // Mencabut role Pejabat Pengesah (tidak dapat diberikan admin) ditolak; role lain tetap utuh.
    $w->asStaff($admin, 'PATCH', "staff-accounts/{$registrarAndVerifier->getKey()}", [
        'roles' => [['role_id' => pmbRoleId('admission_verifier')]], 'reason' => 'Rotasi tugas',
    ])->assertStatus(403);
    expect(UserRole::query()->where('user_id', $registrarAndVerifier->getKey())->count())->toBe(2);

    $verifier = $w->staff['admission_verifier'];
    $updated = pmbOk($w->asStaff($admin, 'PATCH', "staff-accounts/{$verifier->getKey()}", [
        'roles' => [['role_id' => pmbRoleId('admission_verifier'), 'scope_type' => 'study_program', 'scope_id' => $w->otherProgram->getKey()]],
        'reason' => 'Pindah ke prodi SI',
    ]))->json('data');
    expect($updated['roles'])->toHaveCount(1)->and($updated['roles'][0]['scope_id'])->toBe($w->otherProgram->getKey());

    $w->tenant();
    expect(app(ScopeResolver::class)->programIdsFor($verifier->refresh(), 'pmb_applications.read'))->toBe([$w->otherProgram->getKey()]);

    $audit = AuditLog::query()->where('auditable_id', $verifier->getKey())->where('reason', 'Pindah ke prodi SI')->firstOrFail();
    expect($audit->old_values['roles'])->toBe(['admission_verifier'])
        ->and($audit->new_values['roles'][0])->toBe('admission_verifier@study_program:'.$w->otherProgram->getKey());
});

it('menambahkan akun yang sudah ada tanpa mengubah kata sandi dan mengisolasi akun tenant lain', function (): void {
    $w = PmbWorld::create($this);
    $finance = $w->staff['finance_administrator'];
    $passwordHash = $finance->password;

    $added = pmbOk(pmbCreateStaff($w, 'admission_administrator', [
        'name' => 'Nama Lain', 'email' => $finance->email, 'roles' => [['role_id' => pmbRoleId('admission_verifier')]],
    ]))->json('data');
    expect($added['existing_user'])->toBeTrue()->and($added['invite'])->toBe('not_sent_existing_user')
        ->and($added['name'])->toBe($finance->name)->and($added['other_roles'])->toBe(1)
        ->and($added['can_manage_account'])->toBeFalse();
    expect($finance->refresh()->password)->toBe($passwordHash);
    Notification::assertNotSentTo($finance, ResetPassword::class);

    // Akun keuangan: role PMB-nya boleh dicabut, tetapi keanggotaannya tetap (punya role lain).
    pmbOk($w->asStaff('admission_administrator', 'POST', "staff-accounts/{$finance->getKey()}/revoke-access", ['reason' => 'Salah tambah']));
    expect(UserUniversity::query()->where('user_id', $finance->getKey())->value('status')->value)->toBe('active');

    // Mendaftarkan ulang akun yang sudah petugas PMB → 409.
    pmbCreateStaff($w, 'admission_administrator', ['name' => 'V', 'email' => $w->staff['admission_verifier']->email, 'roles' => [['role_id' => pmbRoleId('admission_verifier')]]])
        ->assertStatus(409);

    // Akun dari universitas lain tidak terlihat/terubah lewat ID.
    $other = PmbWorld::create($this, 'UPMB2');
    $foreign = $other->staff['admission_verifier'];
    $w->asStaff('admission_administrator', 'GET', "staff-accounts/{$foreign->getKey()}")->assertStatus(404);
    $w->asStaff('admission_administrator', 'POST', "staff-accounts/{$foreign->getKey()}/suspend", ['reason' => 'uji coba'])->assertStatus(404);
});
