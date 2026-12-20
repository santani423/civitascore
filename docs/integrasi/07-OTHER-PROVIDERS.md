# 07 — Provider Lain (Registri)

Provider di bawah ini **tidak memiliki adapter**. Mereka tercatat di registri (`Catalog/ProviderCatalog.php`) dan tampil di Integration Center dengan status, sumber, dan syarat akses. Endpoint tidak dibuat berdasarkan tebakan. Status hanya bisa diubah ke ACCESS_PENDING/GRANTED setelah ada adapter yang dibangun dari dokumentasi resmi (API menolak perubahan itu sebelumnya).

Tanggal verifikasi semua entri: **20 Desember 2026**.

| Provider | Status | Temuan | Dokumentasi | Syarat akses / langkah berikut |
|---|---|---|---|---|
| **PDDikti API lintas instansi** (`pddikti_api`) | RESEARCH_REQUIRED | "Permohonan Akses Data By API" tercantum di standar pelayanan. Spesifikasi teknis tidak dipublikasikan. | SK Standar Pelayanan Publik Ditjen Dikti 2022 (resmi). Standar pelayanan Kemdiktisaintek (resmi). | Surat permohonan pimpinan, tujuan pemanfaatan, rincian data. Konfirmasi prosedur ke ULT. |
| **SINTA** (`sinta`) | RESEARCH_REQUIRED | Tidak ditemukan API institusi resmi. Pemutakhiran lewat dashboard SINTA. **Jangan scraping.** | sinta.kemdiktisaintek.go.id, pengumuman pemutakhiran data (resmi) | Tanyakan ketersediaan API institusi ke helpdesk SINTA |
| **SNPMB** (`snpmb`) | RESEARCH_REQUIRED | Tidak ditemukan spesifikasi integrasi untuk PTS. PMB One Atma tetap terpisah. | halo.snpmb.id (resmi) | Konfirmasi peran PTS & mekanisme data ke panitia |
| **SIMKATMAWA / SIMBELMAWA** (`simkatmawa`) | PORTAL_ONLY | Sumber resmi menyebut SIMKATMAWA sebagai aplikasi pelaporan prestasi & feeder IKU. Tidak ditemukan API. | Panduan SIMKATMAWA IKU, Pelaporan Dokumen SIMKATMAWA (resmi) | Konfirmasi nama sistem & mekanisme ke Belmawa |
| **KIP Kuliah** (`kip_kuliah`) | PORTAL_ONLY | Penerima dilaporkan ke PDDikti lewat Neo Feeder, lalu ditetapkan di SIM KIP. Kontribusi One Atma = data Neo Feeder yang benar. | Materi LLDIKTI VI 2026 hlm. 43 (resmi) | Operator KIP memakai portal SIM KIP Kuliah |
| **BAN-PT (SAPTO)** (`banpt`) | PORTAL_ONLY | SAPTO menarik data kuantitatif dari PDDikti ("Sinkronisasi Data"). Tidak ada API untuk kampus. | banpt.or.id, Pengajuan Akun SAPTO 2 (resmi) | Akun SAPTO 2 institusi. Jaga kualitas data Neo Feeder. |
| **LAM** (`lam`) | RESEARCH_REQUIRED | Tidak ditemukan API LAM. Mekanisme berbeda per LAM. | — | Identifikasi LAM tiap prodi & tanyakan mekanisme pertukaran data |
| **LLDIKTI Wilayah III** (`lldikti`) | NOT_SUPPORTED | Pembina & kanal konsultasi regional, bukan penyedia API | lldikti3.kemdiktisaintek.go.id (resmi) | Kontak untuk verifikasi proses pelaporan |
| **SIVIL / PISN** (`sivil`) | PORTAL_ONLY | Nomor ijazah nasional dibangkitkan di PISN dari data PDDikti. Verifikasi publik lewat SIVIL. Tidak ada API verifikasi untuk kampus. **One Atma tidak boleh membuat klaim verifikasi ijazah sendiri.** | SE Dirjen Dikti No. 7/2020, Paparan Kebijakan PISN LLDIKTI III 2024 (resmi) | Lulusan harus dilaporkan lengkap di Neo Feeder sebelum PISN |
| **Dukcapil** (`dukcapil`) | RESEARCH_REQUIRED | Akses data kependudukan perlu PKS dengan Ditjen Dukcapil. Bentuknya verifikasi, bukan pengambilan data. | Permendagri 102/2019, Permendagri 17/2023 (resmi) | PKS ditandatangani pejabat berwenang + DPIA (UU 27/2022) |

## Mengapa tidak dibuat adapter "kosong"

Adapter tanpa dokumentasi akan memberi kesan integrasi tersedia dan mendorong pengiriman data ke endpoint yang belum jelas. Registri ini memberi visibilitas (status, sumber, PIC, langkah) tanpa klaim palsu. Saat dokumentasi resmi diterima:

1. Tambahkan dokumen & kapabilitas ke `ProviderCatalog`.
2. Bangun adapter yang mengimplementasikan `Contracts/ProviderAdapter`.
3. Tambahkan test dengan HTTP palsu dari contoh resmi.
4. Ikuti [08-SETUP-SANDBOX](08-SETUP-SANDBOX.md).
