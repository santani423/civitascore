# 12 — Testing & UAT

## 1. Kategori hasil uji

| Label | Arti |
|---|---|
| **MOCK TESTED** | Diuji dengan Mock Provider atau HTTP palsu (`Http::fake`) yang dibangun dari contoh dokumentasi. Tidak ada koneksi ke lembaga. |
| **SANDBOX TESTED** | Diuji terhadap sandbox resmi / instalasi non-produksi dengan kredensial resmi |
| **PRODUCTION VERIFIED** | Data production terkirim dan diverifikasi bersama operator lembaga |
| **BLOCKED: ACCESS REQUIRED** | Belum dapat diuji karena akses resmi belum ada |

## 2. Status per 20 Desember 2026

| Area | Status |
|---|---|
| Alur batch, persetujuan, antrean, retry, dead letter, idempotensi, rekonsiliasi | **MOCK TESTED** |
| Keamanan kredensial, RBAC, isolasi tenant, sanitasi log | **MOCK TESTED** |
| Adapter Neo Feeder (protokol, token, galat, insert/update/read, referensi) | **MOCK TESTED** (HTTP palsu) |
| Neo Feeder sandbox / production | **BLOCKED: ACCESS REQUIRED** |
| Adapter SISTER (authorize, token, 401, penautan id_sdm) | **MOCK TESTED** (HTTP palsu) |
| SISTER sandbox / production | **BLOCKED: ACCESS REQUIRED** |
| Provider lain | Tidak ada adapter, tidak diuji |

## 3. Test otomatis

Lokasi `app/Modules/Integration/Tests` (terdaftar di `phpunit.xml`). Dijalankan dengan SQLite in-memory, antrean `sync`, cache `array`. Semua test Feature memasang `Http::preventStrayRequests()` sehingga tidak ada panggilan jaringan keluar, dan **tidak ada kredensial production**. Kredensial di test adalah nilai palsu.

```bash
php artisan test app/Modules/Integration/Tests
```

Hasil terakhir (20 Des 2026): **55 passed (679 assertions)**. Suite penuh repository: **593 passed, 3 skipped**. Baseline sebelum pekerjaan ini 534 passed + 3 skipped, tanpa regresi.

| File | Jumlah | Cakupan utama |
|---|---|---|
| `Feature/SyncWorkflowTest.php` | 16 | Alur lengkap sampai SYNCED + referensi eksternal + panel status entitas. Maker-checker. Penolakan batch. Batch parsial. Duplikat & unchanged. Proses ganda → 1 panggilan. Backoff & retry terjadwal. Dead letter + retry manual. FAILED_AUTH → provider AUTH_FAILED. REJECTED/CONFLICT tanpa referensi. ACCEPTED tanpa ID ≠ SYNCED. Provider dinonaktifkan. Lease habis → manual review. CONFLICT + rekonsiliasi stale tanpa overwrite. Gerbang koneksi/mapping/versi. Read/link auto-approve. |
| `Feature/CredentialSecurityTest.php` | 6 | Enkripsi & masking. Rotasi. Pencabutan. Penolakan token internal One Atma. Izin kredensial. Token/password tidak masuk log. |
| `Feature/IntegrationRbacTest.php` | 8 | Seed permission & role. Permission route. Auth/tenant. Isolasi universitas. Install idempotent. Provider tanpa adapter tidak dapat diaktifkan. Validitas katalog & tautan dokumen. Gerbang production & NEEDS_VERIFICATION. |
| `Feature/NeoFeederAdapterTest.php` | 12 | GetToken + GetProfilPT. 5 skenario galat koneksi. HTTP ditolak untuk host publik. Reuse & re-issue token. InsertBiodataMahasiswa dengan value map → id_mahasiswa. Penolakan provider. Update key/record. Tarik referensi + bentuk respons berubah. |
| `Feature/SisterAdapterTest.php` | 4 | Authorize & uji koneksi jujur. Field token dapat dikonfigurasi. Penautan id_sdm (ambigu → manual review). 401 → satu kali re-authorize. |
| `Feature/MappingCenterTest.php` | 4 | Validasi definisi mapping. Versi & aktivasi. Katalog entitas + opsi filter tenant-scoped. AKM dari KHS & KEU. |
| `Unit/LogSanitizerTest.php` | 5 | Redaksi rahasia & masking PII. Pembersihan teks. Endpoint aman. Hash/idempotensi. Pemetaan galat. |

Frontend: `npx tsc -b` dan `npm run build` lulus. oxlint pada `src/integrasi` hanya menyisakan 1 peringatan fast-refresh di `AdminRoutes.tsx`, pola yang sama dengan `src/keu/AdminRoutes.tsx`.

## 4. Skenario UAT (manual, dengan Mock lalu sandbox)

| # | Skenario | Hasil yang diharapkan |
|---|---|---|
| 1 | Simpan kredensial, lalu buka ulang halaman | Hanya hint tersamar yang tampil, input kosong |
| 2 | Isi URL & kredensial tanpa uji koneksi | Status tetap CONFIGURED, bukan connected |
| 3 | Uji koneksi dengan password salah | AUTH_FAILED, pesan tanpa rahasia |
| 4 | Batch mahasiswa satu prodi | Record valid/tidak valid terpisah, galat validasi terbaca |
| 5 | Pembuat batch mencoba menyetujui sendiri | Ditolak (maker-checker) |
| 6 | Penyetuju lain menyetujui | Record SYNCED dengan ID eksternal (Mock: `MOCK-…`) |
| 7 | Kirim ulang batch yang sama tanpa perubahan data | Record CANCELLED (UNCHANGED) |
| 8 | Ubah nama mahasiswa lalu batch insert lagi | CONFLICT. Rekonsiliasi menandai stale. Data tidak ditimpa. |
| 9 | Mode simulasi `timeout` | RETRY_WAIT dengan jadwal backoff, akhirnya NEEDS_MANUAL_REVIEW |
| 10 | Nonaktifkan provider saat antrean berjalan | Record ditunda tanpa menambah percobaan |
| 11 | Ubah mapping aktif | Versi draft baru terbentuk, versi aktif tetap |
| 12 | Pengguna tanpa izin membuka `/integrasi` | Menu tidak tampil, rute ditolak |
| 13 | Halaman detail mahasiswa | Panel Integrasi Nasional baca-saja, tanpa tombol sinkron |
| 14 | Audit | Semua tindakan di atas tercatat tanpa rahasia |

## 5. Lembar catatan uji sandbox/production (isi saat akses tersedia)

| Tanggal | Provider | Environment | Versi provider | Operasi | Jumlah record | Hasil | Label | Penguji | Verifikator lembaga |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |
