# Rekonstruksi Denah Gedung A (Kampus 3 BSD): Audit & Rencana

Status: **Milestone 1 — audit, inventaris, rencana** (2026-12-14).
Inventaris mesin-baca: [`frontend/src/campus-map/data/bsd/floor-plans/source-inventory.json`](../../frontend/src/campus-map/data/bsd/floor-plans/source-inventory.json).

Dokumen ini menjelaskan apa yang **benar-benar** ada di sumber denah, apa yang bisa direkonstruksi dengan akurat, dan apa yang tidak. Visual referensi (cutaway isometrik, kampus siang/malam) hanya acuan gaya. Tidak ada data dari gambar referensi itu yang dipakai.

---

## 1. Audit implementasi yang ada

| Bagian | Keadaan sekarang | Dampak untuk rekonstruksi denah |
|---|---|---|
| Rute | `/peta-kampus` publik (layout Visitor), `/peta-kampus/kelola` terproteksi `tenant_profile.update` | Fitur denah ikut publik dan read-only; alat kalibrasi/koreksi hanya di `/kelola`. |
| Data Gedung A | `data/bsd/places.ts`: 9 level (`lantai-dasar`…`lantai-8`), ruang dari S04 dengan `position: null`, `planUrl: null`; massing 9 × 4,0 m ESTIMATED | Elevasi & tinggi lantai diganti nilai dari denah; ruang S04 tetap ada sebagai daftar, tidak dipaksa ke poligon. |
| Geometri | `lib/sceneGeometry.ts`: data lokal x = timur, y = utara; scene `(x, elev, −y)` | Sama dengan konvensi brief (X = timur, Y = elevasi, Z = utara–selatan, 1 unit = 1 m). Denah cukup ditransformasi ke koordinat lokal kampus. |
| Model | Placeholder dari footprint OSM + manifest GLB opsional (LOD, cache, Draco/KTX2) | Gedung A berdenah menjadi modul geometri prosedural per lantai (tanpa GLB), dimuat lazy per lantai. |
| Tema | `CampusScene` menerima `theme` dari `useThemeStore` aplikasi; palet di `lib/sceneTheme.ts` | Siang/malam (Milestone 4) diturunkan dari store ini. Tidak ada state tema baru. |
| Uji | `scripts/campus-map/e2e/run.cjs`, 84 cek di 14 grup (termasuk 31 skenario awal) | Grup baru untuk denah ditambahkan; grup lama dipertahankan. |

## 2. Inventaris sumber (`denah/`)

| Berkas | Lantai | Elevasi tertulis | Ukuran (px) | Kalibrasi | Kepercayaan |
|---|---|---|---|---|---|
| `Lantai-Dasar-BSD3.jpg` | Lantai Dasar | −3.50 | 3586×3389 | grid bersama, 0,3824 px/cm, residu ≤ 3,9 cm | MEDIUM |
| `Lantai-1-BSD3.jpg` | Lantai 1 | ±0.00 | 3586×3390 | grid bersama, 0,4169 px/cm, residu ≤ 2,8 cm | MEDIUM |
| `Lantai-2-BSD3.jpg` | Lantai 2 | +5.00 | 3586×3390 | **rantai dimensi tertulis**, 0,3904 px/cm, residu ≤ 10,2 cm | HIGH |
| `Lantai-4-BSD3.jpg` | Lantai 4 | +12.00 | 4767×3390 | grid bersama, 0,3898 px/cm, residu ≤ 1,8 cm | HIGH |
| `Lantai-5-BSD3.jpg` | Lantai 5 | +15.50 | 4767×3389 | grid bersama, 0,4151 px/cm, residu ≤ 2,0 cm | HIGH |

Semua berkas adalah JPEG raster satu gambar (tanpa halaman, tanpa vektor), 72 dpi, tanpa metadata asal. Isinya **denah lokasi hotspot Wi-Fi**: ikon Wi-Fi hitam besar menutupi nomor ruang. Jumlah ikon per lantai cocok dengan daftar ruang halaman S04 untuk Dasar/L1/L4/L5. Asal berkas kemungkinan S04 (2020), tetapi belum dikonfirmasi.

**Tidak tersedia:** denah Lantai 3, 6, 7, 8 dan atap.

### Yang tergambar (bisa direkonstruksi)

Dinding (garis tebal), kolom (kotak terisi), pintu beserta busur ayunnya, tangga (anak tangga dan arah naik), lift (kotak bersilang), kaca fasad, sanitair, label fungsi ruang dengan elevasi, void halaman tengah, serta simbol perabot (kursi kuliah, meja lab/komputer, kitchen set, loker).

### Yang tidak tergambar

Tebal dinding dalam angka, lebar bukaan, tinggi plafon, ambang dan kusen, potongan, tampak, material, panah utara, dan nama as grid.

## 3. Kalibrasi

1. **Rantai dimensi Lantai 2** (tepi bawah): 227,5 · 572,5 · 800 · 800 · 800 · 800 · 400 · 400 · 400 · 400 · 800 cm = **64,00 m** antara 12 as vertikal.
2. **Grid bersama.** Profil piksel abu-abu muda (garis as) pada kelima denah menunjukkan pola 12 as X yang identik. Skala tiap denah didapat dari regresi linear posisi as (px) terhadap offset tertulis (cm). Residu maksimum 1,8–10,2 cm.
3. **As Y (utara–selatan).** Tidak ada dimensi tertulis. Jarak diukur dengan skala X (asumsi isotropik) dan memberi 15 as dengan pola sama di kelima lantai. Sebaran antar-lantai ≤ 0,10 m, sehingga asumsinya konsisten, tetapi statusnya tetap **ESTIMATED**.
4. **Origin bersama:** perpotongan as X1 × Y1 (barat laut). Setiap denah punya `pxPerCm` dan posisi as sendiri. Lantai berbeda **tidak** dipaksa sama: hanya as struktur yang dipakai sebagai acuan bersama, sedangkan dinding dan ruang tetap dari denahnya masing-masing.
5. **Penempatan di kampus:** sumbu bangunan diputar −14,2° (bearing sisi timur footprint OSM way/722992904). Posisi origin terhadap footprint OSM akan ditentukan di Milestone 2 dengan overlay dan dicatat sebagai ESTIMATED.

## 4. Konflik & ketidakpastian

| ID | Topik | Keterangan |
|---|---|---|
| C1 | Jumlah lantai | S01: 8; OSM: 9; denah: Dasar + L1… (Dasar + L1–L8 = 9 level). L6–L8 tanpa denah. |
| C2 | Tinggi lantai | Massing lama 9 × 4,0 m bertentangan dengan elevasi denah −3,5 / 0 / +5 / +12 / +15,5. |
| C3 | Nomor ruang | Denah memakai nama fungsi; S04 memakai kode (A102…). Tidak ada tabel padanan. |
| C4 | Lantai 2 | S04: 15 entri, denah: 5 ikon Wi-Fi — belum terjelaskan. |
| C5 | Lebar bangunan | 64,0 m antar-as (tertulis) vs ±63 m footprint OSM (termasuk fasad). Selisih 1–2 m, dalam toleransi tracing OSM. |
| C6 | Usia data | Kemungkinan 2020; fungsi ruang bisa sudah berubah. |

Simbol yang artinya tidak tertulis, sehingga tidak ditafsirkan sebagai fakta:
- strip bersilang X memanjang di sisi barat inti timur (L1, L2, L4, L5), kemungkinan void/skylight;
- blok hitam pejal di tenggara L2;
- area arsir di sayap utara L4.

## 5. Rencana rekonstruksi

### Model data (per lantai, `floor-plans/<floor-id>.json`)

- `source`: berkas, sha256, `pxPerCm`, as X/Y dalam px, transform px → meter bangunan.
- `walls[]`: id stabil (`<floor>-w-<n>` dari urutan geometri, bukan indeks tampilan), polyline meter, `thickness` (diukur dari piksel; ESTIMATED), `kind` (exterior/interior/partition/core).
- `openings[]`: pintu dan jendela dengan `wallId`, posisi sepanjang dinding, lebar terukur, arah ayun (dari busur pintu), `heightM: null` bila tidak diketahui.
- `rooms[]`: id stabil (`lantai-1-r-lobby-utama`, …), poligon, label persis seperti di denah, kategori, luas terhitung, `labelStatus` (`clear` / `partial` / `obscured`), dan `s04Code: null` bila padanan tidak terbukti.
- `columns[]`, `stairs[]`, `lifts[]` (id vertikal bersama lintas lantai: `lift-1`, `fire-lift-1…3`, `tangga-1/2`, `fire-stairs-1…3`), `voids[]`.
- `furniture[]`: hanya simbol yang memang tergambar di denah, bertanda `source: "plan-symbol"`. Tidak ada perabot karangan.
- `confidence` untuk setiap elemen: OBSERVED (tergambar dan terukur), ESTIMATED (turunan asumsi), UNKNOWN.

### Ekstraksi (semi-otomatis + verifikasi)

1. Skrip dev (`scripts/campus-map/floor-plans/`, Python 3 + Pillow; bukan bagian build) mengambil garis as, kolom (kotak terisi pada perpotongan as), dan kandidat dinding (run piksel gelap horizontal/vertikal, disnap ke grid 5 cm).
2. Ruang ditetapkan sebagai poligon yang dibatasi dinding. Label dibaca manual dari tile yang diperjelas, lalu dicocokkan ke poligon berdasarkan posisi label.
3. Validasi: geometri hasil ekstraksi dirender ulang di atas raster asli (overlay). Selisih per dinding dilaporkan; dinding dengan selisih > 15 cm ditandai untuk ditinjau.

### Urutan milestone

| Milestone | Isi |
|---|---|
| **2** | Penampil denah sumber (raster asli + grid + opacity) dan transform terkalibrasi. Rekonstruksi **Lantai 4** sebagai lantai representatif: dinding paling lengkap, label hampir semua terbaca, hanya 1 ikon Wi-Fi. Diagnostik overlay di `/kelola`. |
| **3** | Lantai Dasar, 1, 2, 5. Lantai 3/6/7/8 tetap massing tanpa interior (berlabel "denah tidak tersedia"). Eksplorasi ruang (sorot, info, fokus, isolasi, potongan), sinkronisasi 2D ↔ 3D, dan mode tampilan (denah, 3D, isometrik, exploded). |
| **4** | Siang/malam dari `useThemeStore`. Konfigurasi lampu (id, tipe, posisi, intensitas, …): lampu luar hanya di posisi bersumber atau bertanda ilustratif. Lampu interior per ruang berdenah. |
| **5** | Optimasi (lazy per lantai, instancing kolom/perabot, dispose), uji (ingestion, geometri, navigasi, tema, regresi desktop/mobile), dan dokumentasi `floor-plans/README.md` + laporan rekonstruksi. |

## 6. Data yang dibutuhkan dari pemilik gedung

Bila tersedia, data berikut menaikkan status ESTIMATED menjadi VERIFIED:
- denah CAD/PDF vektor semua lantai, termasuk L3, L6–L8 dan atap;
- potongan dan tampak;
- daftar nomor ruang terbaru;
- panah utara dan titik ikat koordinat.
