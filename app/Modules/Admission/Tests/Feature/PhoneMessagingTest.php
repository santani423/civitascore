<?php

require_once __DIR__.'/../Support/helpers.php';

use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Modules\Admission\Channels\PhoneMessageRouter;
use Modules\Admission\Channels\WhatsAppCloudGateway;
use Modules\Admission\Contracts\SmsGateway;
use Modules\Admission\Support\SystemReadiness;

/*
 * Audit temuan 14: adapter WhatsApp Cloud API & SMS HTTP diuji dengan
 * Http::fake. Pengiriman nyata BELUM diuji (butuh akun Meta Business &
 * penyedia SMS) — lihat docs/PMB-PRODUCTION-READINESS.md.
 */

function waConfig(array $overrides = []): void
{
    config(['pmb.whatsapp' => [...[
        'driver' => 'meta_cloud', 'base_url' => 'https://graph.example.test', 'api_version' => 'v21.0',
        'phone_number_id' => '1234567890', 'access_token' => 'rahasia-token', 'template' => null, 'template_language' => 'id',
    ], ...$overrides]]);
}

it('mengirim teks WhatsApp ke endpoint Cloud API dengan nomor tanpa plus', function (): void {
    waConfig();
    Http::fake(['graph.example.test/*' => Http::response(['messages' => [['id' => 'wamid.X']]])]);

    (new WhatsAppCloudGateway)->send('+6281234567890', "Halo Budi,\nberkas Anda disetujui.");

    Http::assertSent(fn (Request $r) => $r->url() === 'https://graph.example.test/v21.0/1234567890/messages'
        && $r->hasHeader('Authorization', 'Bearer rahasia-token')
        && $r['to'] === '6281234567890' && $r['type'] === 'text' && $r['text']['body'] === "Halo Budi,\nberkas Anda disetujui.");
});

it('memakai templat yang disetujui dengan parameter satu baris bila dikonfigurasi', function (): void {
    waConfig(['template' => 'pmb_notifikasi', 'template_language' => 'id']);
    Http::fake(['graph.example.test/*' => Http::response(['messages' => [['id' => 'wamid.Y']]])]);

    (new WhatsAppCloudGateway)->send('+6281234567890', "Kode PMB: 123456\n\n(berlaku   5 menit)");

    Http::assertSent(fn (Request $r) => $r['type'] === 'template' && $r['template']['name'] === 'pmb_notifikasi'
        && $r['template']['language']['code'] === 'id'
        && $r['template']['components'][0]['parameters'][0]['text'] === 'Kode PMB: 123456 (berlaku 5 menit)');
});

it('menganggap gagal bila penyedia menolak atau tidak mengembalikan id pesan, tanpa membocorkan pesan galat penyedia', function (): void {
    waConfig();
    Http::fake(['graph.example.test/*' => Http::sequence()
        ->push(['error' => ['message' => 'Invalid OAuth access token - rahasia-token', 'code' => 190]], 401)
        ->push(['ok' => true], 200)]);

    expect(fn () => (new WhatsAppCloudGateway)->send('+6281234567890', 'x'))
        ->toThrow(RuntimeException::class, 'WhatsApp Cloud API menolak pesan (HTTP 401, kode 190).');
    expect(fn () => (new WhatsAppCloudGateway)->send('+6281234567890', 'x'))
        ->toThrow(RuntimeException::class, 'HTTP 200');

    waConfig(['access_token' => null]);
    expect(fn () => (new WhatsAppCloudGateway)->send('+6281234567890', 'x'))->toThrow(RuntimeException::class, 'belum dikonfigurasi');
});

it('router: mode whatsapp_fallback_sms beralih ke SMS http, tetapi tidak ke driver log', function (): void {
    waConfig();
    config(['pmb.phone_channel' => 'whatsapp_fallback_sms', 'pmb.sms.driver' => 'http', 'pmb.sms.http_endpoint' => 'https://sms.example.test/send', 'pmb.sms.http_token' => 't']);
    Http::fake(['graph.example.test/*' => Http::response(['error' => ['code' => 131047]], 400), 'sms.example.test/*' => Http::response(['ok' => true])]);

    app(SmsGateway::class)->send('+6281234567890', 'Pengumuman terbit.');
    Http::assertSent(fn (Request $r) => $r->url() === 'https://sms.example.test/send' && $r['to'] === '+6281234567890' && $r['message'] === 'Pengumuman terbit.');

    // Driver SMS `log` tidak mengirim apa pun → kegagalan WhatsApp tetap dilaporkan (outbox mencoba ulang).
    config(['pmb.sms.driver' => 'log']);
    expect(fn () => app(SmsGateway::class)->send('+6281234567890', 'Pengumuman terbit.'))->toThrow(RuntimeException::class, 'HTTP 400');
});

it('router: OTP mengikuti kanal pilihan tenant, dan WhatsApp tanpa driver gagal terang-terangan', function (): void {
    config(['pmb.phone_channel' => 'sms', 'pmb.sms.driver' => 'http', 'pmb.sms.http_endpoint' => 'https://sms.example.test/send', 'pmb.whatsapp.driver' => 'none']);
    Http::fake(['sms.example.test/*' => Http::response(['ok' => true]), 'graph.example.test/*' => Http::response(['messages' => [['id' => 'wamid.Z']]])]);
    $router = app(SmsGateway::class);
    expect($router)->toBeInstanceOf(PhoneMessageRouter::class);

    expect(fn () => $router->sendPreferring('whatsapp', '+6281234567890', 'Kode 1'))->toThrow(RuntimeException::class, 'PMB_WHATSAPP_DRIVER');
    Http::assertNothingSent();

    waConfig();
    app(SmsGateway::class)->sendPreferring('whatsapp', '+6281234567890', 'Kode 1');
    app(SmsGateway::class)->sendPreferring(null, '+6281234567890', 'Info');
    Http::assertSentCount(2);
    Http::assertSent(fn (Request $r) => str_contains($r->url(), 'graph.example.test') && $r['text']['body'] === 'Kode 1');
    Http::assertSent(fn (Request $r) => str_contains($r->url(), 'sms.example.test') && $r['message'] === 'Info');
});

it('kesiapan sistem menandai mode WhatsApp tanpa kredensial sebagai gagal', function (): void {
    config(['pmb.phone_channel' => 'whatsapp', 'pmb.whatsapp.driver' => 'none']);
    $check = collect(app(SystemReadiness::class)->run()['checks'])->firstWhere('key', 'phone_channel');
    expect($check['status'])->toBe('fail');

    waConfig();
    $check = collect(app(SystemReadiness::class)->run()['checks'])->firstWhere('key', 'phone_channel');
    expect($check['status'])->toBe('ok');
});
