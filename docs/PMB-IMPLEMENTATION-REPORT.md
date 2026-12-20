# Laporan Implementasi, Hardening & Kesiapan Produksi PMB CivitasOne

Tanggal: 19–20 Desember 2026. Dasar: audit menyeluruh modul PMB 18 Desember 2026 (18 temuan, 8 gerbang produksi, roadmap 4 tahap) dan bug lama B1–B11 di [manual-book/pmb/61](manual-book/pmb/61-hal-perlu-konfirmasi.md). Checklist operasional: [PMB-PRODUCTION-READINESS.md](PMB-PRODUCTION-READINESS.md).

> Semua perubahan **belum di-commit**: ada di working tree branch `main` lokal. Tidak ada perintah tulis ke database produksi. Test berjalan di SQLite in-memory dan MySQL lokal terisolasi (port 3407, data di scratchpad). E2E browser memakai **salinan** SQLite lokal.

---

## 1. Ringkasan pekerjaan

- **Selesai di kode:** 18 temuan audit (17 penuh, 1 sebagian: temuan 12, tipe soal non–pilihan ganda) dan bug lama B2–B9, B11. B1 juga termasuk temuan 3; B10 sudah ditangani sebelumnya.
- **Ditemukan dan diperbaiki saat implementasi:** 6 bug/celah tambahan, yaitu:
  - aturan multiselect memicu 500;
  - jawaban daftar ulang tidak divalidasi/dienkripsi;
  - ID akun duplikat bebas;
  - kuota dan cakupan pada koreksi hasil;
  - pembilang langkah konversi;
  - `useAction` yang menutup dialog saat galat.
- **Ditemukan oleh E2E browser dan diperbaiki:** 3 bug lagi:
  - PDF bukti pendaftaran HTTP 500 bila `first_submitted_at` kosong (data impor/migrasi);
  - label isian tidak terhubung ke input pada komponen bersama `Input`/`Select`/`Textarea`, sehingga pembaca layar tidak menyebut nama isian (mis. login portal);
  - `Alert` membungkus isi dengan `<p>`, sehingga daftar `<ul>` di dalamnya menjadi HTML tidak valid.
  
  Ditambah tombol "Bukti pendaftaran" di kepala halaman formulir terkirim dan cek kesiapan baru `submission_integrity`.
- **Ditemukan saat regresi melewati tengah malam WIB:** 2 bug zona waktu pada statistik dashboard (snapshot harian/tren salah hari, H+n salah di zona barat UTC), ditambah 1 test yang bergantung jam. Rinciannya di §9.5.
- **Keamanan dependensi:** `composer audit` menemukan >100 advisori pada paket runtime yang sudah terkunci sebelum putaran ini, termasuk satu kritis di `laravel/framework`. Paket diperbarui dalam major yang sama: 63 paket backend dan 5 paket frontend. Kini **0 advisori runtime** di kedua sisi; regresi diuji ulang (§8).
- **Belum dikerjakan:** domain bakat dan pencocokan prodi pada Asesmen Talenta. Rekomendasi prodi membutuhkan profil prodi per dimensi yang divalidasi ahli; membuat norma sendiri dilarang (lihat §10).
- **Diblokir pihak ketiga:** pengiriman WhatsApp/SMS sungguhan, PDDikti/Neo Feeder, TTE, CRM, backup/restore, uji beban staging.
- **Gerbang produksi:** 3 dari 8 lulus dengan bukti (sebelumnya 0). **Sistem belum siap produksi penuh.**

---

## 2. Daftar temuan audit

| # | Prio | Temuan |
|---|---|---|
| 1 | P0 | Dependensi composer (openspout) tidak terpasang di PHP 8.3; Google Sign-In ikut gagal (socialite tidak ada di vendor) |
| 2 | P0 | Prasyarat produksi (Turnstile, cron, SMTP) belum terverifikasi |
| 3 | P1 | B1: notifikasi in-app gagal di MySQL (UUID 36 karakter ke kolom ULID 26) |
| 4 | P1 | Pembayaran Xendit yang lunas setelah transaksi dibatalkan tidak tertangani |
| 5 | P1 | Seluruh test hanya SQLite; belum ada suite MySQL/CI |
| 6 | P2 | B2: `birth_date` bergeser/format salah |
| 7 | P2 | B3: kunci jawaban CBT tidak terlihat panitia |
| 8 | P2 | `visibility_rule` (field bersyarat) tidak diterapkan di portal; field tahap daftar ulang tidak tampil |
| 9 | P2 | Dashboard: statistik per jalur/prodi/perbandingan antarperiode tidak dirender |
| 10 | P2 | Tidak ada CRUD akun petugas PMB dari aplikasi |
| 11 | P2 | `NullVirusScanner` — tanpa antivirus |
| 12 | P2 | Soal CBT terikat satu jadwal, hanya pilihan ganda, tanpa impor |
| 13 | P2 | Tidak ada bukti pendaftaran PDF + QR |
| 14 | P2 | Tidak ada WhatsApp; SMS hanya ke log |
| 15 | P3 | B9: placeholder Cek Status tidak sesuai format nomor |
| 16 | P3 | Tidak ada polling status bayar, simpan otomatis, unggah kamera/drag-drop |
| 17 | P3 | `ResolvePublicTenant` tidak memeriksa modul admission |
| 18 | P3 | Lint: `key` hilang di `StagePages.tsx:47` |

---

## 3. Status sebelum dan sesudah perbaikan

| Temuan audit | Status awal | Perbaikan | Status akhir | Bukti |
|---|---|---|---|---|
| 1. Dependency PHP | Gagal | openspout `^4.33` + API v4 di `HrExportService`; `config.platform.php = 8.3.0`; lock diperbarui | ✅ Lulus | `composer check-platform-reqs --lock` semua success (PHP 8.3.32); `composer install --dry-run` → Nothing to install |
| 1b. Google Sign-In | Gagal | socialite v5.31.0 kini terpasang dari lock | ✅ Otomatis / ⏳ OAuth nyata | `GoogleSignInTest` (10) + `GoogleIdTokenVerifierTest` lulus |
| 2. Prasyarat produksi | Belum terverifikasi | `SystemReadiness` + `php artisan pmb:readiness [--university=]` + halaman Operasional Sistem: CAPTCHA, SMTP, heartbeat cron, outbox, storage, antivirus, Xendit, SMS/WA, kanal HP, modul admission, integritas data formulir terkirim | ⏳ Alat siap, verifikasi staging menunggu | `OperationsReadinessTest`; exit code 1 bila ada `fail` |
| 3. Notifikasi MySQL (B1) | Gagal | `HasUlidId` pada `PmbMessageNotification` | ✅ Lulus | `OperationsReadinessTest` "B1: notifikasi in-app … ULID 26 karakter" lulus di SQLite dan MySQL 9.7.1; job CI `pmb-mysql` |
| 4. Pembayaran terlambat | Risiko | Status `LatePayment`; callback ke transaksi tertutup dicatat sebagai item rekonsiliasi; polling pembatalan gateway di `pmb:tick`; antrean "Pembayaran terlambat" dengan resolusi terapkan ke tagihan / ajukan refund; race `createTransaction` diperbaiki | ✅ Lulus | `PaymentCallbackMatrixTest` |
| 5. MySQL test | Belum ada | Guard `tests/TestCase.php` (menolak DB non-test); `MySqlConcurrencyTest`; job CI `pmb-mysql` (MySQL 8.0); `SequenceGenerator` upsert atomik | ✅ Lulus lokal / ⏳ CI belum jalan | MySQL 9.7.1 lokal: suite Admission + UserManagement 144 lulus, 0 gagal, 0 dilewati, 1230 asersi, 316 dtk, exit 0, termasuk 3 test khusus MySQL yang dilewati di SQLite |
| 6. B2 birth_date | Bug | Cast `date:Y-m-d` + potong di `ProfileManagers` | ✅ | `SubmissionProofAndFixesTest` |
| 7. B3 kunci CBT | Bug | `makeVisible('correct_option')` hanya di endpoint panitia; audit pakai sidik HMAC, bukan kunci | ✅ | `SubmissionProofAndFixesTest` (B3) |
| 8. Field bersyarat | Tidak diterapkan | Evaluator TS = port semantik PHP (`formRules.ts`); `rule_context` dari server; field tahap `re_registration` ditampilkan, divalidasi, dienkripsi, dan wajib saat kirim; bug multiselect 500 diperbaiki | ✅ | `ConditionalFieldsTest`, `FormRuleParityTest` (54 kasus fixture, sama di PHP & TS) |
| 9. Dashboard | Tidak dirender | Filter periode/jalur/fakultas/prodi; daftar batang per jalur/prodi/gelombang; perbandingan ≤5 periode (garis + tabel) | ✅ | `DashboardDistributionTest`; E2E `dashboard` |
| 10. Akun petugas | Tidak ada | `StaffAccountService` + menu Akun Petugas: buat/undang, ubah peran & cakupan, bekukan/aktifkan, cabut akses, reset; anti-eskalasi; audit | ✅ | `StaffAccountTest` (6); E2E `akun-petugas` |
| 11. Antivirus | `NullVirusScanner` | `ClamAvScanner` (clamd INSTREAM) khusus berkas PMB; tidak tersedia → tertahan `scanning` + `DocumentScanHandler` pindai ulang; cek kesiapan PING | ✅ kode / ⏳ clamd nyata | `ClamAvScannerTest` (4) — clamd **tiruan** |
| 12. CBT | Terbatas | Impor CSV/XLSX (semua-atau-tidak, galat per baris, sel multibaris), salin bank soal dari jadwal lain, templat CSV | ⚠️ Sebagian | `CbtQuestionBankTest` (3). Tipe selain pilihan ganda belum (§10) |
| 13. Bukti pendaftaran | Tidak ada | PDF + QR verifikasi publik saat kirim formulir; unduh di portal (kepala halaman + langkah terakhir) & admin; terbit ulang; tahan data tanpa `first_submitted_at` | ✅ | `SubmissionProofAndFixesTest` (2 skenario bukti, termasuk regresi HTTP 500); E2E `portal-bukti` mengunduh PDF asli (`%PDF-`, 883 KB) |
| 14. WhatsApp/SMS | Hanya log | `WhatsAppCloudGateway` (teks/templat), `PhoneMessageRouter` (sms / whatsapp / whatsapp_fallback_sms), OTP ikut setelan tenant, cek kesiapan | ✅ kode / ⛔ kirim nyata | `PhoneMessagingTest` (6) dengan `Http::fake` |
| 15. B9 placeholder | Bug | Contoh nomor dari server sesuai format sebenarnya | ✅ | `SubmissionProofAndFixesTest` |
| 16. Portal UX | Tidak ada | Polling status bayar (10 dtk, tab aktif, ≤30 mnt); simpan otomatis langkah pendukung; peringatan perubahan belum disimpan; unggah drag-drop & kamera | ✅ | tsc + lint; E2E portal. Identitas sengaja tidak autosave (NIK setengah diketik memicu deteksi duplikat) |
| 17. Modul admission | Tidak dicek | `AdmissionModuleGate`; 404 `PMB_MODULE_DISABLED`; mode ketat `PMB_REQUIRE_MODULE_ENABLED` | ✅ | `PublicTenantModuleTest` (2) |
| 18. Lint | 2 jsx-key | `key` pada elemen array | ✅ | oxlint: 27 → 25 peringatan, 0 galat, `jsx-key` 0 |
| UI browser UAT | Belum ada | Smoke E2E Playwright pada salinan SQLite lokal | ✅ smoke / ⏳ UAT panitia | Playwright 10/10 langkah, 6 kali berturut-turut (terakhir pada kode final: dependensi baru + perbaikan zona waktu). Menemukan 3 bug (§9.4) yang kini diperbaiki. Bukan pengganti UAT panitia |

Bug lama manual-book 61:

| Bug | Status awal | Perbaikan | Status akhir | Bukti |
|---|---|---|---|---|
| B4 refund minta ID transaksi | Bug | Pemilih transaksi sukses (cari no. pendaftaran/nama/tagihan/referensi) + tombol "Ajukan refund" pada baris transaksi | ✅ | `LegacyBugFixesTest` B4; E2E `keuangan-refund-picker` |
| B5 L/TL tampil `0.00` | Bug | `normalized = null` → tampil L/TL | ✅ | tsc; kode `SelectionPages` |
| B6 "(cicilan 1) (cicilan 1)" | Bug | `installmentLabel` tidak menggandakan akhiran | ✅ | tsc |
| B7 langkah `5/4` | Bug | Server kirim `steps_done/steps_total` dari langkah baku | ✅ | `LegacyBugFixesTest` B7 |
| B8 kode mentah | Bug | `CodeLabels` (server: syarat `unmet`, target perbaikan, nama dokumen tenant) + `codeLabel` (gender, agama, sumber info, alasan gagal, jenis duplikat, kode refund) | ✅ | `LegacyBugFixesTest` B8; E2E `detail-pendaftar` |
| B11 dialog minta ID teknis | Bug | Pindah sesi → pilih sesi sejadwal; Koreksi hasil → cari pendaftar + pilih kuota sah; Indikasi duplikat → pilih salah satu akun | ✅ | `LegacyBugFixesTest` B11 (2) |

---

## 4. File yang diubah

120 berkas: 80 diubah, 40 baru. `frontend/dist` **tidak** diubah. Tidak ada berkas migrasi.

**Backend — `app/Modules/Admission`:**

- **Baru:**
  - `Services/Staff/StaffAccountService.php`, `Controllers/Admin/StaffAccountController.php`
  - `Support/AdmissionModuleGate.php`, `Support/CodeLabels.php`, `Support/TabularFile.php`, `Support/ClamAvScanner.php`
  - `Channels/WhatsAppCloudGateway.php`, `Channels/PhoneMessageRouter.php`
  - `Outbox/Handlers/DocumentScanHandler.php`, `Exceptions/ScannerUnavailableException.php`
  - layanan & view bukti pendaftaran (`Views/pdf/submission-proof.blade.php`), `SystemReadiness` (termasuk cek `submission_integrity`), `PmbReadinessCommand`
- **Diubah:**
  - Controller: Admin `Application`, `Announcement`, `Exam`, `Finance`, `ReRegistration`, `Verification`; Applicant `Application`, `ReRegistration`, `Result`; `PublicSite`
  - Layanan: `ApplicationService`, `ReRegistrationService`, `VerificationService`, `DecisionService`, `CbtService`, `PaymentService`, `ReconciliationService`, `WebhookService`, `ReportService`
  - Pendukung: `FormRuleEvaluator`, `PmbPermission`, `SequenceGenerator`, `PmbFileStorage`, `InvalidTransitionException`
  - Enum: `TransactionStatus`, `ReconciliationResult`, `ReconciliationResolution`
  - Model: `ApplicantProfile`, `ApplicantGuardian`, `AccountRecoveryRequest`
  - Lain-lain: `PmbMessageNotification`, `NotifyApplicantHandler`, `PmbTickCommand`, `ResolvePublicTenant`, `AdmissionServiceProvider`, `Routes/api.php`

**Backend — luar modul:**

- `config/pmb.php`
- `composer.json` (openspout, platform PHP 8.3), `composer.lock` (dependensi + pembaruan keamanan dalam major yang sama)
- `frontend/package-lock.json`: pembaruan keamanan axios, react-router, zod, follow-redirects
- `HumanResource/Services/HrExportService.php`: API openspout v4
- `UserManagement/.../RolePermissionSeeder.php`, `OrganizationalRoleSeeder.php`: izin `pmb_staff`
- `tests/TestCase.php`: guard database
- `Academic/Tests/Feature/ExamAttemptReportTest.php`: bekukan jam (test tidak stabil, §9.6)
- `.github/workflows/tests.yml`: job `pmb-mysql`
- `.env.example`

**Frontend — `frontend/src`:**

- **Baru:**
  - `pmb/lib/formRules.ts`
  - `pmb/components/DynamicField.tsx`, `useAutosave.ts`, `SearchPicker.tsx`
  - `pmb/pages/admin/OperationsPages.tsx`
  - `scripts/check-form-rules.ts`
- **Diubah:**
  - Halaman admin: `ApplicationPages`, `DashboardPage`, `ExamPages`, `FinancePage`, `OutcomePages`, `SelectionPages`, `TemplatePages`, `VerificationPage`
  - Portal & auth: `ApplicationPage`, `StagePages`, `CheckPages`, `AuthPages`
  - Komponen PMB: `DocumentsPanel`, `InvoicePanel`, `ProfileManagers`, `useAction`
  - Pustaka & API: `lib/labels.ts`, `api/*`
  - Rute & navigasi: `routes.ts`, `AdminRoutes.tsx`, `PmbRoutes.tsx`, `adminNav.ts`
  - Komponen bersama (kompatibel mundur):
    - `components/ui/Select.tsx`: opsi `disabled`; label terhubung lewat `useId()` bila tanpa `id`/`name`
    - `components/ui/Input.tsx`, `Textarea.tsx`: label terhubung lewat `useId()` bila tanpa `id`/`name`
    - `components/ui/Alert.tsx`: isi dibungkus `<div>`, bukan `<p>`

**Dokumen:**

- `docs/manual-book/pmb/22-template-formulir.md`, `MANUAL-BOOK-PMB-PENYELENGGARA.md`: contoh aturan field bersyarat
- Laporan ini dan checklist produksi
- `tests/load/pmb-public-smoke.js`

---

## 5. Migration yang dibuat

**Tidak ada.** Seluruh perbaikan muat di skema yang ada:

- Nilai enum baru (`late_payment`, `applied_to_invoice`, dll.) disimpan di kolom `string(30)`, bukan ENUM basis data.
- Izin `pmb_staff.*` ditanam lewat seeder yang idempoten (lihat checklist §2, termasuk peringatan `sync()` pada peran sistem).
- Bank soal lintas jadwal memakai **salinan** soal, bukan tabel bank baru.

Konsekuensinya, tidak ada migrasi destruktif dan tidak ada perubahan data pengguna.

---

## 6. Test yang ditambahkan

| Berkas | Isi |
|---|---|
| `Feature/OperationsReadinessTest` | B1 (ULID), endpoint & perintah kesiapan, outbox, retry, cek `submission_integrity` (hanya membaca) |
| `Feature/PaymentCallbackMatrixTest` | Matriks callback Xendit: tanda tangan, replay, pembatalan, pembayaran terlambat |
| `Feature/MySqlConcurrencyTest` | Sequence & transaksi paralel (hanya MySQL; dilewati di SQLite) |
| `Feature/SubmissionProofAndFixesTest` | Bukti pendaftaran PDF+QR, regresi PDF tanpa `first_submitted_at` (gagal di templat lama, lulus kini), B2, B3, B9 |
| `Feature/ConditionalFieldsTest` | Field bersyarat tahap formulir & daftar ulang |
| `Unit/FormRuleParityTest` + `Fixtures/form-rules.json` | 54 kasus aturan; dijalankan juga oleh `frontend/scripts/check-form-rules.ts` |
| `Feature/StaffAccountTest` | 6 skenario akun petugas & anti-eskalasi |
| `Feature/PublicTenantModuleTest` | Gerbang modul admission |
| `Feature/DashboardDistributionTest` | Distribusi & cakupan prodi dashboard; perbandingan H+n dengan waktu dibekukan; batas tengah malam di WIB dan zona barat UTC |
| `Feature/LegacyBugFixesTest` | B4, B7, B8, B11 (duplikat & koreksi hasil) |
| `Feature/CbtQuestionBankTest` | Impor CSV/XLSX, salin bank soal |
| `Feature/PhoneMessagingTest` | WhatsApp Cloud API, router, cadangan SMS, kesiapan |
| `Feature/ClamAvScannerTest` + `Fixtures/fake-clamd.php` | Protokol INSTREAM, tidak tersedia ≠ bersih, pindai ulang outbox |

---

## 7. Test yang dijalankan

```bash
# Seluruh suite backend, SQLite in-memory
PAO_DISABLE=1 php artisan test

# Suite PMB + UserManagement terhadap MySQL 9.7.1 lokal terisolasi (port 3407)
scratchpad/mysqltest.sh app/Modules/Admission/Tests app/Modules/UserManagement/Tests

# Frontend
cd frontend && npx tsc --noEmit -p tsconfig.app.json
npx oxlint -c .oxlintrc.json src              # dibandingkan dengan salinan HEAD (git archive)
node --experimental-strip-types scripts/check-form-rules.ts

# Gaya PHP, hanya berkas yang berubah
./vendor/bin/pint --test <berkas berubah>

# Dependensi & keamanan dependensi
composer check-platform-reqs --lock && composer install --dry-run
composer audit --locked [--no-dev]
cd frontend && npm audit --omit=dev

# E2E browser: Playwright terhadap salinan SQLite lokal
# (APP_ENV=mobilelocal, DB_DATABASE=<salinan>, artisan serve :8010, vite :5199)
```

---

## 8. Hasil test

Semua angka di bawah berasal dari run pada 19–20 Desember 2026, di mesin lokal, terhadap basis data uji terisolasi.

**Backend:**

| Run | Hasil |
|---|---|
| Seluruh suite SQLite, sebelum pembaruan dependensi | 536 lulus, 3 dilewati (khusus MySQL), 4993 asersi, 509 dtk, exit 0 |
| Seluruh suite SQLite, setelah pembaruan dependensi, run pertama (00:0x WIB) | 535 lulus, **1 gagal**, 3 dilewati. Yang gagal: `DashboardDistributionTest` perbandingan H+n, karena test bergantung jam (gagal 00:00–00:59 WIB), **bukan** regresi pembaruan. Penyelidikan menemukan 2 bug zona waktu (§9.5) |
| Seluruh suite SQLite, **final** (dependensi baru + perbaikan zona waktu) | **538 lulus, 0 gagal, 3 dilewati** (khusus MySQL), 5003 asersi, 426 dtk, exit 0 |
| Suite Admission + UserManagement di MySQL 9.7.1, sebelum pembaruan | 142 lulus, 0 dilewati, 1220 asersi, 337 dtk, exit 0 |
| Suite yang sama di MySQL, setelah pembaruan, run pertama | 141 lulus, **1 gagal**: test yang sama, sebab yang sama |
| Suite yang sama di MySQL, **final** | 144 lulus, 0 gagal, 0 dilewati, 1230 asersi, 316 dtk, exit 0 |
| Regresi bukti PDF tanpa `first_submitted_at` | **Gagal** (HTTP 500) pada templat lama; **lulus** setelah perbaikan |
| Pint `--test` pada berkas PHP yang berubah | Lulus. Versi Pint tidak ikut diperbarui, jadi aturan gaya sama |

**Frontend:**

| Pemeriksaan | Hasil |
|---|---|
| `tsc --noEmit -p tsconfig.app.json` | Bersih, juga setelah pembaruan axios/react-router/zod |
| oxlint | HEAD 27 peringatan → kini 25, 0 galat. Satu-satunya selisih: `jsx-key` 2 → 0; tidak ada peringatan baru |
| Paritas aturan field (PHP ↔ TS) | OK, 54 kasus |

**Dependensi & keamanan:**

| Pemeriksaan | Sebelum | Sesudah |
|---|---|---|
| `composer check-platform-reqs --lock` (PHP 8.3) | Gagal (openspout, socialite) | Semua success |
| `composer audit --no-dev` (paket runtime) | >100 advisori pada 19 paket. Termasuk kritis `laravel/framework` (auth bypass guard `token`; aplikasi memakai Sanctum/session) dan "Temporary signed URL expiration bypass" (relevan: berkas PMB memakai URL bertanda tangan) | **0 advisori** |
| `composer audit` termasuk dev | — | 5 advisori pada alat dev `laravel/boost`, `laravel/mcp`, `laravel/pint`; tidak ikut ke server (`--no-dev`) |
| `npm audit --omit=dev` | 5 high (axios, follow-redirects, react-router, react-router-dom, zod) | **0** |

Pembaruan backend: 63 paket minor/patch dalam major yang sama, antara lain `laravel/framework` 13.20.0 → 13.48.0, symfony 7.4.14 → 7.4.27, guzzle 7.14.2 → 7.19.1, carbon 3.13.1 → 3.16.0, commonmark 2.8.3 → 2.10.15, predis 3.5.1 → 3.8.2, phpdotenv 5.6.4 → 5.8.1. Major guzzle 8 / psr7 3 / brick-math 1.0 sengaja **tidak** diambil. `composer.json` tidak berubah. Kait `post-update-cmd` `boost:update` gagal karena Boost belum pernah di-`boost:install` di repo ini; itu alat dev, bukan regresi. Frontend: hanya `package-lock.json` berubah (axios 1.22.0, react-router(-dom) 7.18.8, zod 4.6.7, follow-redirects 1.16.3). `frontend/dist` tidak dibangun ulang; deploy wajib `npm ci && npm run build` (checklist §2).

**E2E browser** (Playwright Chromium, salinan SQLite lokal, data UAJ):

| Langkah | Yang diperiksa | Hasil |
|---|---|---|
| dashboard | Filter, distribusi per jalur/prodi/gelombang, perbandingan antarperiode tampil | ✅ |
| akun-petugas | Dialog tambah petugas; 5 role, 3 yang tidak dapat diberikan dinonaktifkan, sisanya dapat dipilih | ✅ |
| operasional | Tabel kesiapan memuat cek `phone_channel` dan `virus_scanner` | ✅ |
| detail-pendaftar | Label kode diterjemahkan (B8); tombol bukti pendaftaran admin ada | ✅ |
| verifikasi-duplikat | Tab indikasi duplikat terbuka | ✅ |
| ujian-jadwal | Halaman ujian termuat | ✅ |
| keuangan-refund-picker | Pemilih transaksi sukses, tanpa isian ID mentah (B4) | ✅ |
| keuangan-terlambat | Tab pembayaran terlambat terbuka | ✅ |
| portal-login | Login pendaftar lewat label isian (sekaligus cek aksesibilitas label) | ✅ |
| portal-bukti | Tombol kepala halaman → API → PDF asli (`%PDF-`, 883 KB); tombol di langkah terakhir tetap ada | ✅ |

Kronologi E2E: run pertama 8/10. Login portal gagal karena label tidak terhubung; bukti pendaftaran gagal karena HTTP 500. Setelah perbaikan, 10/10 sebanyak 6 kali berturut-turut, yang terakhir pada kode final. Sebelum rangkaian itu, satu run sempat gagal karena *timeout* jaringan sesaat dari server dev berutas tunggal; run ulang lulus tanpa perubahan kode. Tidak ada galat konsol atau respons HTTP ≥ 400 pada run yang lulus.

**Kesiapan pada salinan E2E** (`pmb:readiness`, hanya membaca): 8 ok, 9 warn, 1 fail. Fail = scheduler, karena tidak ada cron di lingkungan uji; ini memang diharapkan. Warn antara lain `virus_scanner` (Null) dan `submission_integrity` (10 formulir demo tanpa `first_submitted_at`).

---

## 9. Bug yang terselesaikan

1. Seluruh temuan audit pada §3, kecuali bagian temuan 12 yang tercatat sebagai sisa.
2. B2–B9 dan B11, ditambah B1 lewat temuan 3.
3. **Baru ditemukan dan diperbaiki saat implementasi:**
   - `FormRuleEvaluator`: jawaban multiselect memicu "Array to string conversion" (HTTP 500 pada kelengkapan). Kini `eq`/`neq` berarti memuat/tidak memuat, dan `in`/`not_in` berarti beririsan/tidak.
   - Daftar ulang: jawaban isian tambahan dulu disimpan mentah, tanpa validasi tipe/opsi, dan field sensitif tidak dienkripsi.
   - Indikasi duplikat: `secondary_account_id` bebas, sehingga akun pendaftar yang tidak terkait dapat dinonaktifkan. Kini dibatasi ke dua akun pada indikasi.
   - Koreksi hasil:
     - kuota dari periode/jalur lain dulu diterima;
     - usulan untuk aplikasi yang tidak diajukan diabaikan diam-diam;
     - petugas ber-cakupan prodi dapat mengoreksi prodi lain;
     - ID yang tidak ada diabaikan.
   - Langkah konversi: `user_linked` ikut terhitung (sumber B7).
   - Dialog koreksi hasil baru: tertutup walaupun pengajuan gagal. `useAction.run` mengembalikan `undefined` saat galat, jadi keberhasilan kini ditandai nilai kembali `true`.
4. **Ditemukan oleh E2E browser dan diperbaiki:**
   - **PDF bukti pendaftaran HTTP 500.** Templat memanggil `optional(null)->timezone()->format()`; `optional()` tidak berantai, jadi `format()` dipanggil pada `null` saat `first_submitted_at` kosong. Kini memakai `first_submitted_at ?? submitted_at`, dan "—" bila keduanya kosong. Data verifikasi QR memakai cadangan yang sama.
   - **Label tidak terhubung ke input.** `Input`, `Select`, dan `Textarea` bersama hanya mengisi `htmlFor` bila pemanggil memberi `id`/`name`; banyak formulir (login portal, pemulihan akun, dll.) tidak memberinya. Kini memakai `useId()` sebagai cadangan, sedangkan pemanggil yang sudah memberi `id`/`name` tidak berubah.
   - **HTML tidak valid di `Alert`.** Isi dibungkus `<p>`, padahal pemanggil mengisi `<ul>`/`<p>` (mis. "Belum lengkap" di portal), sehingga React memperingatkan "`<ul>` cannot be a descendant of `<p>`". Kini `<div>`; tampilan tetap karena margin `<p>` sudah direset Tailwind.
   - **Bukti pendaftaran sulit ditemukan.** Halaman formulir selalu dibuka di langkah "Data diri", sedangkan tombol bukti hanya ada di langkah terakhir. Kini ada juga di kepala halaman untuk formulir yang sudah terkirim.
   - **Cek kesiapan `submission_integrity`** (hanya membaca). Data E2E (formulir demo seluler) berstatus terkirim tanpa `first_submitted_at`. Akibatnya dasbor menghitung "Formulir terkirim 0" padahal 10 terverifikasi, dan `PeriodService` menganggap gelombang belum punya kiriman sehingga konfigurasinya tetap bisa diubah. Alur aplikasi selalu mengisi kolom ini (`ApplicationService::submit`), jadi risikonya ada pada data impor/migrasi. Cek baru memberi WARN beserta jumlahnya tanpa mengubah data; pada salinan E2E hasilnya "10 formulir terkirim tanpa tanggal kirim pertama".

5. **Ditemukan karena suite berjalan melewati tengah malam WIB:**
   - **Snapshot statistik harian salah hari** (`ReportService::snapshotDaily`, sudah ada sejak sebelum putaran ini). Batas "akhir hari" dihitung dalam zona universitas, tetapi Laravel mengikat Carbon ke query **tanpa** konversi ke zona penyimpanan (UTC). Akibatnya angka hari H di WIB ikut memuat kejadian 00:00–07:00 WIB hari berikutnya, sedangkan di zona barat UTC jam terakhir hari itu hilang. Pola yang sama ada di grafik tren 30 hari dan filter tanggal `from`/`to` dashboard. Kini batas dikonversi ke zona penyimpanan lewat helper `stored()`, dan snapshot memakai tanggal kalender zona universitas.
   - **Hari relatif H+n pada perbandingan antarperiode** mencampur tengah malam lokal dengan tengah malam UTC. Hasilnya benar di WIB/WITA/WIT hanya karena pembulatan, dan salah di zona barat UTC. Kini dihitung sebagai selisih tanggal kalender murni.
   - **Test bergantung jam.** `DashboardDistributionTest` membuka gelombang "1 jam lalu", sehingga gagal bila dijalankan 00:00–00:59 WIB. Saat itu jawaban kode (H+1) justru benar. Waktu kini dibekukan, ditambah test batas tengah malam untuk WIB dan `America/New_York`. Kasus zona barat **gagal pada kode lama** dan lulus kini.

6. **Test tidak stabil di modul Akademik** (di luar PMB; tidak ada kode Akademik yang diubah). `ExamAttemptReportTest` memakai `travel()` tanpa membekukan jam. Jam terus berdetak di antara request, sehingga durasi 2+1+2+5 menit kadang terbaca 601 detik: 1 dari 10 run gagal. Kini `freezeSecond()`: 10/10 run lulus (11 test pada 2 berkas). Ini hanya perbaikan test; perilaku aplikasi tidak berubah.

---

## 10. Bug & kekurangan yang masih ada

| Butir | Dampak | Rencana / alasan |
|---|---|---|
| Domain bakat & pencocokan prodi (Asesmen Talenta) | Fitur roadmap Tahap 3 belum ada | Butuh profil prodi per dimensi RIASEC dan, untuk bakat, instrumen beserta norma yang **divalidasi ahli**. Rancangan yang diusulkan: profil prodi dapat dikonfigurasi, berstatus draf → disahkan (approval), kemiripan kosinus, dan label "indikatif" bagi pendaftar. Tidak dibangun sebelum pemilik konten ditetapkan, agar tidak ada norma karangan. |
| CBT: tipe selain pilihan ganda | Esai/isian singkat belum ada | Butuh kolom tipe soal dan penilaian manual: migrasi aditif dan alur penilai. Benar/salah sudah dapat ditulis sebagai pilihan ganda 2 opsi. |
| Form soal CBT manual masih meminta opsi dalam JSON | UX panitia | Impor CSV/XLSX dan templat tersedia sebagai jalan utama; editor opsi visual menyusul. |
| Berkas yang ditolak pemindaian **tertunda** | Status dokumen tetap "Diunggah"; berkas tidak dapat diakses dan tidak dihitung lengkap | Verifikator melihat status pemindaian `rejected` pada versi lalu meminta perbaikan. Transisi otomatis ke "perlu perbaikan" belum ada. |
| Setelan tenant `pmb.otp_channel=whatsapp` tanpa WhatsApp aktif | OTP gagal (tercatat di outbox), tidak diam-diam lewat SMS | Pemeriksaan kesiapan baru menilai konfigurasi global, belum setelan per tenant. |
| Advisori pada alat dev `laravel/boost`, `laravel/mcp`, `laravel/pint` | Hanya mesin pengembang/CI; tidak terpasang di server (`--no-dev`) | Pembaruannya lintas major (mcp 0.8 → 1.x) dan dapat mengubah aturan gaya Pint, jadi sengaja dipisah. Jadwalkan sebagai pekerjaan perawatan sendiri. |
| Kait composer `boost:update` gagal | `composer update` berakhir dengan pesan galat kait, sementara lock dan vendor tetap benar | Boost belum pernah di-`boost:install`. Jalankan `boost:install` atau hapus kait dari `composer.json` (keputusan tim). |
| 25 peringatan oxlint `only-export-components` | Hanya fast-refresh saat dev | Ada sejak sebelum putaran ini; tidak ada peringatan baru. |
| Tidak ada runner unit test UI | Komponen React hanya diuji lewat tsc, lint, dan E2E | Dapat ditambah Vitest + Testing Library. |
| Unduhan portal memakai `window.open` setelah `await` (kuitansi, kartu ujian, surat, bukti pendaftaran/registrasi) | Pemblokir pop-up Safari iOS dapat menahan tab baru bila respons API lambat | Tidak dapat diverifikasi tanpa perangkat iOS nyata; masuk skenario UAT perangkat. Bila terbukti, ganti dengan membuka tab kosong secara sinkron lalu mengisi URL-nya. |
| Data formulir terkirim tanpa `first_submitted_at` (bila ada di produksi) | Dasbor kurang hitung; konfigurasi gelombang tidak terkunci | Jalankan `pmb:readiness`. Bila `submission_integrity` WARN, isi `first_submitted_at` dari `submitted_at`. Ini **penulisan data produksi**, jadi wajib dengan persetujuan dan backup. |

---

## 11. Integrasi yang belum dapat diverifikasi

Lihat tabel lengkap di [checklist §4](PMB-PRODUCTION-READINESS.md#4-integrasi-eksternal--status-verifikasi). Ringkasnya:

- **Kode ada, uji nyata menunggu kredensial atau server:** Turnstile, SMTP, Xendit, Google OAuth, ClamAV.
- **Diblokir kontrak atau spesifikasi:** WhatsApp Cloud API, penyedia SMS, PDDikti/Neo Feeder, TTE, CRM.
- **Tidak ada pesan, pembayaran, atau pemindaian sungguhan yang dinyatakan berhasil** dalam laporan ini.

---

## 12. Gerbang kesiapan produksi

| No | Gerbang | Audit | Sekarang |
|---|---|---|---|
| 1 | Dependensi PHP lengkap | Gagal | ✅ Lulus |
| 2 | Notifikasi in-app di MySQL | Gagal | ✅ Lulus |
| 3 | CAPTCHA Turnstile | Belum terverifikasi | ⏳ Kode & cek siap; kunci staging |
| 4 | Cron `schedule:run` | Belum terverifikasi | ⏳ Heartbeat & cek siap; crontab server |
| 5 | SMTP | Belum terverifikasi | ⏳ Cek siap; kredensial |
| 6 | Suite PMB di MySQL | Belum dilakukan | ✅ Lulus lokal (144/144); CI siap, belum jalan |
| 7 | UAT UI oleh panitia | Belum dilakukan | ⏳ Smoke E2E 10/10; UAT belum |
| 8 | Backup & uji restore | Belum terverifikasi | ⛔ Penyedia hosting |

---

## 13. Progres implementasi

- **Temuan audit:** 17 dari 18 selesai penuh di kode; temuan 12 selesai sebagian.
- **Bug lama:** B1–B11 selesai (B10 sebelumnya).
- **Roadmap:**
  - Tahap 1: 5 dari 5 dikerjakan. Prioritas 3 masih butuh verifikasi staging.
  - Tahap 2: 4 dari 5 dikerjakan. Prioritas 10, UAT, menunggu staging.
  - Tahap 3: 5 dari 6 dikerjakan. Prioritas 16, domain bakat dan pencocokan, belum dikerjakan.
  - Tahap 4:
    - Prioritas 17 (antivirus) dan 21 (modul admission + lint): selesai.
    - Prioritas 18 (uji beban): skrip siap, belum dijalankan.
    - Prioritas 19 (backup/restore): diblokir.
    - Prioritas 20 (integrasi): diblokir.

---

## 14. Progres pengujian

| Lapisan | Status | Catatan |
|---|---|---|
| Unit & feature backend (SQLite) | ✅ 538 lulus / 3 dilewati / 0 gagal | Seluruh modul, bukan hanya PMB; kode final |
| Suite PMB di MySQL | ✅ 144 lulus / 0 dilewati / 0 gagal | MySQL 9.7.1 lokal. CI `pmb-mysql` (MySQL 8.0) belum pernah jalan karena belum di-push |
| Regresi setelah pembaruan dependensi | ✅ SQLite 538/0 gagal, MySQL 144/0 gagal, E2E 10/10 | SQLite + MySQL + E2E |
| Statis frontend (tsc, oxlint, paritas) | ✅ | 0 galat |
| E2E browser smoke | ✅ 10/10 | Chromium desktop + viewport ponsel untuk portal |
| Keamanan otomatis | ✅ | Matriks callback Xendit (tanda tangan, replay, pembatalan, terlambat); anti-eskalasi akun petugas; cakupan prodi pada koreksi hasil & duplikat; HMAC bukti; tidak ada rahasia bocor di kesiapan; audit dependensi runtime 0 |
| Uji integrasi nyata (Turnstile, SMTP, Xendit sandbox, Google OAuth, ClamAV, WhatsApp/SMS) | ⛔/⏳ | Menunggu kredensial atau server; hanya diuji dengan tiruan |
| UAT panitia | ⏳ | Belum. Perlu staging MySQL, data uji, dan skenario per peran, termasuk perangkat iOS untuk unduhan PDF |
| Uji beban | ⏳ | Skrip k6 siap (`tests/load/pmb-public-smoke.js`, hanya staging); belum dijalankan |
| Backup & restore | ⛔ | Penyedia hosting |
| Unit test komponen React | — | Tidak ada runner (Vitest) di proyek |

---

## 15. Progres kesiapan operasional

- **Alat operasional siap:**
  - `php artisan pmb:readiness` dan halaman **Operasional Sistem**: kesiapan, antrean outbox, retry event gagal.
  - Heartbeat `pmb:tick`.
  - Polling pembatalan gateway.
  - Antrean pembayaran terlambat.
  - Antivirus dengan pemindaian ulang.
  - Kanal HP yang dapat dipilih.
  - Gerbang modul per universitas.
- **Langkah deploy terdokumentasi** (checklist §2): termasuk seeder izin dan peringatan `sync()`.
- **Dependensi bebas advisori runtime** (composer dan npm). Deploy harus `composer install --no-dev` dari lock baru dan membangun ulang frontend.
- **Cek integritas data** `submission_integrity` untuk data impor/migrasi (hanya membaca).
- **Belum:** verifikasi staging (Turnstile, SMTP, cron, Xendit sandbox, ClamAV), UAT panitia, backup/restore, uji beban.
- **Posisi:**
  - Layak untuk UAT di staging MySQL, lalu pilot terbatas (satu jalur atau gelombang kecil, transfer manual/loket) setelah gerbang 3–5 dibuktikan.
  - **Belum layak operasional penuh.**
