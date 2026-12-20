<?php

/*
| Konfigurasi infrastruktur modul PMB (Admission). Pengaturan bisnis per
| tenant ada di university_settings grup `pmb` (lihat
| Modules\Admission\Support\PmbSettings).
*/

return [
    // Disk privat untuk dokumen pendaftar (FR-DOC-03). Gunakan disk S3-compatible privat di produksi.
    'storage_disk' => env('PMB_STORAGE_DISK', 'local'),

    // Masa berlaku URL unduh bertanda tangan (menit).
    'download_url_ttl_minutes' => 5,

    'captcha' => [
        // turnstile | none. `none` ditolak di production (lihat CaptchaVerifierFactory).
        'driver' => env('PMB_CAPTCHA_DRIVER', 'none'),
        'turnstile_secret' => env('PMB_TURNSTILE_SECRET'),
        'turnstile_site_key' => env('PMB_TURNSTILE_SITE_KEY'),
    ],

    'payment' => [
        // Gateway online = Xendit; kredensial di config/services.php (XENDIT_*).
        // Tanpa XENDIT_SECRET_KEY hanya transfer manual & loket yang tersedia.
        // Toleransi timestamp webhook (detik) — 05 §F.4.
        'webhook_tolerance_seconds' => 300,
    ],

    'sms' => [
        // log | http. `log` hanya mencatat (tidak mengirim) — untuk lingkungan tanpa penyedia.
        'driver' => env('PMB_SMS_DRIVER', 'log'),
        'http_endpoint' => env('PMB_SMS_HTTP_ENDPOINT'),
        'http_token' => env('PMB_SMS_HTTP_TOKEN'),
    ],

    // Kanal pesan ke nomor HP: sms | whatsapp | whatsapp_fallback_sms (cadangan hanya bila PMB_SMS_DRIVER=http).
    'phone_channel' => env('PMB_PHONE_CHANNEL', 'sms'),

    'virus_scanner' => [
        // null | clamav. `null` = tanpa antivirus (hanya cek MIME/PDF/re-encode gambar). Hanya berlaku untuk berkas PMB.
        'driver' => env('PMB_VIRUS_SCANNER', 'null'),
        'clamav_socket' => env('PMB_CLAMAV_SOCKET'), // mis. /var/run/clamav/clamd.ctl — mengalahkan host/port
        'clamav_host' => env('PMB_CLAMAV_HOST', '127.0.0.1'),
        'clamav_port' => (int) env('PMB_CLAMAV_PORT', 3310),
        'timeout' => (int) env('PMB_CLAMAV_TIMEOUT', 30),
        'chunk_bytes' => 8192,
    ],

    'whatsapp' => [
        // none | meta_cloud. Kredensial dari Meta Business (WhatsApp Cloud API); tanpa itu kanal ini tidak aktif.
        'driver' => env('PMB_WHATSAPP_DRIVER', 'none'),
        'base_url' => env('PMB_WHATSAPP_BASE_URL', 'https://graph.facebook.com'),
        // Sesuaikan dengan versi Graph API yang didukung akun Meta Business kampus.
        'api_version' => env('PMB_WHATSAPP_API_VERSION', 'v21.0'),
        'phone_number_id' => env('PMB_WHATSAPP_PHONE_NUMBER_ID'),
        'access_token' => env('PMB_WHATSAPP_ACCESS_TOKEN'),
        // Nama templat yang sudah disetujui Meta dengan satu parameter body {{1}}; kosong = pesan teks (hanya jendela 24 jam).
        'template' => env('PMB_WHATSAPP_TEMPLATE'),
        'template_language' => env('PMB_WHATSAPP_TEMPLATE_LANGUAGE', 'id'),
    ],

    'cbt' => [
        // Secret HMAC untuk webhook nilai CBT eksternal (FR-EXM-09).
        'webhook_secret' => env('PMB_CBT_WEBHOOK_SECRET'),
    ],

    'integrations' => [
        // Token klien statis per tenant untuk lead CRM/Maukuliah dibuat via Sanctum (ability pmb:integration:leads).
        'lead_ability' => 'pmb:integration:leads',
    ],

    // Token pendaftar: umur sliding & maksimal token aktif (FR-ACC-03).
    'applicant_token_ttl_hours' => 12,
    'applicant_max_tokens' => 5,

    // Mode ketat modul PMB per tenant: true = endpoint publik PMB hanya melayani tenant
    // yang modul `admission`-nya tercatat aktif di university_modules (AdmissionModuleGate).
    // Bawaan false agar tenant lama yang belum tercatat tidak mendadak tertutup.
    'require_module_enabled' => (bool) env('PMB_REQUIRE_MODULE_ENABLED', false),

    // Frontend: tautan di email (verifikasi, reset, portal).
    'frontend_url' => env('PMB_FRONTEND_URL', env('FRONTEND_URL', 'http://localhost:5173')),
];
