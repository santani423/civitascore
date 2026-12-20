# 13 — Privasi & Kepatuhan

> Dokumen ini adalah panduan teknis, bukan nasihat hukum. Keputusan kepatuhan diambil oleh pimpinan bersama pejabat pelindungan data/biro hukum Atma Jaya.

## 1. Dasar regulasi

| Regulasi | Relevansi |
|---|---|
| UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (disahkan 17 Okt 2022) | Pemrosesan data pribadi mahasiswa/dosen harus berdasar hukum, terbatas tujuan, aman, dan dapat diaudit. Data seperti NIK, agama, dan data keluarga perlu perlindungan tambahan. |
| Permendiktisaintek No. 14 Tahun 2026 tentang Satu Data Pendidikan Tinggi, Sains, dan Teknologi (ditetapkan 31 Jul 2026, berlaku 11 Agu 2026) | Kerangka tata kelola data pendidikan tinggi nasional. Pelaporan lewat PDDikti adalah bagian dari kewajiban data perguruan tinggi. Pasal-pasal operasional perlu dikaji biro hukum. |
| Permendagri 102/2019 jo. 17/2023 | Akses data kependudukan (Dukcapil) hanya dengan PKS |

## 2. Klasifikasi privasi kolom

Setiap aturan mapping memiliki kelas privasi:

| Kelas | Contoh | Perlakuan di UI/log |
|---|---|---|
| `public` | Nama prodi, kode mata kuliah, SKS | Ditampilkan |
| `internal` | ID internal/eksternal, tanggal daftar | Ditampilkan untuk pengguna berizin |
| `personal` | Nama, NIM, tanggal lahir, email, HP, alamat, nilai | Disamarkan sebagian di pratinjau/record. PII disamarkan di log. |
| `sensitive` | NIK, agama, nama ibu kandung, penerima KPS, kebutuhan khusus | `[DISAMARKAN]` di UI. Tidak pernah masuk log. |

Payload lengkap hanya tersimpan di database (`integration_sync_records`) untuk keperluan pengiriman dan tidak dikembalikan utuh lewat API.

## 3. Prinsip yang diterapkan

| Prinsip | Implementasi |
|---|---|
| Minimisasi data | Mapping hanya berisi kolom yang diminta fungsi provider. Kolom null tidak dikirim. Kebutuhan khusus tidak dikumpulkan (default 0 sesuai panduan). |
| Pembatasan tujuan | Data hanya dikirim ke provider lewat batch yang disetujui. Tidak ada pengiriman otomatis dari modul. |
| Keamanan | Enkripsi kredensial & token, TLS, sanitasi log, RBAC ([04](04-CREDENTIAL-AND-SECURITY.md)) |
| Akuntabilitas | Audit lengkap: siapa membuat, menyetujui, mengirim ulang, dan mengubah mapping/kredensial |
| Akurasi | Validasi sebelum kirim, rekonsiliasi harian, tidak ada overwrite otomatis |
| Tidak ada scraping | Provider tanpa API resmi tetap PORTAL_ONLY/RESEARCH_REQUIRED |

## 4. Kewajiban sebelum production

1. **DPIA** (penilaian dampak pelindungan data) untuk pengiriman data sensitif ke Neo Feeder dan, bila kelak dibuka, verifikasi NIK Dukcapil.
2. **Dasar pemrosesan & pemberitahuan** kepada mahasiswa/dosen: data dilaporkan ke PDDikti/SISTER sesuai kewajiban perguruan tinggi.
3. **Retensi:** tentukan masa simpan `integration_sync_records` (payload) dan `integration_logs`. Belum ada pembersihan otomatis. Lihat keputusan pemilik.
4. **Akses personel:** hanya personel yang ditunjuk yang menerima role Integration Admin dan `sync.approve`.
5. **Insiden:** prosedur pencabutan kredensial ([09](09-ACTIVATE-PRODUCTION.md)) dan pelaporan insiden sesuai UU PDP.

## 5. Larangan

- Tidak mengirim data asli ke provider tanpa izin pemilik data.
- Tidak memakai kredensial personal tanpa izin lembaga.
- Tidak menyimpan data hasil pencarian SISTER/Neo Feeder di luar kebutuhan penautan.
- Tidak membuat klaim verifikasi ijazah/NIK sendiri.
