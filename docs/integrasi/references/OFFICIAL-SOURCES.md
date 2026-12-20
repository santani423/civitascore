# Sumber Resmi vs Pihak Ketiga

Tanggal verifikasi: **20 Desember 2026**. "Resmi" = diterbitkan di domain kementerian/lembaga atau unitnya (LLDIKTI, BAN-PT, JDIH). "Pihak ketiga" = dihosting pihak lain, walaupun isinya dokumen resmi. Fakta dari sumber pihak ketiga harus dikonfirmasi ulang ke sumber resmi sebelum production.

## Resmi

| Sumber | URL | Dipakai untuk |
|---|---|---|
| Informasi API SISTER (Versi Cloud) | https://sister.kemdiktisaintek.go.id/panduan/detail/21829793658649 | Protokol SISTER, URL sandbox/production, role WS-Basic |
| SISTER API Reference v1.0 | https://sister-api.kemdikbud.go.id/ws.php/1.0#overview | Rujukan endpoint. **Tidak dapat diakses (DNS) dari lingkungan riset.** |
| Portal PDDikti | https://pddikti.kemdiktisaintek.go.id/ | Konteks layanan PDDikti |
| Laporan Kinerja Pusdatin Tahun 2025 | https://www.kemdiktisaintek.go.id/api/file/humas-production/books/2026/8/pdfs/d2ae3837-384c-49a6-9e50-d16ae79ed3fe/Laporan_Kinerja_Pusdatin_Tahun_2025.pdf | Konteks ekosistem PDDikti |
| Permendiktisaintek No. 14 Tahun 2026 (Satu Data Pendidikan Tinggi, Sains, dan Teknologi) | https://peraturan.bpk.go.id/Details/359281/permendikti-saintek-no-14-tahun-2026-satu-data-pendidikan-tinggi-sains-dan-tekno | Dasar tata kelola data. Ditetapkan 31 Jul 2026, berlaku 11 Agu 2026. |
| UU No. 27 Tahun 2022 (Pelindungan Data Pribadi) | https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-2022 | Kepatuhan privasi (17 Okt 2022) |
| Materi LLDIKTI VI "Neo Feeder & PDDikti" (Okt 2026) | https://lldikti6.id/wp-content/uploads/2026/10/Neo-Feeder-PDDikti-Ghufron-1.pdf | URL `:3003/ws/live2.php`, GetDictionary, alur KIP Kuliah |
| SK Standar Pelayanan Publik Ditjen Dikti (2022) | https://dikti.kemdikbud.go.id/wp-content/uploads/2022/11/SK-Standar-Pelayanan-Publik.pdf | Layanan permohonan akses data via API |
| Standar Pelayanan Kemdiktisaintek | https://kemdiktisaintek.go.id/id | Kanal ULT |
| SINTA | https://sinta.kemdiktisaintek.go.id/ | Status SINTA |
| Pengumuman pemutakhiran data SINTA | https://kemdiktisaintek.go.id/announcement/article/perpanjangan-batas-waktu-pemutakhiran-data-pada-sinta | Mekanisme pemutakhiran via dashboard |
| Helpdesk SNPMB | https://halo.snpmb.id/ | Status SNPMB |
| Panduan SIMKATMAWA IKU | https://kemdiktisaintek.go.id/announcement/article/panduan-simkatmawa-iku | Status SIMKATMAWA |
| Pelaporan Dokumen SIMKATMAWA | https://kemdiktisaintek.go.id/en/announcement/article/pelaporan-dokumen-simkatmawa | Status SIMKATMAWA |
| BAN-PT | https://www.banpt.or.id/ | Status SAPTO |
| Pengajuan Akun SAPTO 2 | https://www.banpt.or.id/wp-content/uploads/2025/09/Pengajuan-Akun-SAPTO-2.pdf | Akun SAPTO |
| LLDIKTI Wilayah III | https://lldikti3.kemdiktisaintek.go.id/ | Pembina regional |
| SE Dirjen Dikti No. 7/2020 (PIN & SIVIL) | https://kemdiktisaintek.go.id/announcement/article/surat-edaran-nomor-7-tahun-2020-tentang-penerapan-nomor-ijazah-nasional-dan-sistem-verifikasi-ijazah-secara-elektronik | Status SIVIL/PISN |
| Paparan Kebijakan PISN (LLDIKTI III, 2024) | https://lldikti3.kemdikbud.go.id/wp-content/uploads/2024/12/Paparan-Kebijakan-PISN.pdf | Status SIVIL/PISN |
| Permendagri 102/2019 | https://peraturan.go.id/files/bn1611-2019.pdf | Akses data kependudukan |
| Permendagri 17/2023 | https://peraturan.go.id/files/permendagri-no-17-tahun-2023.pdf | Akses data kependudukan |

## Pihak ketiga

| Sumber | URL | Catatan |
|---|---|---|
| Buku Petunjuk Web Service Feeder PDDIKTI v2.2 (7 Des 2020) | https://stk.uss.ac.id/wp-content/uploads/2020/12/User-Guide-WS-2-Feeder-PDDIKTI-07-12-2020.pdf | Dokumen Kemendikbud yang dihosting kampus lain. Sumber utama daftar fungsi & kolom Neo Feeder. **Wajib dicocokkan dengan GetDictionary instalasi kampus.** |
| Panduan admin PT Feeder (UMJ) | https://pdti.umj.ac.id/storage/2024/02/USER-GUIDE-UX-FEEDER-PDDIKTI-Admin-PT.pdf | Dirujuk di dokumen riset awal. Tidak dipakai untuk kode. |

## Aturan pemakaian

1. Kode hanya boleh memuat fungsi/kolom yang tertulis di sumber resmi atau sumber pihak ketiga yang **ditandai** dan berstatus NEEDS_VERIFICATION/DOCUMENTED dengan catatan sumber.
2. Setiap kapabilitas di `ProviderCatalog` mencantumkan sumbernya (kolom "Sumber" di halaman provider).
3. Tautan dokumentasi di katalog wajib `https` dan memiliki penanda resmi/pihak ketiga (diuji di `IntegrationRbacTest`).
