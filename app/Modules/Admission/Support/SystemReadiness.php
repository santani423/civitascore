<?php

namespace Modules\Admission\Support;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Modules\Admission\Console\PmbTickCommand;
use Modules\Admission\Contracts\GoogleIdentityProvider;
use Modules\Admission\Enums\FormStatus;
use Modules\Admission\Enums\OutboxStatus;
use Modules\Admission\Exceptions\ScannerUnavailableException;
use Modules\Admission\Models\Application;
use Modules\Admission\Models\OutboxEvent;
use Modules\FileManagement\Contracts\VirusScanner;
use Modules\FileManagement\Support\NullVirusScanner;
use Throwable;

/**
 * Pemeriksaan kesiapan operasional PMB (gerbang produksi audit 18 Des 2026).
 *
 * Hanya melaporkan ADA/TIDAK-nya konfigurasi dan kondisi — tidak pernah
 * menampilkan nilai secret (kunci, token, kata sandi). Dipakai oleh
 * `php artisan pmb:readiness` dan endpoint admin `system/readiness`.
 *
 * Status: ok = siap; warn = berjalan tetapi ada catatan/fitur opsional mati;
 * fail = memblokir operasi produksi.
 */
final class SystemReadiness
{
    public const OK = 'ok';

    public const WARN = 'warn';

    public const FAIL = 'fail';

    /** Batas usia heartbeat pmb:tick (cron tiap menit) sebelum dianggap mati. */
    public const HEARTBEAT_MAX_AGE_SECONDS = 180;

    /** Bila diisi, hitungan outbox dibatasi ke tenant ini (endpoint admin). */
    private ?string $universityId = null;

    /**
     * @return array{ready: bool, summary: array<string, int>, checks: array<int, array{key: string, label: string, status: string, message: string}>}
     */
    public function run(?string $universityId = null): array
    {
        $this->universityId = $universityId;
        $production = app()->isProduction();

        $checks = [
            $this->check('app_debug', 'APP_DEBUG mati di production', fn () => $production && config('app.debug')
                ? [self::FAIL, 'APP_DEBUG aktif di production: jejak error dapat bocor ke pengguna.']
                : [self::OK, $production ? 'APP_DEBUG mati.' : 'Bukan production; tidak dinilai.']),
            $this->check('app_key', 'APP_KEY terisi', fn () => filled(config('app.key'))
                ? [self::OK, 'APP_KEY terisi (dipakai enkripsi NIK).']
                : [self::FAIL, 'APP_KEY kosong.']),
            $this->check('database', 'Database produksi', fn () => $this->database($production)),
            $this->check('captcha', 'CAPTCHA Turnstile', fn () => $this->captcha($production)),
            $this->check('mail', 'Pengiriman email (SMTP)', fn () => $this->mail($production)),
            $this->check('scheduler', 'Cron schedule:run → pmb:tick', fn () => $this->scheduler()),
            $this->check('outbox_backlog', 'Antrean outbox', fn () => $this->outboxBacklog()),
            $this->check('outbox_failed', 'Outbox gagal permanen', fn () => $this->outboxFailed()),
            $this->check('storage', 'Penyimpanan berkas privat', fn () => $this->storage()),
            $this->check('virus_scanner', 'Pemindai antivirus unggahan', fn () => $this->virusScanner()),
            $this->check('payment_gateway', 'Gateway pembayaran (opsional)', fn () => filled(config('services.xendit.secret_key'))
                ? (filled(config('services.xendit.webhook_token'))
                    ? [self::OK, 'Xendit terkonfigurasi (kunci & token webhook ada).']
                    : [self::FAIL, 'Kunci Xendit ada tetapi token webhook kosong: callback akan ditolak.'])
                : [self::WARN, 'Xendit tidak aktif; pembayaran hanya transfer manual & loket.']),
            $this->check('sms', 'Kanal SMS', fn () => config('pmb.sms.driver') === 'http' && filled(config('pmb.sms.http_endpoint'))
                ? [self::OK, 'SMS via gateway HTTP.']
                : [self::WARN, 'Driver SMS "'.config('pmb.sms.driver').'": pesan hanya ditulis ke log.']),
            $this->check('whatsapp', 'Kanal WhatsApp', fn () => config('pmb.whatsapp.driver') === 'meta_cloud'
                && filled(config('pmb.whatsapp.phone_number_id')) && filled(config('pmb.whatsapp.access_token'))
                ? [self::OK, 'WhatsApp Cloud API terkonfigurasi'.(filled(config('pmb.whatsapp.template')) ? ' (templat '.config('pmb.whatsapp.template').').' : '; tanpa templat hanya terkirim dalam jendela 24 jam.')]
                : [self::WARN, 'WhatsApp tidak aktif.']),
            $this->check('phone_channel', 'Kanal pesan HP', fn () => $this->phoneChannel()),
            $this->check('google', 'Google Sign-In (opsional)', fn () => app(GoogleIdentityProvider::class)->isConfigured()
                ? [self::OK, 'Google Sign-In terkonfigurasi.']
                : [self::WARN, 'Google Sign-In tidak aktif.']),
            $this->check('frontend_url', 'URL portal PMB', fn () => $this->frontendUrl($production)),
            $this->check('admission_module', 'Modul PMB aktif untuk universitas', fn () => $this->admissionModule()),
            $this->check('submission_integrity', 'Integritas data formulir terkirim', fn () => $this->submissionIntegrity()),
        ];

        $summary = array_count_values(array_column($checks, 'status')) + [self::OK => 0, self::WARN => 0, self::FAIL => 0];

        return ['ready' => $summary[self::FAIL] === 0, 'summary' => $summary, 'checks' => $checks];
    }

    /**
     * @param  callable(): array{0: string, 1: string}  $probe
     * @return array{key: string, label: string, status: string, message: string}
     */
    private function check(string $key, string $label, callable $probe): array
    {
        try {
            [$status, $message] = $probe();
        } catch (Throwable $e) {
            [$status, $message] = [self::FAIL, 'Pemeriksaan galat: '.Str::limit($e->getMessage(), 200)];
        }

        return compact('key', 'label', 'status', 'message');
    }

    /** @return array{0: string, 1: string} */
    private function database(bool $production): array
    {
        DB::connection()->getPdo();
        $driver = DB::connection()->getDriverName();

        if ($production && $driver === 'sqlite') {
            return [self::FAIL, 'Production memakai SQLite; gunakan MySQL 8.'];
        }

        return [self::OK, "Terhubung ({$driver})."];
    }

    /** @return array{0: string, 1: string} */
    private function captcha(bool $production): array
    {
        if (config('pmb.captcha.driver') === 'turnstile') {
            return filled(config('pmb.captcha.turnstile_secret')) && filled(config('pmb.captcha.turnstile_site_key'))
                ? [self::OK, 'Turnstile aktif (secret & site key ada).']
                : [self::FAIL, 'Driver turnstile tanpa PMB_TURNSTILE_SECRET/PMB_TURNSTILE_SITE_KEY.'];
        }

        return $production
            ? [self::FAIL, 'PMB_CAPTCHA_DRIVER bukan "turnstile": registrasi, login, dan cek status akan error 500 di production.']
            : [self::WARN, 'CAPTCHA nonaktif (diizinkan di luar production).'];
    }

    /** @return array{0: string, 1: string} */
    private function mail(bool $production): array
    {
        $mailer = (string) config('mail.default');

        if (in_array($mailer, ['log', 'array', 'null'], true)) {
            return [$production ? self::FAIL : self::WARN, "MAIL_MAILER={$mailer}: email tidak benar-benar terkirim."];
        }

        if (blank(config('mail.from.address')) || str_ends_with((string) config('mail.from.address'), '@example.com')) {
            return [self::FAIL, 'MAIL_FROM_ADDRESS kosong atau masih contoh.'];
        }

        return [self::OK, "Mailer {$mailer} terkonfigurasi. Uji kirim nyata tetap wajib di staging."];
    }

    /** @return array{0: string, 1: string} */
    private function scheduler(): array
    {
        $heartbeat = Cache::get(PmbTickCommand::HEARTBEAT_KEY);

        if (! is_array($heartbeat) || empty($heartbeat['at'])) {
            return [self::FAIL, 'pmb:tick belum pernah berjalan: pasang cron "* * * * * php artisan schedule:run".'];
        }

        $age = now()->diffInSeconds($heartbeat['at'], true);

        if ($age > self::HEARTBEAT_MAX_AGE_SECONDS) {
            return [self::FAIL, 'pmb:tick terakhir berjalan '.(int) $age.' detik lalu (cron mati?).'];
        }

        $errors = (array) ($heartbeat['errors'] ?? []);

        return $errors === []
            ? [self::OK, 'pmb:tick berjalan '.(int) $age.' detik lalu.']
            : [self::WARN, 'pmb:tick berjalan, tetapi langkah gagal: '.implode(', ', array_keys($errors)).'.'];
    }

    /** @return array{0: string, 1: string} */
    private function outboxBacklog(): array
    {
        $overdue = $this->outbox()
            ->where('status', OutboxStatus::Pending->value)
            ->where('available_at', '<', now()->subMinutes(10))
            ->count();

        return match (true) {
            $overdue === 0 => [self::OK, 'Tidak ada event tertunda > 10 menit.'],
            $overdue > 500 => [self::FAIL, "{$overdue} event tertunda > 10 menit."],
            default => [self::WARN, "{$overdue} event tertunda > 10 menit."],
        };
    }

    /** @return array{0: string, 1: string} */
    private function outboxFailed(): array
    {
        $failed = $this->outbox()->where('status', OutboxStatus::Failed->value)->count();

        return $failed === 0
            ? [self::OK, 'Tidak ada event gagal permanen.']
            : [self::WARN, "{$failed} event gagal permanen; periksa & kirim ulang dari menu Operasional."];
    }

    /**
     * Formulir berstatus pasca-kirim wajib punya first_submitted_at (diisi ApplicationService::submit).
     * Data impor/migrasi di luar alur itu membuat dasbor, penguncian konfigurasi periode/gelombang
     * (PeriodService) dan riwayat profil menganggap formulir belum pernah dikirim. Hanya membaca.
     *
     * @return array{0: string, 1: string}
     */
    private function submissionIntegrity(): array
    {
        $missing = Application::query()->withoutGlobalScopes()
            ->when($this->universityId !== null, fn ($q) => $q->where('university_id', $this->universityId))
            ->whereIn('form_status', [FormStatus::Submitted->value, FormStatus::RevisionRequested->value, FormStatus::Locked->value])
            ->whereNull('first_submitted_at')
            ->count();

        return $missing === 0
            ? [self::OK, 'Semua formulir terkirim memiliki tanggal kirim pertama.']
            : [self::WARN, "{$missing} formulir terkirim tanpa tanggal kirim pertama (data impor/migrasi?). Dasbor & penguncian konfigurasi periode menganggapnya belum terkirim; lengkapi first_submitted_at dari submitted_at setelah disetujui."];
    }

    /** @return Builder<OutboxEvent> */
    private function outbox(): Builder
    {
        return OutboxEvent::query()->withoutGlobalScopes()
            ->when($this->universityId !== null, fn ($q) => $q->where('university_id', $this->universityId));
    }

    /** @return array{0: string, 1: string} */
    private function storage(): array
    {
        $disk = (string) config('pmb.storage_disk');
        $probe = '.pmb-readiness/'.Str::ulid();
        Storage::disk($disk)->put($probe, 'ok');
        $readable = Storage::disk($disk)->get($probe) === 'ok';
        Storage::disk($disk)->delete($probe);

        return $readable ? [self::OK, "Disk {$disk} dapat ditulis & dibaca."] : [self::FAIL, "Disk {$disk} tidak dapat dibaca ulang."];
    }

    /** @return array{0: string, 1: string} */
    private function virusScanner(): array
    {
        if (config('pmb.virus_scanner.driver') === 'clamav') {
            try {
                return (new ClamAvScanner)->ping()
                    ? [self::OK, 'ClamAV (clamd) menjawab PING; berkas PMB dipindai sebelum dapat diakses.']
                    : [self::FAIL, 'clamd terhubung tetapi tidak menjawab PONG.'];
            } catch (ScannerUnavailableException $e) {
                return [self::FAIL, 'PMB_VIRUS_SCANNER=clamav tetapi '.$e->getMessage().' Unggahan tertahan berstatus scanning.'];
            }
        }

        $scanner = app(VirusScanner::class);

        return $scanner instanceof NullVirusScanner
            ? [self::WARN, 'Tanpa pemindai antivirus (NullVirusScanner); mitigasi: cek MIME isi, cek PDF, re-encode gambar.']
            : [self::OK, 'Pemindai '.class_basename($scanner).' aktif.'];
    }

    /**
     * Kanal pesan HP (audit temuan 14): mode yang meminta WhatsApp tanpa
     * kredensial = FAIL (pesan akan gagal dan menumpuk di outbox).
     *
     * @return array{0: string, 1: string}
     */
    private function phoneChannel(): array
    {
        $mode = (string) config('pmb.phone_channel', 'sms');
        $whatsappReady = config('pmb.whatsapp.driver') === 'meta_cloud' && filled(config('pmb.whatsapp.phone_number_id')) && filled(config('pmb.whatsapp.access_token'));

        return match (true) {
            ! in_array($mode, ['sms', 'whatsapp', 'whatsapp_fallback_sms'], true) => [self::FAIL, "PMB_PHONE_CHANNEL \"{$mode}\" tidak dikenal (sms | whatsapp | whatsapp_fallback_sms)."],
            $mode !== 'sms' && ! $whatsappReady => [self::FAIL, "PMB_PHONE_CHANNEL={$mode} tetapi WhatsApp Cloud API belum dikonfigurasi: pesan HP akan gagal."],
            $mode === 'whatsapp_fallback_sms' && config('pmb.sms.driver') !== 'http' => [self::WARN, 'Cadangan SMS tidak aktif (driver SMS bukan http): kegagalan WhatsApp tidak dialihkan.'],
            default => [self::OK, "Pesan HP via {$mode}."],
        };
    }

    /** @return array{0: string, 1: string} */
    private function admissionModule(): array
    {
        if ($this->universityId === null) {
            return [self::WARN, 'Tanpa konteks universitas; jalankan dengan --university untuk menilai.'];
        }

        return match (AdmissionModuleGate::state($this->universityId)) {
            true => [self::OK, 'Modul admission tercatat aktif.'],
            false => [self::FAIL, 'Modul admission dinonaktifkan: endpoint publik PMB menjawab 404.'],
            null => config('pmb.require_module_enabled')
                ? [self::FAIL, 'Modul admission belum tercatat dan mode ketat aktif: endpoint publik PMB menjawab 404.']
                : [self::WARN, 'Modul admission belum tercatat di university_modules; PMB tetap dibuka (mode kompatibel).'],
        };
    }

    /** @return array{0: string, 1: string} */
    private function frontendUrl(bool $production): array
    {
        $url = (string) config('pmb.frontend_url');

        if ($production && (! str_starts_with($url, 'https://') || str_contains($url, 'localhost'))) {
            return [self::FAIL, 'PMB_FRONTEND_URL bukan https publik: tautan email akan salah.'];
        }

        return [self::OK, 'Tautan portal mengarah ke '.parse_url($url, PHP_URL_HOST).'.'];
    }
}
