# Gedung A Lantai 4: Laporan Rekonstruksi Percontohan (Fase 2)

Status: **menunggu persetujuan**, belum di-commit.
Tanggal: 16 Desember 2026.
Acuan geometri tunggal: `docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack/denah/Lantai-4-BSD3.jpg` (sha256 `20f3db02…5047059`).
Dokumen terkait:
- `AUDIT-VISUALISASI-GEDUNG-A.md`: audit, matriks status, konflik C1–C12.
- `ASET-CC0-LANTAI-4.md`: sumber dan lisensi tekstur/HDRI.

> **Pembaruan 17 Desember 2026:** lanjutan pilot ini ada di `REKONSTRUKSI-SEMUA-LANTAI.md`. Lantai Dasar, 1, 2, dan 5 kini juga direkonstruksi, dan mode Interior sudah punya tabrakan dinding (batasan 9 di §8 tidak berlaku lagi). Isi laporan ini dibiarkan sebagai catatan pilot.

Laporan ini memuat apa yang sudah dibangun untuk Lantai 4, buktinya, dan batasnya. Lantai lain **tidak** direkonstruksi: L3 dan L6–L8 tidak punya denah, sedangkan lantai berdenah lain menunggu keputusan setelah pilot ini.

---

## 1. Ringkasan

| Aspek | Hasil |
|---|---|
| Geometri | Dinding, kolom, bukaan, ruang, tangga, lift, void, dan simbol perabot diekstrak dari denah raster. Semuanya dibangun ulang sebagai mesh 3D pada posisi denah |
| Mode | **Gedung** (lantai rinci di dalam massa gedung), **Potongan** (dinding dipotong 0,6–3,25 m), **Interior** (kamera setinggi mata 1,6 m, gerak dengan panah/WASD) |
| Sinkron 2D↔3D | Klik ruang di denah 2D akan memilih dan menyorot ruang di 3D. Klik lantai ruang di 3D akan memilih poligon di denah. URL `?ruang=` dan `?tampilan=` ikut tersinkron |
| Material | PBR dengan tekstur CC0 (±2,8 MB) dan HDRI siang/malam (±3,1 MB). Dimuat lazy, hanya saat Lantai 4 tampil |
| Siang/malam | Mengikuti tema OneAtma yang sudah ada (`useThemeStore`): terang = siang, gelap = malam dengan bloom. Tidak ada state tema baru |
| Preset kualitas | Otomatis dari tier perangkat, atau dipilih manual: Performa, Seimbang, Tinggi, Ultra |
| Lampu luar | Opsional, berlabel **ILUSTRATIF**, bisa disembunyikan (panel lantai dan legenda) |
| Status data | Tiap elemen berstatus VERIFIED, OBSERVED, ESTIMATED, atau UNKNOWN (§5) dan ditampilkan di panel ruang |

Klaim "fotorealistis" **tidak** dibuat. Screenshot di §7 adalah render real-time WebGL dengan material PBR. Hasilnya mendekati foto resmi untuk bahasa materialnya, tetapi detailnya masih sederhana: perabot berupa balok, tanpa noda atau variasi, dan tanpa global illumination.

---

## 2. Metode

### 2.1 Ekstraksi denah

- `frontend/scripts/campus-map/floor-plans/extract.py` membaca raster denah, mengkalibrasi grid as, lalu menghasilkan `frontend/src/campus-map/data/bsd/floor-plans/lantai-4.json`.
  - Skala: 0,3898 px/cm, residu kalibrasi maks. 1,8 cm.
  - Asal koordinat: as X1/Y1. X ke timur, Y ke selatan (arah bawah denah).
- Grid X (12 as, 64,00 m) VERIFIED dari rantai dimensi. Skala Y memakai skala X (isotropik), sehingga ESTIMATED.
- Koreksi tangan tercatat di `lantai-4.manual.json`. Setiap entri adalah keputusan manusia yang terdokumentasi:
  - 8 kotak dikecualikan (ikon Wi‑Fi, legenda);
  - 26 dinding tambahan;
  - 5 penutupan celah;
  - 10 bukaan tambahan;
  - 54 ruang beserta nama dan status labelnya;
  - 5 tangga dan 4 lift;
  - 1 void dan 1 zona.
- Luas ruang = luas poligon akhir (shoelace), ±10 cm di dalam muka dinding.

### 2.2 Penempatan di peta kampus (ESTIMATED)

- Rotasi 14,2° mengikuti arah sisi lurus footprint OSM "Gedung Utama" (way/722992904).
- Geser (−11,67; 180,94) m diperoleh dari pencocokan chamfer otomatis antara garis luar pelat Lantai 4 dan poligon OSM:
  - median selisih 1,3 m;
  - p90 ±8 m.
- Sayap utara cocok. Di sisi tenggara, footprint OSM 5–8 m lebih besar daripada denah Lantai 4. Belum diketahui apakah OSM memetakan lantai bawah atau atap, atau memang kurang akurat. Selisih ini **dicatat, tidak dikoreksi**.
- Elevasi adegan 15,5 m = +12,00 (VERIFIED, relatif Lantai 1) + 3,50. Angka 3,50 berasal dari asumsi bahwa Lantai Dasar −3,50 berada di muka tanah adegan.

### 2.3 Pembangunan 3D

`building/archGeometry.ts` adalah pembangun murni yang tidak bergantung pada React dan bisa diuji di Node. Hasilnya digabung per material: 22 permukaan, atau 28 dengan plafon interior.

- **Bukaan** di data berupa celah antara segmen dinding segaris, bukan lubang di dalam dinding.
  - Dinding inang ditentukan secara geometris: segaris dan bertumpuk (dinding dipotong), atau bersebelahan ≤ 0,2 m.
  - Hasilnya, 13 bukaan mendapat inang yang berbeda dari `wallId` hasil ekstraksi.
- **Dinding**:
  - Material per sisi dipilih dari ruang di sisi tersebut: koridor → aksen terakota; sisi luar → panel fasad; selain itu plester putih.
  - Tepi teritis tanpa ruang → upstand putih dan railing hitam.
  - Garis kaca → curtain wall dengan mullion setiap 1,5 m.
- **Pintu** digambar tertutup, karena arah ayun belum diekstrak.
  - Bukaan pintu lebih dari 2,4 m (11 buah) digambar tanpa daun karena konfigurasinya tidak terbaca.
  - Tinggi 2,10 m ESTIMATED.
- **Jendela**: ambang 0,9 m dan kepala 2,7 m (ESTIMATED), kaca gelap dengan kusen hitam.
- **Tangga**: dua lajur bolak-balik, 20 anak tangga (ESTIMATED), bordes di sisi yang tergambar.
- **Zona UNKNOWN** (strip bersilang X, area berarsir di Food Tech Lab A) diberi arsir netral tanpa tafsiran.

### 2.4 Pemeriksaan geometri

`node frontend/scripts/campus-map/floor-plans/check-geometry.ts`:

| Pemeriksaan | Hasil |
|---|---|
| 54 ruang berpoligon tertutup (luas > 0,5 m²) | lulus |
| `areaM2` = luas poligon (±2 %) | lulus |
| 163 bukaan punya dinding inang segaris | lulus (13 diganti inang geometris, INFO) |
| Simbol perabot berada di dalam ruangnya (≤ 0,25 m) | 5 batang abu-abu tipis di luar ruang (INFO, §8) |
| Bangun penuh / potongan 1,2 m / interior + plafon | 121 / 61 / 91 ms; 39 584 / 37 052 / 45 081 segitiga; tanpa NaN |

---

## 3. Rekonstruksi per elemen: denah vs 3D

| Elemen | Jumlah di data | Dirender | Status posisi | Status dimensi/tampilan |
|---|---:|---|---|---|
| Dinding | 524 segmen | 472 dinding penuh, 49 parapet, 2 kaca, 1 tepi void | OBSERVED | Tebal ESTIMATED (piksel, dibulatkan 5 cm); tinggi = plafon 3,25 m ESTIMATED |
| Kolom | 114 | 114 | OBSERVED | Ukuran dari piksel (ESTIMATED) |
| Bukaan | 163 (pintu 76, pintu ganda 42, jendela 35, lintasan 10) | 144 dirender: 100 pintu (11 tanpa daun), 23 jendela, 10 lintasan; 19 diabaikan (garis parapet) | OBSERVED | Tinggi ESTIMATED; arah ayun belum dipakai |
| Ruang | 54 | Lantai per ruang dan bisa dipilih | Poligon OBSERVED | Nama: 39 VERIFIED, 14 ESTIMATED, 1 UNKNOWN |
| Tangga | 5 | 5 | OBSERVED | Anak tangga ESTIMATED |
| Lift | 4 | Lantai gelap | OBSERVED | — |
| Simbol perabot | 149 (112 hijau, 37 abu) | 136 balok perabot dan 20 kursi kuliah | OBSERVED | Bentuk/tinggi **ilustratif** |
| Void / zona berarsir | 1 / 1 | Arsir netral | OBSERVED | Arti UNKNOWN |
| Lampu plafon | — | 16 linear di ruang kuliah; 318 panel di ruang lain | Ruang kuliah ESTIMATED; lainnya **ilustratif** | Tipe linear dari foto S13 |

Bukti visual denah vs 3D ada di §7.1. Render 3D tampak atas diregistrasi ke piksel denah, lalu ditampilkan berdampingan dan dicampur 50 %.

---

## 4. Interior dan dasar sumbernya

| Ruang | Perlakuan interior | Dasar |
|---|---|---|
| Ruang tenggara, 75,6 m² (label tertutup ikon Wi‑Fi) | Tipe ruang kuliah S13: lantai keramik krem, dinding putih, plafon ekspos, pipa dan kepala sprinkler merah, lampu linear gantung, kursi ber-tablet | Kategori "ruang kuliah" adalah **hipotesis**. Dasarnya grid simbol kursi hijau di denah; namanya UNKNOWN. **Kursi hanya di posisi simbol** (13 kotak simbol → 20 kursi, pitch ±0,52 m). Area yang tertutup ikon Wi‑Fi **tidak diisi**. Arah hadap ESTIMATED: timur. Dasarnya, sandaran simbol ada di barat dan bilah hijau di dinding timur kemungkinan papan tulis |
| Lab (13 ruang: Food Tech Lab A–D, Lab Fisika, Lab Telekomunikasi, dll.) | Lantai keramik netral, plafon datar polos, balok perabot dari simbol denah, panel lampu ilustratif | **Tidak ada interior lab yang dikarang.** Tidak ada foto lab L4. Perabot = jejak simbol denah (posisi OBSERVED) dengan tinggi ilustratif |
| Kantor, gudang, servis, toilet | Seperti lab: netral | UNKNOWN; tidak ada foto |
| Koridor (Koridor, Koridor FTB, koridor sayap selatan) | Dinding beraksen terakota (pola bata), lantai keramik netral, lampu linear | S15 (teks) menyebut dinding koridor bergaya terakota; pola dan warna ESTIMATED |
| Tangga, lift | Beton/plester, lantai lift gelap | ESTIMATED |

Panel ruang di aplikasi menampilkan status ini per ruang: nama, kategori, poligon, luas, lantai, dan dasar interior.

---

## 5. Daftar VERIFIED / OBSERVED / ESTIMATED / UNKNOWN

**VERIFIED** (tertulis di denah atau dokumen):
- Grid X 64,00 m.
- Elevasi Lantai 4 +12,00 dan Lantai 5 +15,50, sehingga tinggi antarlantai 3,50 m.
- 39 nama ruang yang terbaca jelas.

**OBSERVED** (tergambar di denah atau foto, diukur lewat grid):
- Posisi dan panjang dinding, kolom, bukaan, poligon ruang, tangga, lift, void, simbol perabot, posisi simbol kursi.
- Tipe interior ruang kuliah (S13): plafon ekspos, sprinkler merah, lampu linear, keramik krem, dinding putih, kursi ber-tablet. Tipe ini diterapkan ke ruang yang kategorinya hipotesis.

**ESTIMATED**:
- Penempatan denah di peta (rotasi/geser) dan elevasi adegan 15,5 m.
- Skala Y.
- Tebal dinding, tebal pelat 0,25 m, plafon 3,25 m.
- Pintu 2,10 m; jendela 0,9–2,7 m; lintasan 2,7 m.
- Parapet 0,3 m, railing 1,1 m, 20 anak tangga.
- 14 nama ruang dari label sebagian.
- Material koridor dan fasad (pola, ukuran panel, penempatan per bidang).
- Posisi lampu ruang kuliah, arah hadap kursi.
- Kategori "ruang kuliah" untuk ruang tenggara.

**UNKNOWN**:
- Nama ruang tenggara.
- Arti strip bersilang X dan area berarsir di Food Tech Lab A.
- Plafon dan lantai ruang selain ruang kuliah.
- Interior lab.
- Lokasi lampu luar. Lampu luar ditampilkan hanya sebagai **ILUSTRATIF**.

---

## 6. Siang/malam dan tema

- Sumber tunggal: `theme` dari store tema OneAtma. `DayNightDriver` menganimasikan faktor `t` (0 = siang, 1 = malam) selama 1,2 s. Dengan `prefers-reduced-motion`, perubahan terjadi seketika.
- Yang berubah mengikuti `t`:
  - HDRI siang → malam, ditukar di tengah transisi;
  - matahari → cahaya bulan;
  - intensitas hemisfer;
  - emisif lampu plafon dan bloom;
  - kolam cahaya di lantai;
  - N lampu titik terdekat dari target kamera (jumlah per preset);
  - pendar kaca;
  - lampu luar ilustratif.
- Tidak ada state kamera, lantai, ruang, atau mode yang disimpan di tema. Ganti tema hanya mengubah `t`. Bukti ada di §7.3 dan uji e2e §9.

---

## 7. Bukti visual

Semua tangkapan diambil di Playwright (Chromium headless, WebGL SwiftShader), 1440 × 900, preset **Tinggi**.
- Satu halaman yang sama dipakai untuk siang lalu malam. Malam diperoleh dengan mengganti tema lewat store tema OneAtma.
- Kamera ditetapkan per sudut (koordinat adegan dari transformasi §2.2), jadi pasangan siang/malam bisa dibandingkan langsung.
- Berkas **tidak** disimpan di repo, karena ukurannya ±0,5–0,8 MB per PNG. Daftar lengkapnya ada di laporan serah-terima.

### 7.1 Denah vs 3D

- Render 3D tampak atas: mode Potongan 1,2 m, FOV 14°, jarak 330 m.
- Lima titik kontrol denah (empat sudut grid dan pusat) diproyeksikan ke layar. Render kemudian diregistrasi afine ke piksel denah, dengan **residu 0,6 cm**. Artinya kamera dan transformasi konsisten; ini bukan ukuran akurasi denah.
- Keluaran: denah | 3D berdampingan, campuran 50 %, dan zoom ruang tenggara serta halaman tengah. Dinding, kolom, tangga, bukaan, dan kursi kelas berimpit dengan garis denah.
- Temuan:
  - **C13 (baru, dicatat):** massa placeholder di bawah Lantai 4 (footprint OSM) menutupi sebagian besar halaman tengah. Denah Lantai 4 menunjukkan halaman terbuka. Bisa jadi lantai bawah memang punya podium atau bangunan di halaman (terkait C7, kantin), atau footprint OSM terlalu kasar. Tidak dikoreksi sampai denah Dasar/L1/L2 direkonstruksi.
  - **Arah kursi kelas:** simbol kursi berbentuk "[" dengan sandaran di barat, dan ada bilah hijau 3,2 m di dinding timur (f-109, kemungkinan papan tulis). Kursi dihadapkan ke timur; status tetap ESTIMATED.

### 7.2 Sudut kamera tetap (siang & malam)

| Berkas | Mode | Isi |
|---|---|---|
| `v1-gedung` | Gedung | Lantai 4 di dalam massa Gedung A, lampu luar ilustratif |
| `v2-seluruh-lantai` | Potongan 3,25 m | Seluruh lantai dari atas |
| `v3-potongan`, `v3b-potongan-utara` | Potongan 1,4 m | Sayap selatan dan sayap utara (lab pangan) |
| `v5-detail-koridor` | Potongan 2,4 m | Dinding koridor beraksen terakota, kusen pintu, kolom, kursi kelas |
| `v5b-detail-fasad` | Gedung | Tepi pelat putih, railing hitam, panel terakota, kaca gelap |
| `v4-interior-kelas` | Interior | Ruang tenggara (tipe S13) |
| `v4-interior-koridor` | Interior | Koridor |
| `v4-interior-lab` | Interior | Food Tech Lab B: netral, perabot dari simbol, tanpa interior karangan |

Kesembilan pasangan punya pose kamera **identik** siang/malam (posisi, kuaternion, FOV dibandingkan sampai 0,001).

### 7.3 Transisi tema tanpa kehilangan state

Uji dilakukan di mode Interior, ruang tenggara terpilih, setelah pengguna menoleh dari pose bawaan. Tema diganti lewat **tombol tema di header**.

| Tahap | t malam | Tema `dark` | Store (tempat, lantai, ruang, mode, potong, preset, lampu) | URL | Pose kamera |
|---|---:|---|---|---|---|
| Siang | 0 | tidak | sama | sama | sama |
| Tengah transisi | 0,25 | ya | sama | sama | sama |
| Malam | 1 | ya | sama | sama | sama |
| Siang lagi | 0 | tidak | sama | sama | sama |

Uji e2e `detail` mengulang pemeriksaan ini di mode Potongan (§9.1).

---

## 8. Kendala dan masalah tersisa

1. **Pintu**: arah ayun belum diekstrak, sehingga semua daun digambar tertutup. 11 bukaan pintu lebar (> 2,4 m) tidak diberi daun. 19 bukaan di garis parapet diabaikan karena terhubung ke teritis, bukan ruang.
2. **13 bukaan** mendapat dinding inang geometris yang berbeda dari `wallId` hasil ekstraksi (daftar di keluaran `check-geometry`).
3. **5 batang abu-abu tipis** (f-016, f-020, f-029, f-077, f-143) berada di luar poligon ruangnya. Kemungkinan simbol yang menempel di dinding. Tetap dirender pada posisi denah.
4. **Ruang tenggara**: label dan sebagian simbol kursi tertutup ikon Wi‑Fi. Jumlah kursi (20) adalah **batas bawah** yang terlihat, bukan jumlah sebenarnya.
5. **Toilet Pria**: bilik-bilik tidak dipisah menjadi ruang tersendiri.
6. **Label tidak terbaca** di 2 ruang (kategori `unknown`) dan 11 label sebagian.
7. **Strip bersilang X** di sisi barat koridor: arti UNKNOWN (void? skylight?). Ditampilkan sebagai zona netral tanpa lantai.
8. **Selisih OSM sisi tenggara** 5–8 m (§2.2).
9. **Interior**: belum ada deteksi tabrakan dinding. Kamera bisa menembus dinding dengan panah/WASD. Ini dinyatakan di panel. *(Sudah diatasi 17 Desember 2026: lihat `REKONSTRUKSI-SEMUA-LANTAI.md` §6.4.)*
10. **Fasad**: hanya Lantai 4 yang rinci. Lantai lain tetap massa placeholder (di atas L4 disembunyikan pada mode Potongan dan Interior). Penempatan panel terakota per bidang ESTIMATED. Hipotesis H1/H2 dari audit belum diuji terhadap foto S11.
11. **SwiftShader** (Playwright headless) sangat lambat untuk preset Tinggi/Ultra. Angka performa §9.3 hanya pembanding relatif antarpreset, bukan ukuran GPU sebenarnya. Perangkat fisik belum diukur.
12. **Konflik yang dicatat, tidak diselesaikan**: kantin (C7), lobi 2025 (C8), jumlah lantai (C1/C9), arah foto S11 (C10), dan **C13 (baru)**: halaman tengah terisi massa OSM di bawah L4, padahal terbuka di denah L4 (§7.1). Lihat `AUDIT-VISUALISASI-GEDUNG-A.md` §4. Tidak ada yang mengubah geometri Lantai 4.
13. Denah kemungkinan dari **2020** (peta hotspot Wi‑Fi, S04). Fungsi ruang bisa sudah berubah.

---

## 9. Pengujian dan ukuran

### 9.1 Uji otomatis

| Uji | Perintah | Hasil |
|---|---|---|
| Tipe | `npx tsc -p tsconfig.app.json --noEmit` | bersih |
| Lint | `npx oxlint src/campus-map scripts/campus-map/e2e/run.cjs scripts/campus-map/floor-plans/check-geometry.ts` | 0 peringatan |
| Geometri denah dan pembangun | `node scripts/campus-map/floor-plans/check-geometry.ts` | semua lulus (§2.4) |
| End-to-end (seluruh grup, termasuk 31 skenario awal dan grup `api`) | `E2E_API_BASE=http://localhost:5198 node scripts/campus-map/e2e/run.cjs` | 92/93 pada run penuh: seluruh 84 cek lama (termasuk 31 skenario awal) dan 9 cek `detail` lulus kecuali satu cek lama "Pencarian cepat: chip Toilet" yang gagal karena klik menunggu > 30 dtk saat SwiftShader masih memproses rekonstruksi Lantai 4 dari cek sebelumnya. Grup `rooms` dijalankan ulang tersendiri: 8/8 lulus (termasuk cek tersebut). Dicatat sebagai *flaky* lingkungan uji, bukan diperbaiki dengan melonggarkan uji. |

Grup baru **`detail`** (9 skenario):
1. Rekonstruksi dimuat ke adegan.
2. Mode Potongan, `?tampilan=potongan`, dan pemulihan setelah reload.
3. Klik ruang di denah 2D → ruang terpilih dan disorot di 3D, serta `?ruang=`.
4. Klik lantai ruang di kanvas 3D → poligon denah 2D ditandai.
5. Ganti tema lewat tombol header → malam tanpa perubahan pose, state, maupun URL, lalu kembali ke siang.
6. Interior → kamera di dalam poligon ruang setinggi mata (1,2–2,2 m), plafon ekspos dibangun, label gedung disembunyikan.
7. Kembali ke Gedung memulihkan kamera orbit dan label; lampu ILUSTRATIF bisa disembunyikan dan ditampilkan.
8. Pindah ke Lantai 5 mengembalikan mode Gedung dan melepas model.
9. Tidak ada error JS.

### 9.2 Ukuran unduhan

Diukur dari build produksi ke folder sementara, bukan ke `frontend/dist`.

| Bagian | Sebelum (HEAD) | Sesudah | Kapan diunduh |
|---|---:|---:|---|
| Chunk `CampusScene` | 75 KB (gzip 21 KB) | 82 KB (gzip 23 KB) | Saat peta dibuka (seperti sebelumnya) |
| Chunk `DetailedFloorContent` (pembangun, materi, HDRI loader, postprocessing) | — | 394 KB (gzip 190 KB) | **Hanya** saat lantai berdenah dipilih |
| Chunk data `lantai-4` | — | 208 KB (gzip 27 KB) | Saat Lantai 4 dipilih (juga oleh panel denah) |
| Tekstur CC0 (`public/campus-map/textures`) | — | ±2,8 MB | Saat Lantai 4 tampil; peta normal/roughness tidak dimuat pada preset Performa |
| HDRI siang + malam | — | ±3,1 MB | Saat Lantai 4 tampil |
| Salinan denah JPG | — | 0,44 MB | Saat penampil denah 2D dibuka |

Dependensi baru: `@react-three/postprocessing` ^3.2.2 dan `postprocessing` ^6.39.6. Keduanya kompatibel dengan three 0.187, R3F 9, dan React 19, tanpa konflik peer saat instalasi.

### 9.3 Performa per preset

Diukur di SwiftShader: rasterizer **CPU**, kanvas 1014 × 640, DPR 1. Tiap preset diukur 5 frame setelah 2 frame pemanasan, dengan `gl.info.autoReset = false` agar semua pass efek ikut terhitung, dan sinkron GPU lewat `readPixels`. Segitiga termasuk seluruh adegan kampus.

| Tampilan | Preset | Waktu frame (median) | Draw call | Segitiga | Tekstur | Program shader |
|---|---|---:|---:|---:|---:|---:|
| Seluruh lantai (Potongan 3,25 m) | Performa | 226 ms | 42 | 81 917 | 13 | 45 |
| | Seimbang | 347 ms | 45 | 81 920 | 37 | 59 |
| | Tinggi | 824 ms | 75 | 82 104 | 61 | 66 |
| | Ultra | 1 145 ms | 74 | 82 103 | 59 | 76 |
| Interior ruang kuliah | Performa | 226 ms | 54 | 87 466 | 13 | 76 |
| | Seimbang | 439 ms | 57 | 87 469 | 37 | 80 |
| | Tinggi | 922 ms | 91 | 87 677 | 61 | 85 |
| | Ultra | 1 522 ms | 90 | 87 676 | 59 | 85 |

Heap JS ±141 MB setelah semua preset dicoba.

Cara membaca: angka milidetik di sini **bukan** performa GPU sebenarnya. Yang berguna adalah perbandingan relatifnya: Tinggi ±3,6× Performa, Ultra ±5–6,7× Performa. Itu didominasi AO dan multisampling, sedangkan jumlah segitiga dan draw call tetap kecil. Karena adegan memakai `frameloop="demand"`, frame hanya digambar saat ada perubahan. Pengukuran di perangkat fisik (laptop iGPU, ponsel menengah) belum dilakukan; ini prasyarat sebelum preset Otomatis menaikkan tier.

---

## 10. Keputusan yang dibutuhkan sebelum lanjut

1. **Terima hasil pilot Lantai 4 dan izinkan commit.** Belum ada commit atau push.
2. **Arah kursi kelas (timur) dan kategori "ruang kuliah" untuk ruang tenggara**: terima sebagai hipotesis berlabel, atau minta konfirmasi dari pihak gedung (nama ruang dan arah papan tulis).
3. **Konflik C13 (halaman tengah)**: biarkan massa OSM apa adanya sampai lantai bawah direkonstruksi (usulan), atau sembunyikan massa di area halaman saat mode rinci. Opsi kedua adalah asumsi.
4. **Lantai berikutnya** yang punya denah: L5, L1, L2, Dasar. Usulan urutan: L5 (bentuk paling mirip L4), lalu L1 (lobi; konflik C8), lalu Dasar/L2. L3 dan L6–L8 tetap tidak direkonstruksi.
5. **Bukti visual di repo**: simpan sebagian kecil screenshot (JPEG, ±1–2 MB total) di `docs/campus-map/img/` atau tidak.
6. **Fase berikutnya untuk interior**: deteksi tabrakan dinding, arah ayun pintu dari denah, dan pengukuran performa di perangkat fisik.
7. **Data dari pemilik gedung** (lihat audit §9): foto koridor, lab, dan fasad per sisi; nama ruang tenggara; tinggi plafon; jenis lantai koridor.
