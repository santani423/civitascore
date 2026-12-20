# 08 — Setup Sandbox

Panduan untuk Integration Admin. Lakukan di server **staging/non-produksi** terlebih dulu.

> Jangan menjalankan perintah `migrate`, `db:seed`, atau `integration:install` dari laptop pengembang yang `.env`-nya menunjuk ke database production.

## A. Persiapan sistem (sekali per server)

1. **Deploy kode** dan jalankan migration seperti deployment biasa. Migration menambah 11 tabel `integration_*` tanpa mengubah tabel existing.
2. **Seed permission & role** dengan seeder yang biasa dipakai deployment: `RolePermissionSeeder` (15 permission `integration_*`) dan `OrganizationalRoleSeeder` (role baru **Integration Admin** + pemberian permission ke role lain).
3. **Registrasi provider & mapping draft:**
   ```bash
   php artisan integration:install            # semua universitas
   php artisan integration:install <kode-univ> # satu universitas
   ```
   Semua provider dibuat **nonaktif**. URL production dikosongkan. Semua mapping berstatus DRAFT. Perintah ini aman diulang (idempotent).
4. **Worker antrean & penjadwal:**
   - `php artisan queue:work` (koneksi antrean default `database`) untuk menjalankan `ProcessSyncRecord`.
   - Cron `* * * * * php artisan schedule:run`, yang menjalankan `integration:process` (tiap menit), `integration:health-check` (05:30), dan `integration:reconcile` (02:30).
5. **Tetapkan Integration Admin:** berikan role `integration_administrator` kepada personel yang ditunjuk pimpinan. Hanya role ini yang dapat mengelola kredensial.

## B. Latihan dengan Mock Provider (tanpa akses resmi)

1. Buka **Integrasi Nasional → Integration Center → Mock Provider (simulasi)**.
2. Simpan kredensial `api_key` berisi nilai dummy (bukan kredensial asli).
3. Tekan **Aktifkan**, lalu **Uji koneksi**. Status menjadi SANDBOX_CONNECTED (label MOCK).
4. **Data Mapping Center** → tinjau dan **aktifkan** mapping `mock.student.upsert`.
5. **Sinkronisasi → Batch baru** → pilih mapping, filter (mis. satu prodi) → **Buat & validasi** → **Ajukan persetujuan**.
6. Pengguna lain dengan `integration_sync.approve` menyetujui di **Antrean Persetujuan**.
7. Periksa status record, log API, dan audit. Coba **Mode simulasi** (auth_fail, timeout, unavailable, version_mismatch) di konfigurasi Mock untuk melatih penanganan galat.

Hasil latihan ini berlabel **MOCK TESTED** dan tidak membuktikan koneksi resmi.

## C. Neo Feeder (instalasi non-produksi kampus)

Prasyarat: akun web service Neo Feeder dari operator PDDikti kampus, dan server One Atma dapat menjangkau port Neo Feeder.

1. Halaman provider **PDDikti — Neo Feeder** → **Konfigurasi**:
   - Environment: Sandbox.
   - Base URL sandbox: `http://<ip-internal>:3003/ws/live2.php` (sesuaikan port dengan instalasi).
   - Host internal yang boleh HTTP: isi host tersebut bila bukan IP privat.
   - Versi API: `ws-live2`.
2. **Kredensial** → Sandbox → `WS_USERNAME_PASSWORD` → simpan username & password.
3. **Aktifkan** → **Uji koneksi** (GetToken + GetProfilPT). Status harus **SANDBOX_CONNECTED**.
4. Isi `id_perguruan_tinggi` dari hasil GetProfilPT (lihat log API / operator).
5. **Data referensi** → **Tarik dari provider** untuk GetProdi, GetSemester, GetAgama, GetStatusMahasiswa, GetJenisPendaftaran, GetJenisTinggal, GetAlatTransportasi, GetWilayah, GetJenisEvaluasi.
6. **Value map**: petakan setiap prodi, semester, agama, status, jalur masuk, jenis tinggal, alat transportasi, dan wilayah.
7. Untuk tiap mapping: **Bandingkan dengan kamus provider** → perbaiki kolom → **Pratinjau** → **Aktifkan**.
8. Jalankan batch kecil sesuai urutan dependensi ([03-DATA-MAPPING §6](03-DATA-MAPPING.md)). Mulai dari operasi baca `GetListMahasiswa`.
9. Setelah operasi berhasil di sandbox, centang operasi tersebut di **Kapabilitas terverifikasi** (khusus NEEDS_VERIFICATION).
10. Catat hasilnya di [12-TESTING-AND-UAT](12-TESTING-AND-UAT.md) sebagai **SANDBOX TESTED** (tanggal, versi Neo Feeder, operasi, jumlah record).

Bila kampus **tidak memiliki** instalasi Neo Feeder non-produksi, uji sandbox dibatasi ke Mock Provider dan operasi baca terhadap Neo Feeder production. Keputusan ini harus diambil pemilik data (lihat [09-ACTIVATE-PRODUCTION](09-ACTIVATE-PRODUCTION.md)).

## D. SISTER (sandbox resmi)

1. Admin PT SISTER menambahkan pengguna role **Sister WS Basic**. Salin username, password, id_pengguna dari menu **Kredensial API**.
2. Provider **SISTER** → Konfigurasi: environment Sandbox, base URL sandbox sudah terisi dari katalog. Isi NIDN uji (opsional).
3. **Kredensial** → Sandbox → username, password, id_pengguna.
4. **Aktifkan** → **Uji koneksi**. Bila token tidak ditemukan (VERSION_MISMATCH), periksa respons `/authorize` di log API lalu isi **Path token respons /authorize**.
5. Aktifkan mapping `referensi/sdm` → batch penautan dosen (operasi link langsung diantrekan tanpa persetujuan).
6. Tinjau dosen berstatus NEEDS_MANUAL_REVIEW (tidak ditemukan / lebih dari satu hasil).
7. Tandai `referensi/sdm` terverifikasi bila hasilnya benar.
