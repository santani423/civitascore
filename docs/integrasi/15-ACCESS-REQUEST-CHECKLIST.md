# 15 — Checklist Permohonan Akses

Pemilik tindakan: **pimpinan Atma Jaya** (penanda tangan surat) dan **Integration Admin** (pelaksana teknis). Kredensial harus atas nama institusi atau akun layanan, bukan akun personal.

## 1. PDDikti — Neo Feeder (prioritas 1)

- [ ] Pastikan pengelola akun master PDDikti institusi (ditugaskan pimpinan)
- [ ] Data versi Neo Feeder terpasang dan alamat server Web Service (port 3003 / sesuai instalasi)
- [ ] Buka akses jaringan port Web Service **hanya** dari server One Atma
- [ ] Minta operator PDDikti membuat **akun Web Service khusus integrasi** (bukan akun operator personal)
- [ ] Tentukan apakah tersedia instalasi Neo Feeder **non-produksi** untuk sandbox. Bila tidak, putuskan strategi uji (lihat keputusan pemilik).
- [ ] Persetujuan Wakil Rektor/BAA untuk pengiriman data akademik
- [ ] Konfirmasi ke LLDIKTI Wilayah III bila ada ketentuan pelaporan terbaru (mis. fungsi lulus/DO)
- [ ] Setelah diterima: isi di Integration Center, uji koneksi, ubah status akses → ACCESS_GRANTED untuk production

## 2. SISTER (prioritas 2)

- [ ] Admin PT SISTER menambahkan pengguna role **Sister WS Basic**
- [ ] Salin username, password, id_pengguna dari menu **Kredensial API** (sandbox dulu)
- [ ] Surat ke Datin bila membutuhkan bantuan integrasi (sesuai panduan SISTER)
- [ ] Unduh/baca API Reference v1.0 saat akses tersedia, lalu perbarui [06-SISTER-API](06-SISTER-API.md)
- [ ] Persetujuan Biro SDM

## 3. PDDikti API lintas instansi (opsional)

- [ ] Surat permohonan pimpinan: tujuan pemanfaatan, rincian data, dasar hukum
- [ ] Konfirmasi prosedur & SLA terbaru ke Unit Layanan Terpadu (ULT) Kemdiktisaintek
- [ ] Terima spesifikasi teknis, lalu buat adapter baru ([07-OTHER-PROVIDERS](07-OTHER-PROVIDERS.md))

## 4. Provider lain

| Provider | Tindakan |
|---|---|
| SINTA | Tanya helpdesk SINTA tentang API institusi. Bila tidak ada, tetap pemutakhiran via dashboard. |
| SNPMB | Konfirmasi peran PTS & mekanisme data ke panitia SNPMB |
| SIMKATMAWA/SIMBELMAWA | Konfirmasi nama sistem & mekanisme ke Belmawa |
| KIP Kuliah | Tidak perlu API. Pastikan data penerima benar di Neo Feeder. |
| BAN-PT (SAPTO) | Akun SAPTO 2. Data ditarik dari PDDikti. |
| LAM | Identifikasi LAM tiap prodi & tanyakan mekanisme pertukaran data |
| SIVIL/PISN | Pastikan data lulusan lengkap di Neo Feeder |
| Dukcapil | Hanya bila ada kebutuhan sah: PKS dengan Ditjen Dukcapil + DPIA |

## 5. Template isi surat (ringkas)

1. Identitas institusi & kode PT.
2. Sistem yang akan terhubung: One Atma (SIAKAD Universitas Katolik Indonesia Atma Jaya), lokasi server, alamat IP keluar.
3. Tujuan: pelaporan data akademik/dosen sesuai kewajiban, tanpa pemanfaatan lain.
4. Data & operasi yang dibutuhkan (rujuk tabel kapabilitas di Integration Center).
5. PIC teknis (Integration Admin) dan PIC pemilik data.
6. Komitmen keamanan: enkripsi kredensial, log tersanitasi, maker-checker, audit.
