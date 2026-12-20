<?php

require_once __DIR__.'/../Support/helpers.php';

use App\Support\Tenancy\TenantContext;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Modules\Admission\Enums\TransactionStatus;
use Modules\Admission\Models\ApplicantAccount;
use Modules\Admission\Models\Application;
use Modules\Admission\Models\PaymentTransaction;
use Modules\Admission\Models\PmbInvoice;
use Modules\Admission\Models\Sequence;
use Modules\Admission\Services\Application\ApplicationService;
use Modules\Admission\Services\Payment\PaymentService;
use Modules\Admission\Support\Actor;
use Modules\Admission\Support\SequenceGenerator;
use Modules\Admission\Tests\Support\PmbWorld;

/*
 * Konkurensi nyata di MySQL (audit P1 #5): beberapa PROSES dengan koneksi
 * sendiri berlomba pada baris yang sama, sehingga lockForUpdate benar-benar
 * diuji (SQLite tidak punya row lock). Dilewati di luar MySQL.
 *
 * Data harus di-commit agar terlihat proses anak; setelah test, database
 * ditandai kotor sehingga test berikutnya menjalankan migrate:fresh lagi.
 */

beforeEach(function (): void {
    if (DB::getDriverName() !== 'mysql' || ! function_exists('pcntl_fork')) {
        $this->markTestSkipped('Hanya untuk MySQL dengan ekstensi pcntl.');
    }

    Storage::fake(config('pmb.storage_disk', 'local'));
    $this->w = PmbWorld::create($this);
});

afterEach(function (): void {
    RefreshDatabaseState::$migrated = false;
});

/**
 * Menjalankan $work di $n proses anak yang mulai serentak; mengembalikan hasil per proses.
 *
 * @return array<int, array{ok: bool, value?: mixed, error?: string}>
 */
function pmbRace(int $n, callable $work): array
{
    while (DB::transactionLevel() > 0) {
        DB::commit();
    }

    // Tutup koneksi induk SEBELUM fork: socket MySQL tidak boleh dipakai bersama.
    DB::disconnect();
    $dir = sys_get_temp_dir().'/pmb-race-'.Str::random(10);
    mkdir($dir);
    $startAt = microtime(true) + 0.4;
    $pids = [];

    for ($i = 0; $i < $n; $i++) {
        $pid = pcntl_fork();

        if ($pid === 0) {
            while (microtime(true) < $startAt) {
                usleep(1000);
            }

            try {
                $result = ['ok' => true, 'value' => $work($i)];
            } catch (Throwable $e) {
                $result = ['ok' => false, 'error' => class_basename($e).': '.$e->getMessage()];
            }

            file_put_contents("{$dir}/{$i}.json", json_encode($result));
            // Keluar tanpa shutdown PHPUnit/Laravel milik proses induk.
            posix_kill(posix_getpid(), SIGKILL);
        }

        $pids[] = $pid;
    }

    foreach ($pids as $pid) {
        pcntl_waitpid($pid, $status);
    }

    $results = [];

    for ($i = 0; $i < $n; $i++) {
        $results[$i] = json_decode((string) @file_get_contents("{$dir}/{$i}.json"), true) ?? ['ok' => false, 'error' => 'proses anak tidak melapor'];
        @unlink("{$dir}/{$i}.json");
    }

    @rmdir($dir);

    if (getenv('PMB_RACE_DEBUG')) {
        fwrite(STDERR, json_encode($results, JSON_PRETTY_PRINT)."\n");
    }

    return $results;
}

it('nomor urut (registrasi/NIM) unik dan tanpa celah walau 8 proses berebut', function (): void {
    $university = $this->w->university->getKey();

    $results = pmbRace(8, function () use ($university): array {
        app(TenantContext::class)->setUniversityId($university);
        $values = [];

        for ($k = 0; $k < 25; $k++) {
            $values[] = DB::transaction(fn () => app(SequenceGenerator::class)->next('concurrency', 'PMB27-REG'));
        }

        return $values;
    });

    $values = collect($results)->each(fn ($r) => expect($r['ok'])->toBeTrue($r['error'] ?? ''))->pluck('value')->flatten()->sort()->values()->all();
    expect($values)->toBe(range(1, 200));
});

it('pembayaran serentak untuk tagihan yang sama menyisakan tepat satu transaksi aktif', function (): void {
    $cfg = pmbConfigure($this->w);
    $token = pmbApplicantToken($this->w, 'race-bayar@example.test');
    $appId = pmbSubmitApplication($this->w, $token, $cfg['wavePath'], 80);
    $invoiceId = pmbOk($this->w->asApplicant($token, 'GET', "applications/{$appId}/invoices"))->json('data.0.id');
    $university = $this->w->university->getKey();

    $results = pmbRace(6, function (int $i) use ($university, $invoiceId): string {
        app(TenantContext::class)->setUniversityId($university);
        $invoice = PmbInvoice::query()->findOrFail($invoiceId);
        $account = $invoice->application->account;

        return app(PaymentService::class)->createTransaction($invoice, 'manual_transfer', null, 'race-'.$i, Actor::applicant($account))->status->value;
    });

    // Tiap proses berhasil (lock antre, bukan deadlock/error); hanya satu yang tetap aktif.
    collect($results)->each(fn ($r) => expect($r['ok'])->toBeTrue($r['error'] ?? ''));
    $active = PaymentTransaction::query()->withoutGlobalScopes()->where('invoice_id', $invoiceId)
        ->whereIn('status', [TransactionStatus::Pending->value, TransactionStatus::Created->value])->count();
    expect($active)->toBe(1)
        ->and(PaymentTransaction::query()->withoutGlobalScopes()->where('invoice_id', $invoiceId)->count())->toBe(6);
});

it('pengiriman formulir yang sama secara serentak hanya diterima sekali dengan satu nomor registrasi', function (): void {
    $cfg = pmbConfigure($this->w);
    $token = pmbApplicantToken($this->w, 'race-kirim@example.test');
    $appId = pmbSubmitApplication($this->w, $token, $cfg['wavePath'], 80, submit: false);
    $university = $this->w->university->getKey();

    $results = pmbRace(4, function () use ($university, $appId): string {
        app(TenantContext::class)->setUniversityId($university);
        $application = Application::query()->findOrFail($appId);
        $account = ApplicantAccount::query()->findOrFail($application->applicant_account_id);

        return (string) app(ApplicationService::class)->submit($application, [], (int) $application->lock_version, '127.0.0.1', 'race', Actor::applicant($account))->registration_number;
    });

    $succeeded = collect($results)->where('ok', true);
    expect($succeeded)->toHaveCount(1, json_encode($results));

    app(TenantContext::class)->setUniversityId($university);
    $application = Application::query()->findOrFail($appId);
    // Proses yang kalah rollback → nomor yang sempat diambil ikut kembali (tanpa celah).
    expect($application->registration_number)->toBe($succeeded->first()['value'])
        ->and($application->registration_number)->toEndWith('-000001')
        ->and($application->form_status->value)->toBe('submitted')
        ->and((int) Sequence::query()->withoutGlobalScopes()->where('scope', 'registration_number')->value('last_value'))->toBe(1);
});
