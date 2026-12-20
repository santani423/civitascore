<?php

namespace Modules\Admission\Channels;

use Illuminate\Support\Facades\Http;
use Modules\Admission\Contracts\SmsGateway;
use RuntimeException;

/**
 * Driver WhatsApp Cloud API (Meta) — audit temuan 14.
 *
 * POST {base_url}/{api_version}/{phone_number_id}/messages, Bearer token.
 * - `pmb.whatsapp.template` terisi → pesan templat (wajib untuk pesan yang
 *   dimulai bisnis di luar jendela layanan 24 jam): templat utilitas/otentikasi
 *   yang SUDAH disetujui Meta dengan satu parameter body {{1}} berisi pesan PMB.
 * - kosong → pesan teks biasa (hanya terkirim dalam jendela 24 jam).
 *
 * Sukses hanya bila respons memuat `messages[0].id`; selain itu dilempar
 * RuntimeException sehingga outbox mencoba ulang dan kegagalan tampak di
 * Operasional Sistem (tidak ada "sukses palsu").
 */
class WhatsAppCloudGateway implements SmsGateway
{
    public function send(string $phoneE164, string $message): void
    {
        $phoneNumberId = (string) config('pmb.whatsapp.phone_number_id');
        $token = (string) config('pmb.whatsapp.access_token');

        if ($phoneNumberId === '' || $token === '') {
            throw new RuntimeException('WhatsApp Cloud API belum dikonfigurasi (PMB_WHATSAPP_PHONE_NUMBER_ID / PMB_WHATSAPP_ACCESS_TOKEN).');
        }

        $to = ltrim((string) preg_replace('/[^0-9+]/', '', $phoneE164), '+');
        $template = (string) config('pmb.whatsapp.template');
        $payload = $template !== ''
            ? [
                'messaging_product' => 'whatsapp', 'to' => $to, 'type' => 'template',
                'template' => [
                    'name' => $template,
                    'language' => ['code' => (string) config('pmb.whatsapp.template_language', 'id')],
                    'components' => [['type' => 'body', 'parameters' => [['type' => 'text', 'text' => self::templateParameter($message)]]]],
                ],
            ]
            : ['messaging_product' => 'whatsapp', 'recipient_type' => 'individual', 'to' => $to, 'type' => 'text', 'text' => ['preview_url' => false, 'body' => $message]];

        $url = rtrim((string) config('pmb.whatsapp.base_url', 'https://graph.facebook.com'), '/').'/'.trim((string) config('pmb.whatsapp.api_version'), '/').'/'.$phoneNumberId.'/messages';
        $response = Http::timeout(10)->withToken($token)->acceptJson()->post($url, $payload);

        if ($response->failed() || ! filled($response->json('messages.0.id'))) {
            $code = $response->json('error.code');

            // Pesan galat penyedia tidak diteruskan apa adanya (bisa memuat detail akun); cukup status & kode.
            throw new RuntimeException('WhatsApp Cloud API menolak pesan (HTTP '.$response->status().($code !== null ? ', kode '.$code : '').').');
        }
    }

    /** Parameter templat tidak boleh memuat baris baru/tab/spasi beruntun: dirapatkan menjadi satu baris. */
    public static function templateParameter(string $message): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', $message));
    }
}
