<?php

namespace Modules\Admission\Channels;

use Illuminate\Support\Facades\Log;
use Modules\Admission\Contracts\SmsGateway;
use RuntimeException;

/**
 * Memilih kanal pesan ke nomor HP (audit temuan 14) berdasarkan
 * `pmb.phone_channel`: `sms` | `whatsapp` | `whatsapp_fallback_sms`.
 * Pesan dapat meminta kanal tertentu (mis. OTP mengikuti setelan tenant
 * `pmb.otp_channel`).
 *
 * Cadangan SMS hanya dipakai bila driver SMS benar-benar mengirim (`http`);
 * driver `log` tidak dihitung sebagai terkirim, sehingga kegagalan WhatsApp
 * tidak tertutupi oleh "sukses" yang hanya menulis log.
 */
class PhoneMessageRouter implements SmsGateway
{
    public function __construct(
        private readonly SmsGateway $sms,
        private readonly ?SmsGateway $whatsapp,
        private readonly string $mode,
        private readonly bool $smsDelivers,
    ) {}

    public function send(string $phoneE164, string $message): void
    {
        $this->sendPreferring(null, $phoneE164, $message);
    }

    public function sendPreferring(?string $preferred, string $phoneE164, string $message): void
    {
        $useWhatsapp = match ($preferred) {
            'whatsapp' => true,
            'sms' => false,
            default => in_array($this->mode, ['whatsapp', 'whatsapp_fallback_sms'], true),
        };

        if (! $useWhatsapp) {
            $this->sms->send($phoneE164, $message);

            return;
        }

        try {
            if ($this->whatsapp === null) {
                throw new RuntimeException('Kanal WhatsApp diminta tetapi PMB_WHATSAPP_DRIVER belum diaktifkan.');
            }

            $this->whatsapp->send($phoneE164, $message);
        } catch (RuntimeException $e) {
            if ($this->mode !== 'whatsapp_fallback_sms' || ! $this->smsDelivers) {
                throw $e;
            }

            Log::warning('[pmb-phone] WhatsApp gagal, dialihkan ke SMS.', ['reason' => $e->getMessage()]);
            $this->sms->send($phoneE164, $message);
        }
    }
}
