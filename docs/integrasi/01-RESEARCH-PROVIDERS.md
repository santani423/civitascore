# 01 — Riset Provider

**Tanggal verifikasi:** 20 Desember 2026. **Prinsip:** hanya fakta yang tertulis di sumber yang dicatat. Endpoint, payload, atau fungsi yang tidak ditemukan di sumber diberi status RESEARCH_REQUIRED, bukan ditebak. Sumber resmi dan pihak ketiga dipisahkan (lihat [references/OFFICIAL-SOURCES.md](references/OFFICIAL-SOURCES.md)).

## Ringkasan status

| Kode | Provider | Status akses | Adapter | Dasar |
|---|---|---|---|---|
| `pddikti_neo_feeder` | PDDikti — Neo Feeder Web Service | ACCESS_PENDING | Ya | Panduan WS v2.2 + materi LLDIKTI VI 2026 |
| `sister` | SISTER Cloud API | ACCESS_PENDING | Ya | Panduan resmi SISTER |
| `pddikti_api` | PDDikti API lintas instansi | RESEARCH_REQUIRED | Tidak | Hanya tercantum di standar pelayanan |
| `sinta` | SINTA | RESEARCH_REQUIRED | Tidak | Tidak ditemukan API institusi |
| `snpmb` | SNPMB | RESEARCH_REQUIRED | Tidak | Tidak ditemukan spesifikasi untuk PTS |
| `simkatmawa` | SIMKATMAWA (disebut juga SIMBELMAWA) | PORTAL_ONLY | Tidak | Pelaporan lewat aplikasi |
| `kip_kuliah` | SIM KIP Kuliah | PORTAL_ONLY | Tidak | Data mengalir lewat Neo Feeder → PDDikti |
| `banpt` | BAN-PT (SAPTO) | PORTAL_ONLY | Tidak | SAPTO menarik data dari PDDikti |
| `lam` | LAM | RESEARCH_REQUIRED | Tidak | Mekanisme berbeda per LAM |
| `lldikti` | LLDIKTI Wilayah III | NOT_SUPPORTED | Tidak | Pembina, bukan penyedia API |
| `sivil` | SIVIL / PISN | PORTAL_ONLY | Tidak | PISN memakai data PDDikti |
| `dukcapil` | Dukcapil (verifikasi NIK) | RESEARCH_REQUIRED | Tidak | Wajib PKS + DPIA |

Definisi status:
- **ACCESS_PENDING**: dokumentasi teknis cukup untuk membuat adapter, tetapi kredensial resmi belum diterima.
- **RESEARCH_REQUIRED**: belum ada dokumentasi API yang dapat diverifikasi.
- **PORTAL_ONLY**: lembaga menyediakan portal/aplikasi, bukan API untuk kampus.
- **NOT_SUPPORTED**: bukan penyedia layanan data.
- **NOT_CONFIGURED**: status koneksi untuk provider beradapter yang belum diberi URL/kredensial.

## 1. PDDikti — Neo Feeder Web Service

| Butir | Isi |
|---|---|
| Dokumentasi | Buku Petunjuk Web Service Feeder PDDIKTI v2.2 (7 Des 2020). Ini dokumen Kemendikbud, tetapi salinan yang diakses dihosting kampus pihak ketiga (`stk.uss.ac.id`). Materi LLDIKTI VI "Neo Feeder & PDDikti" (Okt 2026) di `lldikti6.id`. |
| Versi API | Web Service `live2` (`/ws/live2.php`). Panduan v2.2. |
| Autentikasi | `{"act":"GetToken","username":"…","password":"…"}` → `data.token`. Token dikirim di field `token` pada setiap panggilan. |
| Format | POST JSON mentah ke satu URL; fungsi dipilih lewat `act`. Envelope `{"error_code":0,"error_desc":"","data":…}`; `error_code` 0 = sukses. |
| URL sandbox | Tidak ada sandbox publik yang terdokumentasi. Gunakan instalasi Neo Feeder non-produksi milik kampus (bila ada) atau Mock Provider. |
| URL production | `http://[alamat-neo-feeder]:3003/ws/live2.php` (materi LLDIKTI VI 2026). Panduan v2.2 memakai port 8082. Neo Feeder terpasang di server kampus, bukan layanan pusat. |
| Operasi | Get (filter/order/limit/offset), Insert (`record`), Update (`key` + `record`), Delete, `GetDictionary {"fungsi": …}` untuk kamus kolom. Lihat [05-PDDIKTI-NEO-FEEDER](05-PDDIKTI-NEO-FEEDER.md). |
| Cakupan data | Biodata & riwayat pendidikan mahasiswa, kurikulum, mata kuliah, kelas, dosen pengajar, peserta kelas, nilai, aktivitas kuliah (AKM), referensi (prodi, semester, agama, wilayah, dll.) |
| Syarat akses | Akun master PDDikti institusi. Neo Feeder terpasang untuk kode PT Atma Jaya dan dapat dijangkau server One Atma. Akun web service dari operator PDDikti kampus. Persetujuan pemilik data. |
| Status | **ACCESS_PENDING**. Adapter siap, **BLOCKED: ACCESS REQUIRED**. |

Yang **tidak** ditemukan di sumber, sehingga tidak diimplementasikan:
- fungsi **insert** mahasiswa lulus/DO beserta kolomnya (RESEARCH_REQUIRED). Yang terdokumentasi hanya fungsi baca: `GetCountMahasiswaLulusDO` (panduan v2.2 §3.160) dan `GetDetailMahasiswaLulusDO` (contoh GetDictionary di materi LLDIKTI VI 2026). Nama fungsi insert harus dicek lewat GetDictionary/daftar fungsi pada instalasi Neo Feeder kampus;
- masa berlaku token GetToken (adapter memakai TTL 30 menit dan meminta token baru ketika provider menolak token);
- sandbox resmi.

## 2. SISTER Cloud API

| Butir | Isi |
|---|---|
| Dokumentasi | "Informasi API SISTER (Versi Cloud)" `sister.kemdiktisaintek.go.id/panduan/detail/21829793658649`. API Reference `sister-api.kemdikbud.go.id/ws.php/1.0#overview`. Host ini tidak dapat di-resolve dari lingkungan riset pada 20 Des 2026, sehingga isi API Reference belum diverifikasi langsung. |
| Versi API | 1.0 |
| Autentikasi | `POST /authorize` dengan `{username, password, id_pengguna}` (dari menu "Kredensial API" role SISTER WS-Basic). Token Bearer berlaku 60 menit. Nama field token di respons tidak tertulis di teks panduan (contoh berupa gambar), jadi dapat dikonfigurasi (`auth_token_path`, default `token`). |
| URL sandbox | `https://sister-api.kemdikbud.go.id/ws-sandbox.php/1.0` (panduan menulis tanpa skema; https diasumsikan dan harus diverifikasi) |
| URL production | `https://sister-api.kemdikbud.go.id/ws.php/1.0` |
| Operasi | `GET /referensi/sdm` (parameter `id_sp`, `nama`, `nidn`, `nip`) → `id_sdm`, parameter utama endpoint lain. Panduan mendaftar kelompok data: data pribadi, inpassing, jabatan fungsional, kepangkatan, penugasan, pengajaran, bimbingan, pengujian, penelitian, publikasi, pengabdian, sertifikasi dosen/profesi, dll. |
| Cakupan | Kepegawaian dan Tridharma dosen |
| Syarat akses | Admin PT menambahkan pengguna role "Sister WS Basic". Bantuan integrasi lewat surat ke Datin. |
| Status | **ACCESS_PENDING**. Adapter hanya untuk penautan/baca, **BLOCKED: ACCESS REQUIRED**. Operasi tulis RESEARCH_REQUIRED. |

## 3. Provider lain

Rincian di [07-OTHER-PROVIDERS](07-OTHER-PROVIDERS.md). Untuk semua provider ini **tidak dibuat adapter**. Mereka tercatat di registri dengan status, sumber, dan langkah permohonan akses supaya tidak ada klaim integrasi yang tidak berdasar.

## 4. Konteks regulasi

| Regulasi | Fakta yang dipakai |
|---|---|
| Permendiktisaintek No. 14 Tahun 2026 tentang Satu Data Pendidikan Tinggi, Sains, dan Teknologi | Ditetapkan 31 Juli 2026, diundangkan dan berlaku 11 Agustus 2026 (JDIH BPK) |
| UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi | Disahkan 17 Oktober 2022 (JDIH BPK) |
| Permendagri 102/2019 jo. 17/2023 | Hak akses data kependudukan memerlukan PKS dengan Ditjen Dukcapil |
| Laporan Kinerja Pusdatin 2025 | Konteks ekosistem PDDikti, dipakai sebagai latar. Tidak ada angka yang dikutip di kode. |

Lihat [13-PRIVACY-COMPLIANCE](13-PRIVACY-COMPLIANCE.md).
