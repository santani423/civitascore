# Verifikasi Akses & Versi

Prosedur ini dipakai setiap kali akses baru diterima, versi provider berubah, atau secara berkala (minimal tiap semester sebelum periode pelaporan PDDikti).

## 1. Verifikasi akses

| Langkah | Bukti yang dicatat |
|---|---|
| 1. Kredensial diterima dari lembaga/operator resmi (bukan akun personal) | Nomor surat/email, tanggal, PIC lembaga → **Catatan akses** provider |
| 2. Kredensial disimpan di Integration Center (environment yang benar) | Versi kredensial & tanggal (audit `credential.stored`) |
| 3. Uji koneksi berhasil | Status SANDBOX_CONNECTED/PRODUCTION_CONNECTED, tanggal & pesan (audit `connection.tested`) |
| 4. Operasi baca berhasil (Neo Feeder: GetProfilPT/GetListMahasiswa; SISTER: referensi/sdm dengan NIDN uji) | Log API (correlation ID) |
| 5. Status akses diperbarui (ACCESS_GRANTED hanya untuk akses production resmi) | Audit `provider.updated` |

Status koneksi **tidak pernah** dianggap aktif hanya karena URL atau kredensial diisi.

## 2. Verifikasi versi

| Langkah | Neo Feeder | SISTER |
|---|---|---|
| Cek versi terpasang | Versi aplikasi Neo Feeder kampus (dari operator) | Versi di path URL (`/1.0`) & API Reference |
| Cek kolom | `GetDictionary` per fungsi (tombol "Bandingkan dengan kamus provider") | Struktur respons di sandbox (log API, sudah disanitasi) |
| Cek bentuk respons | Envelope `error_code/error_desc/data` | Field token `/authorize`, bentuk `/referensi/sdm` |
| Catat | `api_version` provider & mapping, [14-CHANGELOG-API-VERSIONS](../14-CHANGELOG-API-VERSIONS.md) | sama |

## 3. Verifikasi kapabilitas

Kapabilitas berstatus **NEEDS_VERIFICATION** hanya boleh dipakai di production setelah:
1. dijalankan di sandbox dengan hasil benar;
2. hasilnya dicocokkan manual dengan data di provider;
3. dicentang di **Kapabilitas terverifikasi** (`settings.verified_capabilities`), yang tercatat di audit.

Kapabilitas **RESEARCH_REQUIRED** tetap diblokir sampai dokumentasi resmi tersedia dan adapter/kapabilitas diperbarui di kode.

## 4. Jadwal verifikasi ulang

| Kapan | Apa |
|---|---|
| Harian (otomatis 05:30) | Health check provider aktif |
| Sebelum periode pelaporan PDDikti | Versi Neo Feeder, GetDictionary semua mapping aktif, tarik ulang referensi |
| Saat surat edaran/rilis baru | Prosedur §2 |
| Setiap 6 bulan | Review sumber di [OFFICIAL-SOURCES.md](OFFICIAL-SOURCES.md), perbarui tanggal "terakhir diverifikasi" |
| Saat pergantian personel | Rotasi/cabut kredensial, tinjau role Integration Admin |
