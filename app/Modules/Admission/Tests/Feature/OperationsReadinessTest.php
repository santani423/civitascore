<?php

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Modules\Admission\Enums\OutboxStatus;
use Modules\Admission\Models\ApplicantAccount;
use Modules\Admission\Models\Application;
use Modules\Admission\Models\OutboxEvent;
use Modules\Admission\Outbox\OutboxProcessor;
use Modules\Admission\Tests\Support\PmbWorld;
use Modules\AuditLog\Models\AuditLog;

require_once __DIR__.'/../Support/helpers.php';

beforeEach(function (): void {
    $this->w = PmbWorld::create($this);
});

it('B1: notifikasi in-app tersimpan dengan ID ULID 26 karakter dan tampil di portal', function (): void {
    $ids = pmbConfigure($this->w);
    $token = pmbApplicantToken($this->w, 'notif@example.test');
    pmbOk($this->w->asApplicant($token, 'POST', 'applications', ['wave_path_id' => $ids['wavePath']], ['Idempotency-Key' => (string) Str::uuid()]));

    Artisan::call('pmb:tick');

    // Sebelum perbaikan, Laravel mengisi UUID 36 karakter: MySQL strict menolak
    // INSERT (kolom ULID 26), SQLite menerimanya — keduanya tertangkap di sini.
    $rows = DB::table('notifications')->where('notifiable_type', (new ApplicantAccount)->getMorphClass())->get();
    expect($rows)->not->toBeEmpty();
    $rows->each(fn ($row) => expect(Str::isUlid($row->id))->toBeTrue("ID notifikasi {$row->id} bukan ULID"));

    $created = OutboxEvent::query()->withoutGlobalScopes()->where('payload->event_key', 'pmb.application.created')->firstOrFail();
    expect($created->status)->toBe(OutboxStatus::Dispatched);

    $portal = pmbOk($this->w->asApplicant($token, 'GET', 'notifications'))->json('data');
    expect(collect($portal)->pluck('title')->implode('|'))->toContain('Pendaftaran dibuat');
});

it('gerbang kesiapan: scheduler gagal sebelum pmb:tick, lulus sesudahnya, dan tidak membocorkan secret', function (): void {
    config(['services.xendit.secret_key' => 'xnd_rahasia_jangan_bocor', 'services.xendit.webhook_token' => 'token_rahasia_jangan_bocor']);

    $before = pmbOk($this->w->asStaff('admission_administrator', 'GET', 'system/readiness'))->json('data');
    expect(collect($before['checks'])->firstWhere('key', 'scheduler')['status'])->toBe('fail')
        ->and($before['ready'])->toBeFalse();

    Artisan::call('pmb:tick');

    $after = $this->w->asStaff('admission_administrator', 'GET', 'system/readiness');
    expect(collect($after->json('data.checks'))->firstWhere('key', 'scheduler')['status'])->toBe('ok')
        ->and(collect($after->json('data.checks'))->firstWhere('key', 'payment_gateway')['status'])->toBe('ok')
        ->and($after->getContent())->not->toContain('xnd_rahasia_jangan_bocor')
        ->not->toContain('token_rahasia_jangan_bocor');

    // Peran tanpa izin konfigurasi/audit tidak boleh melihat kondisi sistem.
    $this->w->asStaff('admission_verifier', 'GET', 'system/readiness')->assertForbidden();
});

it('gerbang kesiapan: formulir terkirim tanpa first_submitted_at (data impor) terdeteksi tanpa mengubah data', function (): void {
    $cfg = pmbConfigure($this->w);
    $token = pmbApplicantToken($this->w, 'impor-cek@example.test');
    $appId = pmbSubmitApplication($this->w, $token, $cfg['wavePath'], 75);
    $integrity = fn () => collect(pmbOk($this->w->asStaff('admission_administrator', 'GET', 'system/readiness'))->json('data.checks'))->firstWhere('key', 'submission_integrity');

    expect($integrity()['status'])->toBe('ok');

    Application::query()->withoutGlobalScopes()->whereKey($appId)->update(['first_submitted_at' => null]);
    $check = $integrity();
    expect($check['status'])->toBe('warn')->and($check['message'])->toContain('1 formulir terkirim')
        // Pemeriksaan hanya membaca: data tidak diperbaiki diam-diam.
        ->and(Application::query()->withoutGlobalScopes()->find($appId)->first_submitted_at)->toBeNull();
});

it('pmb:readiness keluar dengan kode gagal bila ada gerbang fail', function (): void {
    config(['mail.default' => 'log']);
    app()->detectEnvironment(fn () => 'production');

    try {
        expect(Artisan::call('pmb:readiness', ['--json' => true]))->toBe(1);
        $output = json_decode(Artisan::output(), true);
        expect(collect($output['checks'])->firstWhere('key', 'mail')['status'])->toBe('fail')
            ->and(collect($output['checks'])->firstWhere('key', 'captcha')['status'])->toBe('fail');
    } finally {
        app()->detectEnvironment(fn () => 'testing');
    }
});

it('outbox gagal permanen terlihat di pemantauan dan dapat dikirim ulang dengan alasan teraudit', function (): void {
    $this->w->tenant();
    $event = OutboxEvent::query()->create([
        'university_id' => $this->w->university->getKey(), 'event_type' => 'pmb.tidak_dikenal', 'aggregate_type' => 'Test',
        'aggregate_id' => (string) Str::ulid(), 'payload' => ['event_key' => 'pmb.test'], 'status' => OutboxStatus::Pending,
        'attempts' => 0, 'available_at' => now()->subMinute(),
    ]);

    // Handler tidak ada → gagal; setelah 6 percobaan berstatus failed (tidak retry tanpa batas).
    foreach (range(1, 6) as $_) {
        $event->forceFill(['available_at' => now()->subMinute()])->save();
        app(OutboxProcessor::class)->processOne($event->getKey());
        $event->refresh();
    }
    expect($event->status)->toBe(OutboxStatus::Failed)->and($event->attempts)->toBe(6)->and($event->last_error)->toContain('Tidak ada handler');

    $list = pmbOk($this->w->asStaff('admission_administrator', 'GET', 'system/outbox', ['status' => 'failed']));
    expect($list->json('meta.counts.failed'))->toBe(1)->and($list->json('data.0.id'))->toBe($event->getKey());

    $this->w->asStaff('admission_administrator', 'POST', "system/outbox/{$event->getKey()}/retry", [])->assertUnprocessable();
    pmbOk($this->w->asStaff('admission_administrator', 'POST', "system/outbox/{$event->getKey()}/retry", ['reason' => 'Handler sudah diperbaiki']));
    expect($event->refresh()->status)->toBe(OutboxStatus::Pending)->and($event->attempts)->toBe(0);
    expect(AuditLog::query()->where('auditable_id', $event->getKey())->where('reason', 'Handler sudah diperbaiki')->exists())->toBeTrue();

    $this->w->asStaff('admission_administrator', 'POST', "system/outbox/{$event->getKey()}/retry", ['reason' => 'Ulang lagi'])->assertStatus(409);
});
