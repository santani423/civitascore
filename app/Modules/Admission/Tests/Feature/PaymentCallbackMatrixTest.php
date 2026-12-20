<?php

require_once __DIR__.'/../Support/helpers.php';

use Illuminate\Http\Client\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Modules\Admission\Enums\ReconciliationResult;
use Modules\Admission\Models\Application;
use Modules\Admission\Models\OutboxEvent;
use Modules\Admission\Models\PaymentCallback;
use Modules\Admission\Models\PaymentTransaction;
use Modules\Admission\Models\PmbInvoice;
use Modules\Admission\Models\ReconciliationItem;
use Modules\Admission\Models\Refund;
use Modules\Admission\Payments\PaymentGatewayManager;
use Modules\Admission\Services\Payment\PaymentService;
use Modules\Admission\Tests\Support\PmbWorld;

/*
 * Matriks callback gateway (audit P1, 18 Des 2026): pembayaran yang masuk pada
 * transaksi yang sudah dibatalkan/kedaluwarsa tidak boleh hilang
 * (`duplicate_noop`) dan tidak boleh otomatis melunasi tagihan.
 */

beforeEach(function (): void {
    Storage::fake(config('pmb.storage_disk', 'local'));
    config(['services.xendit.secret_key' => 'xnd_development_TEST', 'services.xendit.webhook_token' => 'cb-token-TEST']);
    $this->app->forgetInstance(PaymentGatewayManager::class);

    $this->w = PmbWorld::create($this);
    $this->cfg = pmbConfigure($this->w);
    pmbOk($this->w->asStaff('admission_administrator', 'PUT', 'settings', ['values' => ['pmb.payment.channels' => [
        ['code' => 'va_bca', 'label' => 'Virtual Account BCA', 'provider' => 'xendit', 'admin_fee' => '0.00', 'fee_borne_by' => 'campus', 'sort' => 1, 'is_active' => true],
        ['code' => 'manual_transfer', 'label' => 'Transfer Bank', 'provider' => 'manual', 'admin_fee' => '0.00', 'fee_borne_by' => 'campus', 'sort' => 90, 'is_active' => true],
    ]]]));

    // Gateway tiruan: status invoice per id, dan `expire!` bisa dibuat gagal.
    $this->gateway = (object) ['invoices' => [], 'expireFails' => false, 'paidAmount' => 150000, 'seq' => 0];
    $gateway = $this->gateway;
    Http::fake(function (Request $request) use ($gateway) {
        if ($request->method() === 'POST' && str_ends_with($request->url(), '/v2/invoices')) {
            $id = 'inv-'.(++$gateway->seq);
            $gateway->invoices[$id] = 'PENDING';

            return Http::response(['id' => $id, 'external_id' => $request['external_id'], 'status' => 'PENDING', 'amount' => $request['amount'], 'currency' => 'IDR',
                'invoice_url' => "https://checkout-staging.xendit.co/web/{$id}", 'expiry_date' => now()->addDay()->toIso8601ZuluString(),
                'available_banks' => [['bank_code' => 'BCA', 'collection_type' => 'POOL', 'bank_account_number' => '1234567890'.$gateway->seq]]]);
        }

        if (preg_match('#/invoices/([^/]+)/expire!$#', $request->url(), $m)) {
            if ($gateway->expireFails) {
                return Http::response(['error_code' => 'SERVER_ERROR'], 500);
            }
            $gateway->invoices[$m[1]] = 'EXPIRED';

            return Http::response(['id' => $m[1], 'status' => 'EXPIRED']);
        }

        if (preg_match('#/v2/invoices/([^/?]+)$#', $request->url(), $m)) {
            $status = $gateway->invoices[$m[1]] ?? 'PENDING';

            return Http::response(['id' => $m[1], 'status' => $status, 'amount' => 150000, 'paid_amount' => $gateway->paidAmount, 'currency' => 'IDR', 'paid_at' => now()->toIso8601ZuluString()]);
        }

        return Http::response([], 404);
    });

    $this->token = pmbApplicantToken($this->w, 'bayar@example.test', 'Bayu Pratama');
    $this->appId = pmbSubmitApplication($this->w, $this->token, $this->cfg['wavePath'], 80);
    $this->invoice = pmbOk($this->w->asApplicant($this->token, 'GET', "applications/{$this->appId}/invoices"))->json('data.0');
});

/** @return array<string, mixed> transaksi baru */
function payVia(object $test, string $channel): array
{
    return pmbOk($test->w->asApplicant($test->token, 'POST', "invoices/{$test->invoice['id']}/transactions", ['channel' => $channel], ['Idempotency-Key' => (string) Str::uuid()]))->json('data.transaction');
}

function xenditCallback(object $test, string $invoiceId, string $status, int $amount = 150000, ?string $paidAt = null): TestResponse
{
    $test->flushHeaders();

    return $test->postJson('/api/v1/pmb/webhooks/payments/xendit', [
        'id' => $invoiceId, 'status' => $status, 'amount' => $amount, 'paid_amount' => $amount, 'currency' => 'IDR', 'paid_at' => $paidAt ?? now()->toIso8601ZuluString(),
    ], ['x-callback-token' => 'cb-token-TEST']);
}

function lateItems(): Collection
{
    return ReconciliationItem::query()->withoutGlobalScopes()->where('result', ReconciliationResult::LatePayment->value)->get();
}

it('pending → PAID diterapkan sekali; pending → EXPIRED mengembalikan tagihan', function (): void {
    $tx = payVia($this, 'va_bca');
    $this->gateway->invoices['inv-1'] = 'EXPIRED';
    xenditCallback($this, 'inv-1', 'EXPIRED')->assertOk();

    expect(PaymentTransaction::query()->withoutGlobalScopes()->find($tx['id'])->status->value)->toBe('expired')
        ->and(PmbInvoice::query()->withoutGlobalScopes()->find($this->invoice['id'])->status->value)->not->toBe('paid');

    $tx2 = payVia($this, 'va_bca');
    $this->gateway->invoices['inv-2'] = 'PAID';
    xenditCallback($this, 'inv-2', 'PAID', paidAt: '2027-01-02T03:04:05Z')->assertOk();
    xenditCallback($this, 'inv-2', 'PAID', paidAt: '2027-01-02T03:04:05Z')->assertOk()->assertJsonPath('message', 'already processed');

    expect(PaymentTransaction::query()->withoutGlobalScopes()->find($tx2['id'])->status->value)->toBe('success')
        ->and(PmbInvoice::query()->withoutGlobalScopes()->find($this->invoice['id'])->status->value)->toBe('paid')
        ->and(lateItems())->toHaveCount(0);
});

it('callback bertanda tangan salah ditolak dan tidak mengubah apa pun', function (): void {
    $tx = payVia($this, 'va_bca');
    $this->gateway->invoices['inv-1'] = 'PAID';
    $this->flushHeaders();
    $this->postJson('/api/v1/pmb/webhooks/payments/xendit', ['id' => 'inv-1', 'status' => 'PAID', 'amount' => 150000], ['x-callback-token' => 'palsu'])->assertStatus(401);

    expect(PaymentTransaction::query()->withoutGlobalScopes()->find($tx['id'])->status->value)->toBe('pending')
        ->and(PaymentCallback::query()->withoutGlobalScopes()->where('processing_result', 'invalid_signature')->count())->toBe(1);
});

it('P1: pembatalan gagal di gateway lalu PAID → antrean rekonsiliasi, bukan duplicate_noop; keuangan menerapkan ke tagihan', function (): void {
    $this->gateway->expireFails = true;
    $xendit = payVia($this, 'va_bca');
    payVia($this, 'manual_transfer'); // pendaftar pindah kanal → transaksi VA dibatalkan, expire! gagal

    $cancelled = PaymentTransaction::query()->withoutGlobalScopes()->find($xendit['id']);
    expect($cancelled->status->value)->toBe('cancelled')
        ->and($cancelled->failure_reason)->toContain('belum terkonfirmasi')
        ->and($cancelled->next_recheck_at)->not->toBeNull();

    // Pendaftar tetap membayar VA lama.
    $this->gateway->invoices['inv-1'] = 'PAID';
    xenditCallback($this, 'inv-1', 'PAID', paidAt: '2027-01-02T03:04:05Z')->assertOk();
    xenditCallback($this, 'inv-1', 'SETTLED', paidAt: '2027-01-02T03:04:06Z')->assertOk(); // event lain, transaksi sama

    expect(PaymentCallback::query()->withoutGlobalScopes()->where('signature_valid', true)->pluck('processing_result')->all())->toBe(['late_payment_review', 'late_payment_review'])
        ->and(lateItems())->toHaveCount(1)
        ->and(PaymentTransaction::query()->withoutGlobalScopes()->find($xendit['id'])->status->value)->toBe('cancelled')
        ->and(PmbInvoice::query()->withoutGlobalScopes()->find($this->invoice['id'])->status->value)->not->toBe('paid');
    expect(OutboxEvent::query()->withoutGlobalScopes()->where('payload->event_key', 'pmb.ops.alert')->where('payload->permission', 'pmb_payments.finalize')->exists())->toBeTrue();

    $queue = pmbOk($this->w->asStaff('finance_administrator', 'GET', 'late-payments'))->json('data');
    expect($queue)->toHaveCount(1)->and($queue[0]['invoice']['already_paid'])->toBeFalse()->and($queue[0]['applicant']['name'])->toBe('Bayu Pratama');

    // Peran tanpa izin rekonsiliasi tidak dapat melihat/menyelesaikan.
    $this->w->asStaff('admission_verifier', 'GET', 'late-payments')->assertForbidden();

    $item = $queue[0]['id'];
    pmbOk($this->w->asStaff('finance_administrator', 'POST', "reconciliation-items/{$item}/late-payment", ['action' => 'apply', 'note' => 'Dana masuk VA BCA, tagihan belum lunas.'], ['Idempotency-Key' => (string) Str::uuid()]));

    $tx = PaymentTransaction::query()->withoutGlobalScopes()->find($xendit['id']);
    expect($tx->status->value)->toBe('success')->and($tx->receipt_number)->not->toBeNull()
        ->and(PmbInvoice::query()->withoutGlobalScopes()->find($this->invoice['id'])->status->value)->toBe('paid')
        ->and(Application::query()->withoutGlobalScopes()->find($this->appId)->registration_payment_status->value)->toBe('paid')
        ->and(lateItems()->first()->resolution->value)->toBe('applied_to_invoice');

    // Tidak bisa diselesaikan dua kali.
    $this->w->asStaff('finance_administrator', 'POST', "reconciliation-items/{$item}/late-payment", ['action' => 'apply', 'note' => 'Ulang'], ['Idempotency-Key' => (string) Str::uuid()])->assertStatus(409);
});

it('P1: PAID pada transaksi kedaluwarsa ketika tagihan sudah lunas lewat transfer → wajib refund berpersetujuan', function (): void {
    $xendit = payVia($this, 'va_bca');
    PaymentTransaction::query()->withoutGlobalScopes()->whereKey($xendit['id'])->update(['expires_at' => now()->subMinute()]);
    app(PaymentService::class)->expireOverdueTransactions();
    expect(PaymentTransaction::query()->withoutGlobalScopes()->find($xendit['id'])->status->value)->toBe('expired');

    pmbPayRegistration($this->w, $this->token, $this->appId);
    expect(PmbInvoice::query()->withoutGlobalScopes()->find($this->invoice['id'])->status->value)->toBe('paid');

    $this->gateway->invoices['inv-1'] = 'PAID';
    xenditCallback($this, 'inv-1', 'PAID')->assertOk();
    $item = lateItems()->first();
    expect($item)->not->toBeNull();

    $this->w->asStaff('finance_administrator', 'POST', "reconciliation-items/{$item->getKey()}/late-payment", ['action' => 'apply', 'note' => 'Coba terapkan'], ['Idempotency-Key' => (string) Str::uuid()])
        ->assertStatus(409)->assertJsonPath('errors.code', 'INVOICE_ALREADY_PAID');
    $this->w->asStaff('finance_administrator', 'POST', "reconciliation-items/{$item->getKey()}/late-payment", ['action' => 'refund', 'note' => 'Pembayaran ganda'], ['Idempotency-Key' => (string) Str::uuid()])
        ->assertUnprocessable();

    pmbOk($this->w->asStaff('finance_administrator', 'POST', "reconciliation-items/{$item->getKey()}/late-payment", [
        'action' => 'refund', 'note' => 'Pembayaran ganda: tagihan sudah lunas lewat transfer.',
        'beneficiary_bank' => 'BCA', 'beneficiary_account' => '1234567890', 'beneficiary_name' => 'Bayu Pratama',
    ], ['Idempotency-Key' => (string) Str::uuid()]));

    $refund = Refund::query()->withoutGlobalScopes()->where('transaction_id', $xendit['id'])->first();
    expect($refund)->not->toBeNull()->and($refund->status->value)->toBe('pending_approval')->and($refund->reason_code)->toBe('LATE_PAYMENT')
        ->and($item->refresh()->resolution->value)->toBe('refund_created');
});

it('P1: nominal callback berbeda pada transaksi tertutup → item selisih nominal, bukan pembayaran terlambat', function (): void {
    $this->gateway->expireFails = true;
    $xendit = payVia($this, 'va_bca');
    payVia($this, 'manual_transfer');

    $this->gateway->invoices['inv-1'] = 'PAID';
    $this->gateway->paidAmount = 100000;
    xenditCallback($this, 'inv-1', 'PAID', 100000)->assertOk();

    expect(PaymentCallback::query()->withoutGlobalScopes()->where('signature_valid', true)->value('processing_result'))->toBe('mismatch')
        ->and(lateItems())->toHaveCount(0)
        ->and(ReconciliationItem::query()->withoutGlobalScopes()->where('transaction_id', $xendit['id'])->value('result')->value)->toBe('amount_mismatch');
});

it('P1: tanpa callback pun, polling pembatalan tak terkonfirmasi menemukan pembayaran terlambat', function (): void {
    $this->gateway->expireFails = true;
    $xendit = payVia($this, 'va_bca');
    $second = payVia($this, 'va_bca'); // VA baru → VA lama dibatalkan, expire! gagal

    PaymentTransaction::query()->withoutGlobalScopes()->whereKey([$xendit['id'], $second['id']])->update(['next_recheck_at' => now()->subMinute()]);

    // VA kedua masih pending (bukan target polling ini); VA pertama dibayar.
    $this->gateway->invoices['inv-1'] = 'PAID';
    app(PaymentService::class)->pollUnconfirmedCancellations();

    expect(lateItems())->toHaveCount(1)
        ->and(lateItems()->first()->transaction_id)->toBe($xendit['id'])
        ->and(PaymentTransaction::query()->withoutGlobalScopes()->find($xendit['id'])->next_recheck_at)->toBeNull();

    // Pembatalan yang akhirnya berhasil di gateway menghentikan polling.
    $third = payVia($this, 'manual_transfer');
    PaymentTransaction::query()->withoutGlobalScopes()->whereKey($second['id'])->update(['next_recheck_at' => now()->subMinute()]);
    $this->gateway->expireFails = false;
    app(PaymentService::class)->pollUnconfirmedCancellations();
    expect(PaymentTransaction::query()->withoutGlobalScopes()->find($second['id'])->next_recheck_at)->toBeNull()
        ->and($this->gateway->invoices['inv-2'])->toBe('EXPIRED')
        ->and(lateItems())->toHaveCount(1)
        ->and($third['status'])->toBe('pending');
});
