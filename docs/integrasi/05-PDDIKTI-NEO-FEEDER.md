# 05 — PDDikti: Neo Feeder Web Service

**Status:** ACCESS_PENDING · **Adapter:** `Adapters/NeoFeeder/NeoFeederAdapter.php` · **Uji:** MOCK TESTED (HTTP palsu sesuai dokumentasi) · **Sandbox/production:** BLOCKED: ACCESS REQUIRED · **Diverifikasi:** 20 Des 2026

## 1. Posisi dalam ekosistem

Neo Feeder adalah aplikasi PDDikti yang **terpasang di server kampus** (satu instalasi per kode PT). One Atma mengirim data ke Neo Feeder lokal lewat Web Service. Setelah itu operator PDDikti kampus menyinkronkan Neo Feeder ke PDDikti pusat selama periode pelaporan dibuka. Data PDDikti dipakai layanan lain, yaitu KIP Kuliah, SAPTO BAN-PT, dan PISN/SIVIL. Karena itu kualitas data Neo Feeder memengaruhi semuanya.

## 2. Sumber

| Sumber | Status | Isi yang dipakai |
|---|---|---|
| Buku Petunjuk Web Service Feeder PDDIKTI v2.2 (7 Des 2020) | Dokumen Kemendikbud, **salinan dari host pihak ketiga** (`stk.uss.ac.id`) | Protokol, daftar fungsi, tabel kolom InsertBiodataMahasiswa dan fungsi lain, referensi |
| Materi LLDIKTI VI "Neo Feeder & PDDikti" (Okt 2026) | Resmi (LLDIKTI) | URL `http://[alamat-neo-feeder]:3003/ws/live2.php`, contoh GetDictionary, alur KIP Kuliah |
| Portal PDDikti | Resmi | Konteks layanan |

Panduan v2.2 sudah berumur. Sebelum aktivasi, kolom tiap fungsi **wajib dicocokkan** dengan `GetDictionary` pada instalasi Neo Feeder kampus (fitur "Bandingkan dengan kamus provider" di Mapping Center).

## 3. Protokol

```
POST http://<host-neo-feeder>:3003/ws/live2.php
Content-Type: application/json

{"act":"GetToken","username":"<akun ws>","password":"<rahasia>"}
→ {"error_code":0,"error_desc":"","data":{"token":"..."}}

{"act":"GetListMahasiswa","token":"...","filter":"nim = '123'","order":"","limit":1,"offset":0}
{"act":"InsertBiodataMahasiswa","token":"...","record":{...}}
{"act":"UpdateNilaiPerkuliahanKelas","token":"...","key":{...},"record":{...}}
{"act":"GetDictionary","token":"...","fungsi":"InsertBiodataMahasiswa"}
```

- `error_code` 0 = sukses. Selain itu, `error_desc` berisi pesan provider.
- Respons tanpa `error_code` dianggap **VERSION_MISMATCH** (bentuk respons berubah), bukan sukses dan bukan galat autentikasi.
- Galat yang menyebut token → token dibuang, GetToken ulang, dan panggilan diulang **satu kali**.
- Filter dibangun adapter dengan escaping (`kolom = 'nilai'`, kutip tunggal digandakan). Nilai dari pengguna tidak pernah disisipkan mentah.
- ID komposit (operasi update) disimpan sebagai gabungan nilai kunci dengan `|`.

## 4. Operasi yang dipetakan

| Entitas One Atma | Fungsi | Jenis | Verifikasi |
|---|---|---|---|
| Biodata mahasiswa | InsertBiodataMahasiswa → `id_mahasiswa` | insert | DOCUMENTED |
| Riwayat pendidikan | InsertRiwayatPendidikanMahasiswa → `id_registrasi_mahasiswa` | insert | DOCUMENTED |
| Kurikulum | InsertKurikulum | insert | DOCUMENTED |
| Mata kuliah | InsertMataKuliah | insert | DOCUMENTED |
| Kelas kuliah | InsertKelasKuliah | insert | DOCUMENTED |
| Dosen pengajar | InsertDosenPengajarKelasKuliah | insert | DOCUMENTED |
| Peserta kelas | InsertPesertaKelasKuliah | insert | DOCUMENTED |
| Nilai | UpdateNilaiPerkuliahanKelas | update | DOCUMENTED |
| AKM | InsertPerkuliahanMahasiswa | insert | DOCUMENTED |
| Penautan dosen | GetListPenugasanDosen (NIDN → id_registrasi_dosen) | link | NEEDS_VERIFICATION |
| Verifikasi mahasiswa | GetListMahasiswa | read | DOCUMENTED |
| Kelulusan/DO | (fungsi insert belum ditemukan) | insert | **RESEARCH_REQUIRED**, diblokir |

Referensi yang ditarik: GetProdi, GetSemester, GetAgama, GetStatusMahasiswa, GetJenisPendaftaran, GetJenisTinggal, GetAlatTransportasi, GetWilayah, GetJenisEvaluasi (paginasi 1000 baris, maks. 100 halaman). Uji koneksi = GetToken + `GetProfilPT` (limit 1).

**DOCUMENTED** berarti nama fungsi & kolom ada di dokumentasi. Di production, operasi **NEEDS_VERIFICATION** hanya boleh dijalankan setelah ditandai terverifikasi di konfigurasi provider (`verified_capabilities`).

## 5. Konfigurasi provider

| Pengaturan | Nilai |
|---|---|
| Base URL | Alamat Neo Feeder kampus, mis. `http://10.x.x.x:3003/ws/live2.php`. HTTP hanya untuk host privat/terdaftar di `private_hosts`. Host publik wajib HTTPS. |
| Kredensial | `WS_USERNAME_PASSWORD` (username, password) dari operator PDDikti kampus |
| `id_perguruan_tinggi` | Diisi dari hasil `GetProfilPT`, dipakai `InsertRiwayatPendidikanMahasiswa` |
| Versi API | `ws-live2`, harus sama dengan versi pada mapping |
| TTL token | Tidak terdokumentasi, default 30 menit + re-token otomatis |

## 6. Batasan yang harus diketahui pemilik data

- Tidak ada sandbox publik. Uji pertama harus dilakukan di **instalasi Neo Feeder non-produksi** (bila kampus memilikinya) atau dengan Mock Provider. Bila hanya ada instalasi production, uji dimulai dengan **operasi baca** (GetProfilPT, GetListMahasiswa, referensi) sebelum operasi tulis.
- Neo Feeder mencerminkan data resmi kampus di PDDikti. Insert yang salah harus dikoreksi lewat Neo Feeder/operator. One Atma tidak menghapus data provider.
- Gap data (SKS wajib/pilihan, rencana pertemuan, kelulusan) tercantum di [00-AUDIT-CODEBASE](00-AUDIT-CODEBASE.md).
