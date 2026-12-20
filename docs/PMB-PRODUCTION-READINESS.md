# Checklist Kesiapan Produksi PMB CivitasOne

Diperbarui: 20 Desember 2026. Pasangan dokumen: [PMB-IMPLEMENTATION-REPORT.md](PMB-IMPLEMENTATION-REPORT.md).

**Status singkat: PMB belum dapat dinyatakan siap produksi.** Kode untuk seluruh 18 temuan audit sudah dikerjakan dan lulus test otomatis di SQLite dan MySQL. Namun 5 dari 8 gerbang produksi masih menunggu kredensial, infrastruktur, atau UAT yang tidak dapat dilakukan dari repositori. Gerbang 1, 2, dan 6 sudah lulus dengan bukti.

Penanda status:

| Penanda | Arti |
|---|---|
| ✅ Lulus | Ada bukti yang dapat diulang (perintah, test, atau log) |
| ⏳ Menunggu | Pekerjaan aplikasi selesai, verifikasi butuh lingkungan atau kredensial |
| ⛔ Diblokir | Butuh keputusan, kontrak, atau spesifikasi pihak ketiga |

---

## 1. Delapan gerbang produksi (dari audit 18 Des 2026)

| No | Gerbang | Status audit | Status sekarang | Bukti / langkah yang tersisa |
|---|---|---|---|---|
| 1 | Dependensi PHP terpasang lengkap | Gagal | ✅ Lulus | `composer check-platform-reqs --lock`: semua `success` di PHP 8.3.32. `composer install --dry-run`: "Nothing to install". openspout v4.33.0, laravel/socialite v5.31.0. `composer.json` mengunci `config.platform.php = 8.3.0`. |
| 2 | Notifikasi in-app tersimpan di MySQL | Gagal | ✅ Lulus | B1 diperbaiki (`HasUlidId` pada `PmbMessageNotification`). Lulus di MySQL 9.7 lokal dan masuk job CI `pmb-mysql`. |
| 3 | CAPTCHA Turnstile terpasang | Belum terverifikasi | ⏳ Menunggu | Kode sudah menolak `PMB_CAPTCHA_DRIVER≠turnstile` di production. `php artisan pmb:readiness` memeriksa kunci. Sisa: isi `PMB_TURNSTILE_SITE_KEY/SECRET` asli di staging, lalu daftar akun lewat browser. |
| 4 | Cron `schedule:run` tiap menit | Belum terverifikasi | ⏳ Menunggu | `pmb:tick` kini menulis heartbeat; `pmb:readiness` gagal bila heartbeat lebih tua dari 180 detik. Sisa: pasang crontab di server staging dan production, lalu jalankan `pmb:readiness` setelah ±2 menit. |
| 5 | Email SMTP terkirim | Belum terverifikasi | ⏳ Menunggu | `pmb:readiness` gagal di production bila `MAIL_MAILER` = log/array/null atau `MAIL_FROM_ADDRESS` kosong/contoh. Sisa: kredensial SMTP asli, lalu kirim verifikasi akun ke kotak surat uji dan cek SPF/DKIM. |
| 6 | Suite PMB lulus di MySQL | Belum dilakukan | ✅ Lulus (lokal) + CI disiapkan | Suite Admission + UserManagement di MySQL 9.7.1 lokal: 142 lulus sebelum pembaruan dependensi, 144 lulus (0 gagal, 0 dilewati) pada kode final (lihat laporan implementasi §8). Job `pmb-mysql` (MySQL 8.0) ditambahkan ke `.github/workflows/tests.yml` tetapi **belum pernah berjalan di GitHub** karena belum di-push. |
| 7 | UAT UI di browser oleh panitia | Belum dilakukan | ⏳ Menunggu | Smoke E2E browser otomatis (Playwright, SQLite lokal terisolasi): 10/10 langkah. Run ini menemukan 3 bug yang sudah diperbaiki (lihat laporan §8–9). Itu bukan UAT. UAT bersama panitia di staging MySQL belum dilakukan. |
| 8 | Backup dan uji restore | Belum terverifikasi | ⛔ Diblokir | Tidak ditangani aplikasi; bergantung penyedia hosting. Prosedur ada di §5. **Tidak ada backup yang dinyatakan berhasil** sampai file backup dan hasil restore diverifikasi. |

---

## 2. Langkah deploy (butuh persetujuan sebelum dijalankan di production)

Urutan di bawah aman dijalankan **ulang**. Semuanya non-destruktif. Putaran ini **tidak menambah migrasi**.

1. **Kode & dependensi**
   - `composer install --no-dev --optimize-autoloader`. Server harus PHP ≥ 8.3.
2. **Migrasi**
   - `php artisan migrate --force`. Tidak ada migrasi baru dari putaran ini, jadi langkah ini hanya memastikan.
3. **Izin baru `pmb_staff.read` / `pmb_staff.update`** (menu Akun Petugas)
   - `php artisan db:seed --class='Modules\UserManagement\Database\Seeders\RolePermissionSeeder' --force`: membuat baris izin (`updateOrCreate`).
   - `php artisan db:seed --class='Modules\UserManagement\Database\Seeders\OrganizationalRoleSeeder' --force`: memasang izin ke peran sistem.
   - ⚠️ `OrganizationalRoleSeeder` memakai `sync()` untuk **peran sistem**. Bila ada izin yang ditambahkan **manual** ke peran sistem di production, izin itu akan dicabut. Bandingkan dulu isi `role_permissions` peran sistem dengan definisi di seeder.
   - Diuji pada salinan SQLite lokal: kedua seeder berjalan tanpa galat, dan izin terpasang ke `admission_administrator` (read+update), `auditor` (read), serta `super_admin`.
4. **Frontend**
   - `npm ci && npm run build` di `frontend/` (berkas `frontend/dist` ikut di-commit).
5. **Cache**
   - `php artisan config:cache && php artisan route:cache`.
6. **Cron**
   - `* * * * * php /path/artisan schedule:run >> /dev/null 2>&1`.
7. **Verifikasi**
   - `php artisan pmb:readiness --university=<KODE>`; semua baris harus `ok`/`warn` yang disadari, tanpa `fail`.
   - Halaman **Konfigurasi PMB → Operasional Sistem** menampilkan hasil yang sama.
   - Perhatikan baris `submission_integrity`. WARN berarti ada formulir berstatus terkirim tanpa `first_submitted_at`, biasanya hasil impor/migrasi di luar aplikasi. Data seperti itu membuat dasbor kurang hitung dan konfigurasi gelombang tidak terkunci. Perbaikannya (mengisi dari `submitted_at`) adalah **penulisan data produksi**: wajib persetujuan dan backup terverifikasi lebih dulu. Cek ini sendiri hanya membaca.

---

## 3. Variabel lingkungan baru/terkait (lihat `.env.example`)

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `PMB_REQUIRE_MODULE_ENABLED` | `false` | `true`: endpoint publik PMB hanya untuk universitas yang baris `university_modules` modul admission-nya **aktif**. `false` (kompatibel): hanya menolak yang dinonaktifkan eksplisit. |
| `PMB_PHONE_CHANNEL` | `sms` | `sms` \| `whatsapp` \| `whatsapp_fallback_sms`. Cadangan SMS hanya bila `PMB_SMS_DRIVER=http`. |
| `PMB_SMS_DRIVER` / `PMB_SMS_HTTP_ENDPOINT` / `PMB_SMS_HTTP_TOKEN` | `log` | Driver `log` **tidak mengirim**. `http` = penyedia generik (POST `{to,message}`, Bearer). |
| `PMB_WHATSAPP_DRIVER` | `none` | `meta_cloud` = WhatsApp Cloud API. |
| `PMB_WHATSAPP_API_VERSION` | `v21.0` | Sesuaikan dengan versi Graph API akun Meta. |
| `PMB_WHATSAPP_PHONE_NUMBER_ID` / `PMB_WHATSAPP_ACCESS_TOKEN` | — | Dari Meta Business. **Rahasia.** |
| `PMB_WHATSAPP_TEMPLATE` / `PMB_WHATSAPP_TEMPLATE_LANGUAGE` | — / `id` | Templat yang disetujui Meta dengan satu parameter body `{{1}}`. Tanpa templat, pesan hanya terkirim dalam jendela layanan 24 jam. |
| `PMB_VIRUS_SCANNER` | `null` | `clamav` = pindai unggahan PMB lewat clamd (INSTREAM). |
| `PMB_CLAMAV_SOCKET` / `PMB_CLAMAV_HOST` / `PMB_CLAMAV_PORT` / `PMB_CLAMAV_TIMEOUT` | — / `127.0.0.1` / `3310` / `30` | Soket unix mengalahkan host/port. `StreamMaxLength` clamd harus ≥ 10 MB. |

---

## 4. Integrasi eksternal — status verifikasi

| Integrasi | Kode aplikasi | Diuji otomatis | Verifikasi nyata | Yang dibutuhkan |
|---|---|---|---|---|
| Cloudflare Turnstile | Ada | Ya (driver tiruan) | ⏳ Belum | Site key & secret staging |
| SMTP | Ada (Laravel Mail) | Ya (mail fake) | ⏳ Belum | Kredensial SMTP + kotak surat uji |
| Xendit (opsional) | Ada | Ya: matriks callback, pembayaran terlambat, polling pembatalan | ⏳ Belum | Akun sandbox Xendit + URL webhook publik staging |
| Google Sign-In | Ada | Ya: 10 test dengan provider tiruan dan verifikasi ID token | ⏳ Belum | OAuth client ID/secret + redirect URI staging |
| WhatsApp Cloud API | **Baru** (`WhatsAppCloudGateway`) | Ya: 6 test `Http::fake` | ⛔ Diblokir | Akun Meta Business, nomor terverifikasi, templat disetujui. **Belum ada pesan sungguhan yang terkirim.** |
| SMS | Ada (adapter HTTP generik) | Ya (`Http::fake`) | ⛔ Diblokir | Kontrak penyedia SMS dan format API-nya. Bila formatnya bukan `{to,message}`, perlu adapter baru. |
| ClamAV | **Baru** (`ClamAvScanner`) | Ya: protokol INSTREAM terhadap clamd **tiruan** dan alur tertahan → pindai ulang | ⏳ Belum | clamd di server staging (`apt install clamav-daemon`), lalu uji dengan berkas EICAR di staging |
| PDDikti / Neo Feeder | Belum ada | — | ⛔ Diblokir | Spesifikasi & kredensial Neo Feeder kampus. API tidak dikarang. |
| TTE (tanda tangan elektronik) LoA | Belum ada (LoA ber-QR verifikasi publik sudah ada) | — | ⛔ Diblokir | Pilihan penyelenggara TTE (BSrE/PSrE) & spesifikasinya |
| CRM / Maukuliah | Endpoint lead masuk sudah ada (token Sanctum) | Ya | ⛔ Diblokir | Spesifikasi sisi CRM |
| Aplikasi mobile | API pendaftar sama dengan web | Sebagian | ⏳ Belum | Uji emulator terhadap backend staging |

---

## 5. Backup & restore (⛔ diblokir: penyedia hosting)

Aplikasi tidak menjalankan backup sendiri. Prosedur minimum yang harus **dibuktikan** di staging sebelum gerbang 8 boleh ditandai lulus:

1. **Basis data**
   - `mysqldump --single-transaction --routines --triggers <db> | gzip > pmb-$(date +%F).sql.gz` terjadwal harian.
   - Simpan di lokasi terpisah dari server aplikasi, dengan retensi sesuai kebijakan kampus.
2. **Berkas privat**
   - Salin disk `PMB_STORAGE_DISK` (`storage/app/universities/*/pmb`), atau aktifkan versioning bila memakai S3.
3. **Uji restore**
   - Pulihkan ke server terpisah.
   - Jalankan `php artisan migrate:status`.
   - Bandingkan jumlah baris `pmb_applications`, `pmb_payment_transactions`, `file_uploads`.
   - Unduh 3 berkas acak lewat aplikasi.
   - Catat waktu pemulihan (RTO) dan umur data terakhir (RPO).
4. **Bukti**
   - Simpan log perintah, ukuran file backup, hasil perbandingan jumlah baris, dan tangkapan layar unduhan. Tanpa bukti ini gerbang 8 tetap **belum lulus**.

---

## 6. Uji beban (⏳ staging saja)

- Skrip: `tests/load/pmb-public-smoke.js` (k6), untuk halaman publik PMB.
  - Skrip menolak berjalan bila host `BASE_URL` ≠ `PMB_LOAD_ALLOWED_HOST`.
- **Belum pernah dijalankan.** Load test ke production membutuhkan persetujuan dan jadwal khusus.
- Throttle `pmb-public` membatasi per IP. Dari satu mesin, 429 adalah perilaku benar; untuk mengukur kapasitas, gunakan beberapa generator beban atau naikkan batas di staging.
- Skenario hari puncak (login, simpan formulir, unggah dokumen, callback pembayaran) belum ditulis. Skenario itu membutuhkan akun uji massal di staging.

---

## 7. Keamanan — yang diperketat di putaran ini

- **Indikasi duplikat**
  - Sebelumnya: "akun sekunder" berupa ID bebas, sehingga pemegang izin bisa menonaktifkan akun pendaftar mana pun.
  - Sekarang: hanya salah satu dari dua akun pada indikasi tersebut.
- **Koreksi hasil**
  - Sekarang ditegakkan: cakupan prodi petugas, kuota yang harus sesuai periode/jalur aplikasi, dan usulan yang hanya untuk aplikasi yang diajukan.
- **Akun petugas** (anti-eskalasi)
  - Hanya peran yang izinnya dimiliki pemberi, dengan cakupan tidak lebih luas.
  - Super admin tidak dapat diubah, dan petugas tidak dapat mengubah akunnya sendiri.
- **Antivirus**
  - Pemindai tidak tersedia ≠ bersih. Berkas tertahan `scanning` (tidak dapat diunduh/dipratinjau) dan dipindai ulang lewat outbox.
- **Daftar ulang**
  - Jawaban isian tambahan kini divalidasi, dan field sensitif dienkripsi. Sebelumnya disimpan apa adanya.
- **WhatsApp**
  - Pesan galat penyedia tidak diteruskan apa adanya karena bisa memuat token; hanya status HTTP dan kode yang dicatat.
- **Dependensi**
  - Sebelumnya: `composer audit` menemukan >100 advisori runtime. Di antaranya kritis `laravel/framework` < 13.27 (auth bypass guard `token`; aplikasi memakai Sanctum/session) dan "Temporary signed URL expiration bypass" < 13.41, yang relevan karena unduhan berkas PMB memakai URL bertanda tangan. `npm audit` menemukan 5 high.
  - Sekarang: `composer audit --no-dev` 0 dan `npm audit --omit=dev` 0. Pembaruan dalam major yang sama (laravel/framework 13.48.0); seluruh suite, suite MySQL, dan E2E diuji ulang.
  - Sisa: advisori pada alat dev (boost, mcp, pint), yang tidak terpasang di server.
  - Saran operasional: jalankan `composer audit` dan `npm audit` di CI atau terjadwal. Advisori baru muncul terus; dalam putaran ini saja tanggal laporannya berkisar Juli–Desember 2026.
- **Aksesibilitas formulir**
  - Label isian kini selalu terhubung ke input (`useId`), sehingga pembaca layar menyebut nama isian. Dibuktikan E2E lewat `getByLabel` pada login portal.

---

## 8. Definition of Done — posisi sekarang

| Butir DoD | Posisi |
|---|---|
| Bug kritis diperbaiki | ✅ Seluruh temuan P0/P1 yang dapat dikerjakan di kode |
| Dependensi sesuai platform | ✅ |
| Google Sign-In teruji | ✅ otomatis (provider tiruan); ⏳ OAuth nyata |
| Notifikasi MySQL berhasil | ✅ |
| Webhook pembayaran aman | ✅ matriks callback (tanda tangan, replay, pembatalan, terlambat) |
| Pembayaran terlambat dapat direkonsiliasi | ✅ antrean + resolusi terapkan/refund |
| Fitur roadmap ditangani | Sebagian: domain bakat & pencocokan prodi **belum** (butuh konten tervalidasi ahli); integrasi pihak ketiga ⛔ |
| Test backend / frontend / MySQL lulus | ✅ (frontend = type-check, lint, skrip paritas aturan; tidak ada runner unit test UI) |
| Browser E2E lulus | ✅ smoke lokal 10/10 (lihat laporan §8); belum di staging |
| Uji keamanan lulus | ✅ test keamanan otomatis + audit dependensi runtime 0; ⏳ uji penetrasi/OWASP oleh pihak independen belum |
| Tidak ada fitur utama yang hanya UI | ✅ setiap fitur baru punya endpoint + test backend; E2E memakai API sungguhan |
| UAT internal | ⏳ belum |
| Backup & restore terverifikasi | ⛔ |
| Seluruh gerbang punya bukti | Belum: 3/8 lulus |

**Kesimpulan:**
- Layak untuk UAT di staging MySQL dan pilot terbatas, setelah gerbang 3–5 dibuktikan di staging.
- Belum layak operasional penuh sebelum gerbang 7 dan 8 lulus.
