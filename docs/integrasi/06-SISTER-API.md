# 06 — SISTER Cloud API

**Status:** ACCESS_PENDING · **Adapter:** `Adapters/Sister/SisterAdapter.php` · **Uji:** MOCK TESTED (HTTP palsu) · **Sandbox/production:** BLOCKED: ACCESS REQUIRED · **Diverifikasi:** 20 Des 2026

## 1. Sumber

| Sumber | Status |
|---|---|
| Informasi API SISTER (Versi Cloud): https://sister.kemdiktisaintek.go.id/panduan/detail/21829793658649 | Resmi, dibaca |
| SISTER API Reference v1.0: https://sister-api.kemdikbud.go.id/ws.php/1.0#overview | Resmi. **Host tidak dapat di-resolve dari lingkungan riset pada 20 Des 2026.** Isinya belum diverifikasi langsung dan wajib dibaca ulang saat akses diberikan. |

## 2. Protokol (dari panduan)

| Butir | Isi |
|---|---|
| Sandbox | `https://sister-api.kemdikbud.go.id/ws-sandbox.php/1.0` |
| Production | `https://sister-api.kemdikbud.go.id/ws.php/1.0` |
| Skema | Panduan menulis URL tanpa skema. HTTPS diasumsikan dan harus diverifikasi. |
| Autentikasi | `POST /authorize` body `{username, password, id_pengguna}` → token Bearer |
| Masa berlaku token | 60 menit |
| Nama field token | Tidak tertulis di teks panduan, jadi dapat dikonfigurasi lewat pengaturan `auth_token_path` (default `token`). Token yang tidak ditemukan dilaporkan sebagai VERSION_MISMATCH, bukan sukses. |
| Penautan | `GET /referensi/sdm` dengan `nidn` (opsional `id_sp`, `nama`, `nip`) → `id_sdm` |
| Kredensial | Role "Sister WS Basic" → menu "Kredensial API" (username, password, id_pengguna) |

## 3. Perilaku adapter

- Token disimpan terenkripsi dan dipakai ulang selama berlaku (margin 2 menit). HTTP 401 → otorisasi ulang **satu kali**.
- **Uji koneksi:** `/authorize`, lalu `GET /referensi/sdm` bila `health_check_nidn` diisi. Tanpa NIDN uji, hasilnya menyatakan dengan jujur bahwa operasi baca belum diuji.
- **Penautan dosen:** tepat satu hasil → `id_sdm` disimpan sebagai referensi eksternal. Nol atau lebih dari satu hasil → NEEDS_MANUAL_REVIEW (tidak ada tebakan).
- **Operasi tulis:** tidak didukung (`UNSUPPORTED_OPERATION`). Panduan tidak mendokumentasikan payload tulis, sehingga `sister.write` berstatus RESEARCH_REQUIRED.
- Kelompok data baca (data pribadi, inpassing, jabatan fungsional, kepangkatan, penugasan, pengajaran, bimbingan/pengujian, penelitian, publikasi, KI, pengabdian, sertifikasi dosen/profesi, dll.) tercatat sebagai kapabilitas **NEEDS_VERIFICATION**. Belum ada mapping aktif untuk kelompok ini sampai struktur responsnya diverifikasi di sandbox.

## 4. Pengaturan

| Kunci | Fungsi |
|---|---|
| `auth_token_path` | Path field token di respons `/authorize` |
| `id_sp` | Parameter `id_sp` opsional pada penautan |
| `health_check_nidn` | NIDN dosen uji untuk uji koneksi baca |
| `verified_capabilities` | Operasi yang sudah diverifikasi di sandbox (syarat penggunaan di production) |

## 5. Source of truth

SISTER adalah sumber kebenaran data kepegawaian & Tridharma dosen di tingkat nasional. One Atma hanya **menautkan** (`id_sdm`) dan, setelah terverifikasi, **membaca**. Integration Layer tidak menimpa data HR One Atma dengan data SISTER secara otomatis.
