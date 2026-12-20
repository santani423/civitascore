# 00 — Audit Codebase

**Tanggal audit:** 20 Desember 2026 · **Cabang:** `main` · **Metode:** pembacaan langsung kode, migration, route, dan test. Nama file, tabel, dan route di bawah ini ada di repository. Tidak ada yang dikarang.

## 1. Platform

| Aspek | Temuan |
|---|---|
| Backend | Laravel 13 (PHP 8.3), Sanctum untuk token API, Socialite |
| Struktur | Modul domain di `app/Modules/*` (namespace `Modules\`). `ModuleServiceProvider` memuat migration modul dan `Routes/api.php` di prefix `api/v1` dengan middleware `tenant.resolve`. Provider modul didaftarkan di `bootstrap/providers.php`. |
| Modul existing | Academic, Admission (PMB), Alumni, Announcement, ApprovalWorkflow, AuditLog, Auth, Dashboard, FileManagement, Finance (KEU), HumanResource, Internship, Library, Notification, Report, Scholarship, SystemSetting, Tenancy, Thesis, UserManagement |
| Multi-tenant | `TenantContext` (singleton) menyimpan universitas aktif. Trait `TenantScoped` memfilter query per `university_id` dan mengisinya otomatis saat create. Header `X-University-ID` dari frontend. |
| RBAC | Model `Permission` dan `RolePermission` (`app/Modules/UserManagement/Models`). Slug `resource.action` di-seed oleh `RolePermissionSeeder::PERMISSION_MAP`, diberikan per role di `OrganizationalRoleSeeder::ROLE_PERMISSIONS`. Route memakai middleware `permission:a,b` (OR). |
| Audit | `AuditLogService::recordAction` (modul AuditLog) |
| Respons API | `App\Support\Http\ApiResponse::success/error`; `ConflictException(message, errorCode)` dirender sebagai 409 dengan `errors.code` |
| Antrean | `config/queue.php` default `database`. Test memakai `sync`. |
| Penjadwal | `routes/console.php` (`hr:daily-maintenance`, `keu:daily`, `keu:recheck-payments`). Modul dapat menambah jadwal lewat service provider. |
| Cache | default `database`. Lihat catatan serialisasi Collection pada cache Redis di memori tim. |
| Frontend | React 19 + Vite + TypeScript. `apiClient` (axios) di `src/services/api.ts`. Komponen UI di `src/components/ui`. Pola modul di `src/keu/*` dan `src/pmb/*`. Rute di `src/App.tsx` (`APP_ROUTES`). Menu di `src/constants/nav.ts`. Izin rute di `src/routes/routePermissions.ts` diturunkan dari menu. |
| Test | Pest. `tests/Pest.php` memasang RefreshDatabase untuk `app/Modules/*/Tests`. `phpunit.xml` mendaftarkan direktori test modul. SQLite in-memory. Helper `tests/Helpers/StudentPortal.php`. |
| Build | `frontend/dist` ikut dilacak git (hasil `npm run build` adalah perubahan repo). |

## 2. Integrasi pihak ketiga yang sudah ada

Tidak ada satu pun yang menyentuh sistem pendidikan nasional.

| Integrasi | Lokasi |
|---|---|
| Xendit (pembayaran PMB) | `app/Modules/Admission/Payments/XenditGateway.php`, `PaymentGatewayManager.php`, `app/Http/Controllers/XenditWebhookController.php`, `Services/Payment/WebhookService.php` |
| Google Sign-In | `app/Modules/Admission/Contracts/GoogleIdentityProvider.php` (+ verifikasi ID token) |
| CAPTCHA Turnstile | `app/Modules/Admission/Support/SystemReadiness.php` (`pmb.captcha.driver`) |
| SMS/WhatsApp | `app/Modules/Admission/Contracts/SmsGateway.php` |
| Pemindaian virus ClamAV | `app/Modules/Admission/Support/ClamAvScanner.php`, `FileManagement/Support/NullVirusScanner.php` |

**Kesimpulan:** sebelum pekerjaan ini belum ada integrasi PDDikti, Neo Feeder, SISTER, atau registri provider, dan belum ada tabel `integration_*`. Pola gateway/kontrak yang dipakai Xendit dan SMS menjadi acuan untuk adapter provider.

## 3. Sumber data untuk pelaporan nasional

| Entitas integrasi | Sumber di One Atma | Catatan |
|---|---|---|
| Biodata mahasiswa | `students`, `student_profiles` (termasuk `pddikti_extra`, cast `encrypted:array`) | NIK, nama ibu, agama tergolong sensitif |
| Riwayat pendidikan | `students.enrolled_at`, `academic_terms`, `study_programs`, `fee_components` + `invoice_items` | Periode masuk diturunkan dari rentang tanggal semester. Biaya masuk dari komponen `pddikti_category = entry_fee`. |
| Kurikulum | `curricula` | SKS wajib/pilihan belum dikelola |
| Mata kuliah | `courses` | |
| Kelas kuliah | `class_sections`, `academic_terms` | |
| Dosen pengajar kelas | `class_sections` + kehadiran (`krs_items`/attendance) | Realisasi pertemuan = nomor pertemuan tertinggi yang tercatat. Rencana pertemuan belum dikelola. |
| Peserta kelas | `krs_items` (status enrolled) | |
| Nilai | `grades` (huruf + bobot via `LetterGrade::weight()`) | Skala huruf harus cocok dengan skala nilai prodi di Neo Feeder |
| Aktivitas kuliah (AKM) | `krs_submissions` (approved), `StudentGradeService::khs` (IPS/IPK), invoice `term_fee` | Status AKM memakai status mahasiswa saat ini, belum riwayat per semester |
| Kelulusan/DO | `students.status` (graduated/dropped_out/resigned) | Belum ada kolom SK yudisium, nomor ijazah, atau tanggal SK |
| Dosen | `lecturers` (NIDN) | |
| Tridharma dosen | `LecturerActivity` (modul HumanResource) | |
| Sertifikasi dosen | `EmployeeCertification` (modul HumanResource) | |

Nilai opsi internal yang dipetakan ke kode nasional lewat value map:
- `gender`: male/female
- `residence_type`: orang_tua, wali, kos, asrama, panti, lainnya
- `transportation`: jalan_kaki, sepeda, motor, mobil, angkutan_umum, ojek, lainnya
- `nationality`: char(2), default `ID`

## 4. Celah data (gap)

Celah ini memengaruhi kelengkapan pelaporan dan harus diputuskan oleh pemilik data. Lihat [laporan akhir, bagian keputusan pemilik](#6-keputusan-yang-dibutuhkan).

1. **Kode nasional PT/prodi tidak disimpan** di tabel akademik. Solusinya: `id_prodi` lewat value map hasil `GetProdi`, dan `id_perguruan_tinggi` lewat pengaturan provider dari `GetProfilPT`.
2. **SKS wajib/pilihan kurikulum** belum ada. Mapping `InsertKurikulum` akan gagal validasi sampai datanya tersedia.
3. **Rencana pertemuan** dosen pengajar belum ada. `rencana_minggu_pertemuan` wajib di Neo Feeder.
4. **Semester pendek** belum dimodelkan.
5. **Data kelulusan** (SK yudisium, tanggal keluar, nomor ijazah) belum ada. Fungsi insert lulus/DO tidak ditemukan pada sumber yang diverifikasi, sehingga berstatus RESEARCH_REQUIRED.
6. **Kebutuhan khusus mahasiswa/orang tua** belum dikumpulkan, sehingga diisi default `0` sesuai panduan.
7. **Riwayat status per semester** untuk AKM belum ada; yang dipakai status saat ini.

## 5. Risiko yang ditemukan saat audit

- `.env` lokal pengembang dapat menunjuk ke database production. Semua verifikasi pekerjaan ini dilakukan dengan test suite SQLite in-memory. Tidak ada migration/seed yang dijalankan ke database mana pun.
- Pint dan ESLint/oxlint tidak bersih untuk seluruh repository, sehingga format hanya dijalankan pada file yang diubah.

## 6. Keputusan yang dibutuhkan

Lihat bagian 18 laporan implementasi dan [15-ACCESS-REQUEST-CHECKLIST](15-ACCESS-REQUEST-CHECKLIST.md).
