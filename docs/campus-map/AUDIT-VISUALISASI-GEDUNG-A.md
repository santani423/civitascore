# Gedung A Kampus 3 BSD: Audit Rekonstruksi Arsitektural & Rencana Visualisasi Realistis

Status: **Fase 1 (audit & rencana)**, 15 Desember 2026. Belum ada perubahan kode.
Dokumen ini melanjutkan [REKONSTRUKSI-DENAH-GEDUNG-A.md](REKONSTRUKSI-DENAH-GEDUNG-A.md) (Milestone 1: inventaris denah, kalibrasi grid, model data).
Isi dokumen itu tidak diulang di sini, hanya dirujuk.

Ditulis untuk pemilik proyek dan tim pengembang peta kampus 3D, sebagai dasar persetujuan sebelum kode besar ditulis.

---

## 0. Ringkasan

1. **Denah sumber tidak berubah.** Kelima berkas di `denah/` diperiksa ulang secara visual dan sha256-nya sama dengan inventaris M1. Yang tersedia hanya denah Lantai Dasar, 1, 2, 4 dan 5. Denah Lantai 3, 6, 7, 8 dan atap tetap tidak ada.
2. **Ditemukan bukti visual resmi yang sebelumnya belum ada di paket referensi:**
   - foto eksterior Gedung A di Sustainability Report 2024 (Gambar 3) dan di halaman resmi Kampus BSD;
   - site plan konstruksi kampus (Gambar 2, resolusi rendah);
   - foto interior ruang kelas dan kantin (2024);
   - pernyataan tertulis "koridor dengan dinding bergaya terakota di setiap lantai".
3. **Fasad asli tidak berupa dinding kaca.** Foto menunjukkan bidang beton/plester putih, galeri dengan railing baja hitam di setiap lantai, panel terakota (bilah horizontal dan bidang vertikal tinggi), serta kaca gelap di lantai dasar. Gambar referensi bergaya kaca yang dilampirkan bertentangan dengan bangunan nyata. Gambar itu hanya dipakai sebagai acuan **kualitas render**, bukan acuan bentuk.
4. **Interior ruang kelas punya bukti foto.** Ciri-cirinya: plafon ekspos dengan pipa sprinkler merah, lampu linear gantung dan proyektor gantung; keramik krem berukuran besar; dinding putih; kursi kuliah berlengan meja; meja dosen putih; AC split. Karena itu ruang kuliah bisa diberi interior bersumber, bukan karangan.
5. **Hal yang tidak bisa dibuat dengan jujur dari sumber yang ada:**
   - posisi lampu luar (jalan, taman, parkir);
   - isi laboratorium tertentu, selain simbol perabot pada denah;
   - interior Lantai 3 dan 6–8;
   - letak kantin pada denah;
   - tinggi plafon, ambang dan kusen (hanya bisa ESTIMATED).
6. **Batas "fotorealistik" di browser.** Target yang realistis adalah kualitas *real-time archviz*: PBR, pencahayaan lingkungan (IBL), ambient occlusion, bayangan lembut yang dirender sekali, dan tone mapping. Kualitas *path tracing* seperti Cycles tidak tercapai di browser. Klaim kualitas hanya dibuat dengan bukti screenshot.
7. **Rekomendasi:** mulai Fase 2 dengan **Lantai 4**, lantai yang dindingnya paling lengkap dan labelnya hampir semua terbaca. Rig cahaya siang/malam dasar dimajukan ke Fase 2, karena material harus dikalibrasi dalam kedua kondisi sejak awal.

---

## 1. Audit implementasi yang ada terhadap brief

| Area brief | Keadaan sekarang | Bisa dipakai ulang | Celah |
|---|---|---|---|
| Rute & arsitektur | `/peta-kampus` publik, `/peta-kampus/kelola` admin. Modul `frontend/src/campus-map/`. three.js hanya dimuat di chunk lazy | Semua. Brief meminta perluasan, bukan penulisan ulang | — |
| Data Gedung A | `data/bsd/places.ts`: 9 level, ruang dari S04 tanpa posisi. Massing 9 × 4,0 m ESTIMATED | Daftar level & ruang S04, mekanisme `Fact`/confidence | Elevasi harus diganti nilai dari denah (konflik C2 di M1) |
| Geometri | `lib/sceneGeometry.ts`: ekstrusi footprint, pita, pagar. Konvensi lokal x = timur, y = utara; scene `(x, elev, −y)` | Konvensi koordinat, util ekstrusi | Belum ada dinding berbukaan, pelat berlubang, pintu, jendela, tangga |
| Mode A (kampus) | `CampusScene`: tanah/jalan OSM, vegetasi instanced (ilustratif), massing placeholder, rute, label DOM, LOD garis lantai | Seluruh lapisan tapak, rute, label, picking | Material warna polos tanpa tekstur. Belum ada langit, IBL, atau preset kamera "pintu masuk" dan "fasad". Belum ada kamera ortografik |
| Mode B (potongan/exploded) | Isolasi lantai: pita lantai oranye pada massing | Alur `selectedFloorId` | Belum ada exploded view, bidang potong, maupun dinding atau ruang nyata |
| Mode C (jelajah interior) | Tidak ada | — | Seluruhnya baru: kamera orang pertama, kolisi, transisi ruang |
| Pemilihan ruang | `selectedRoomId` di store dan URL `ruang=`. `RoomMarker` hanya untuk ruang berposisi (saat ini tidak ada) | Store, URL, panel `PlaceDetail`, pencarian | Ruang belum punya poligon. Belum ada sorotan batas ruang, isolasi, atau tombol "Masuk ruang" |
| Denah 2D | `FloorInfo.planUrl = null` | Kolom `planUrl` sudah disiapkan | Penampil, overlay, opacity, diagnostik |
| Tema | `CampusMapShell` membaca `useThemeStore` dan meneruskan `theme` ke kanvas. Kanvas **tidak** di-remount saat tema berganti (`sceneKey` hanya berubah saat pemulihan crash) | Ini syarat "tanpa state tema baru" dan "navigasi tidak reset", jadi sudah terpenuhi | Pergantian palet masih instan. Mode gelap hanya palet gelap, belum adegan malam dengan lampu |
| Pencahayaan | 1 hemisphere + 1 directional. Bayangan dirender sekali (`ShadowBaker`) | `ShadowBaker`, `frameloop="demand"` | Belum ada langit, IBL, lampu titik/spot, maupun emisif |
| Material | `meshStandardMaterial` warna polos. `modelEnvironment` (RoomEnvironment) hanya untuk GLB | — | Belum ada pustaka PBR maupun tekstur |
| Post-processing | Tidak ada. `@react-three/postprocessing` tidak terpasang | — | AO, SMAA, bloom malam, tone mapping |
| Kinerja | Tier `low/medium/high` (`lib/device.ts`), DPR adaptif, LOD drei, cache GLB, dispose | Semua | Preset Performance/Balanced/High/Ultra yang bisa dipilih pengguna, lazy load per lantai |
| Fallback | `CampusFallback` saat WebGL tidak ada | Ya | Penampil denah 2D bisa menjadi fallback yang berguna |
| Uji | `scripts/campus-map/e2e/run.cjs`: 84 cek (termasuk 31 skenario awal), Playwright + SwiftShader | Harness, helper `store()`, `waitReady`, screenshot | Grup baru per fase. Belum ada vitest; uji geometri murni dijalankan lewat skrip Node |
| Alat 3D | Blender, toktx/basisu dan gltf-transform **tidak terpasang**. ffmpeg, pdftotext/pdfimages dan Python 3 + Pillow tersedia (tanpa numpy) | — | Tekstur KTX2 dan baking lightmap butuh alat tambahan (lihat §8) |

---

## 2. Sumber

### 2.1 Denah (pemeriksaan ulang 15 Desember 2026)

Ringkasan inventaris M1 tetap berlaku (detail di `frontend/src/campus-map/data/bsd/floor-plans/source-inventory.json`):

| Berkas | Lantai | Elevasi tertulis | Kalibrasi | Penghalang |
|---|---|---|---|---|
| `Lantai-Dasar-BSD3.jpg` | Dasar | −3.50 | grid bersama, residu ≤ 3,9 cm | 12 ikon Wi-Fi (nomor ruang kuliah) |
| `Lantai-1-BSD3.jpg` | 1 | ±0.00 | grid bersama, residu ≤ 2,8 cm | 13 ikon Wi-Fi |
| `Lantai-2-BSD3.jpg` | 2 | +5.00 | **rantai dimensi tertulis** 64,00 m | 5 ikon Wi-Fi |
| `Lantai-4-BSD3.jpg` | 4 | +12.00 | grid bersama, residu ≤ 1,8 cm | 1 ikon Wi-Fi |
| `Lantai-5-BSD3.jpg` | 5 | +15.50 | grid bersama, residu ≤ 2,0 cm | 1 ikon Wi-Fi |

Pemeriksaan visual ulang menambah catatan berikut:
- **Bentuk bangunan:** huruf C yang terbuka ke barat. Sayap utara dan sayap selatan masing-masing terdiri dari dua baris ruang dengan koridor di tengah. Inti timur memuat koridor, Tangga 1 dan 2, Lift 1, tiga fire stairs/lift dan toilet. Halaman tengah tidak berlantai di Lantai 1 ke atas. Di Lantai Dasar, halaman itu berupa plaza berpaving (−3.85) dengan dua bak tanaman dan simbol pohon.
- **Yang tergambar jelas:**
  - pintu tunggal dan ganda beserta busur ayunnya; arah ayun bisa dibaca;
  - anak tangga dan arah naik;
  - kotak lift bersilang;
  - bilik toilet;
  - simbol perabot berwarna hijau: kursi kuliah berderet, meja lab, meja komputer, kitchen set, loker, meja bundar dan heksagonal.
- **Strip luar di sisi utara dan selatan fasad.** Strip ini berupa garis ganda dengan deretan persegi kecil. Artinya tidak tertulis. Foto fasad (S12) menunjukkan galeri berrailing di setiap lantai, sehingga strip ini **kemungkinan** tepi galeri/teritis (hipotesis H2, ESTIMATED).

### 2.2 Bukti visual baru dari sumber resmi

Semua bukti di bawah **tidak disalin ke repo**. Yang dicatat hanya URL, halaman dan isinya. Paket referensi menyatakan hak cipta foto harus dicek sebelum direproduksi. Foto dipakai sebagai acuan pemodelan, bukan ditampilkan di aplikasi.

| ID | Sumber | Isi | Yang bisa diambil | Status |
|---|---|---|---|---|
| **S01-resmi** | Sustainability Report 2024, PDF resmi: `https://www.atmajaya.ac.id/id/media/sustainability-report-2024.pdf` (80 halaman). Sebelumnya hanya ada mirror Scribd | Pengganti S01 | Luas lahan, inventaris gedung (Gedung A 8 lantai, 30.875 m²) | VERIFIED (dokumen resmi) |
| **S10** | SR2024 hlm. 14, **Gambar 2 "Site Plan BSD Campus"**. Gambar kerja "SITE PLAN A00-02, UAJ3, FOR CONSTRUCTION", Tahap 1. Disematkan hanya 605 × 394 px | Gedung A berbentuk C di barat laut tapak; jalan lingkar; garis kontur; area olahraga di timur | Cek silang tata letak dan arah bangunan. Kontur menunjukkan tapak **tidak datar**. Terlalu kecil untuk tracing | OBSERVED (rencana konstruksi, bukan as-built) |
| **S11** | SR2024 hlm. 15, **Gambar 3 "Buildings in the BSD Campus Area"**, foto atas (580 × 870 px untuk seluruh kolase) | Gedung bertingkat dengan tepi pelat putih; railing baja hitam menerus di tiap lantai; sirip vertikal gelap; panel bilah terakota horizontal di beberapa lantai bawah sayap kiri; bidang terakota vertikal setinggi bangunan; lantai dasar berkaca gelap dengan rangka/kanopi baja gelap; kanopi pejalan kaki; blok kanan putih berbalkon dengan pita terakota di atas | Bahasa fasad: ritme pelat, railing, terakota, kaca dasar | OBSERVED (foto, tanpa skala, arah pandang tidak dicatat) |
| **S12** | Halaman resmi Kampus BSD (`/en/pages/bsd_ref`), `FOTOBSD.jpg` | Pandangan jauh dari jalur lari: massa putih ±8 lantai, pita jendela horizontal berkaca gelap, blok sudut dan pita atap terakota | Proporsi massa dan warna. Mendukung S11 | OBSERVED |
| **S13** | Halaman resmi "Ruang Kelas" (`narasi-fasilitas-ruang-kelas`), 2 foto (XMP 2024-11-08) | Plafon **ekspos** dengan pipa sprinkler merah, kabel tray, lampu linear gantung, proyektor gantung; dinding putih; keramik krem ±60 cm; papan tulis putih memanjang dan layar proyektor; kursi kuliah berlengan meja (rangka hitam, logo UAJ); meja dosen putih; AC split; salib di dinding | Material dan perabot **tipe** ruang kuliah | OBSERVED (ruang tidak teridentifikasi) |
| **S14** | Halaman resmi "Kantin BSD" (`narasi-fasilitas-kantin-bsd`), 2 foto (2024) | Rangka baja hitam bentang lebar, atap metal dengan panel tembus cahaya, lampu TL gantung, lantai paving blok, meja/kursi campuran, teras berrailing baja ke arah taman. Teks: "Location: BSD Campus – Building A, AG Level" | Kantin ada di level AG (= Lantai Dasar) | OBSERVED. **Letaknya pada denah UNKNOWN** (C7) |
| **S15** | SR2024 hlm. 32: Gambar 14 dan teks §2.2 | Ruang dengan plafon ekspos dan saluran udara, kursi kuliah. Teks: "Koridor dengan dinding bergaya terakota di setiap lantai" | Koridor bernuansa terakota | Teks VERIFIED; tampilan UNKNOWN |
| S16 | SR2024 hlm. 15: dua tautan YouTube (`Kbavs-O61og`, `A1aQBFsZIlQ`) | Video kampus | Kandidat bukti fasad, lobi dan koridor | **Belum ditinjau** |

### 2.3 Referensi gaya dari pengguna (4 gambar terlampir)

| Gambar | Yang diambil | Yang **tidak** diambil |
|---|---|---|
| 1–2: kampus kaca, siang hari (watermark vvism.in, kemungkinan hasil AI) | Kualitas cahaya siang yang lembut, kedalaman, rumput dan semak bertekstur, pejalan kaki sebagai skala (opsional, ilustratif) | Fasad dinding kaca. Bertentangan dengan S11/S12 |
| 3: cutaway isometrik gedung (bdp.com) | Keterbacaan potongan: dinding terpotong rata dengan tepi tebal, lantai bertekstur, perabot berwarna lembut, vegetasi di sekeliling | Kubah, ornamen dan warna fasad |
| 4: cutaway apartemen (fiverr.com) | Material lantai kayu dan keramik yang hangat, kontak bayangan perabot, tinggi potong dinding ±1,2 m | Perabot residensial |

### 2.4 Klaim sekunder (belum terverifikasi)

- Cuplikan hasil pencarian untuk advertorial The Jakarta Post (23 Agustus 2017) menyebut "bangunan pusat 8 lantai ditambah satu lantai basement". Halaman aslinya menolak diakses (HTTP 403), jadi klaim ini belum dibaca langsung.
- Judul berita rm.id (Mei 2025) menyebut peresmian "Lobi Carlo Acutis" di kampus BSD. Isinya belum dibaca.

---

## 3. Matriks rekonstruksi: elemen, sumber, status

Label status mengikuti definisi brief. Penerapannya pada set sumber ini:
- **VERIFIED:** angka yang tertulis pada denah atau dokumen resmi.
- **OBSERVED:** tergambar pada denah atau foto; posisinya diukur lewat grid terkalibrasi.
- **ESTIMATED:** turunan dari asumsi.
- **UNKNOWN:** tidak ada sumber.

Dinding yang ditrace **tidak** dinaikkan ke VERIFIED, karena ada tiga keterbatasan: skala utara–selatan tidak tertulis, asal denah belum dikonfirmasi, dan data kemungkinan dari 2020. Selain status, setiap aset dekoratif membawa bendera terpisah `illustrative: true`. Bendera ini ditampilkan di legenda dan panel ruang.

| Elemen | Sumber | Status | Aturan pemodelan |
|---|---|---|---|
| Grid X (12 as, 64,00 m) | Rantai dimensi L2 | VERIFIED | Acuan semua lantai |
| Grid Y (15 as, 73,73 m) | Piksel dengan skala X (isotropik) | ESTIMATED | Sebaran antarlantai ≤ 0,10 m |
| Elevasi Dasar/1/2/4/5 | Label pada denah | VERIFIED | −3,50 / ±0,00 / +5,00 / +12,00 / +15,50 |
| Elevasi L3 | — | ESTIMATED | +8,50 (L2–L4 dibagi rata) |
| Elevasi L6–L8, atap | — | ESTIMATED | Langkah 3,5 m seperti L4→L5: +19,0 / +22,5 / +26,0 / atap ±29,5 |
| Tebal pelat | — | ESTIMATED | Parameter, nilai awal 0,25 m |
| Dinding: posisi & panjang | Denah | OBSERVED | Toleransi overlay ≤ 15 cm (rencana M1) |
| Dinding: tebal | Piksel (±2,5 cm/px) | ESTIMATED | Dibulatkan ke 5 cm |
| Kolom | Denah (kotak terisi pada as) | OBSERVED | Instanced |
| Pintu: posisi, lebar, arah ayun | Denah | OBSERVED | Tinggi 2,10 m ESTIMATED |
| Bukaan/kaca fasad: posisi | Garis fasad pada denah | OBSERVED | Ambang/kepala ESTIMATED; pola diselaraskan dengan S11/S12 |
| Tangga | Denah (anak tangga, arah, bordes) | OBSERVED | Tinggi anak tangga = tinggi lantai ÷ jumlah anak tangga terhitung (ESTIMATED) |
| Lift & shaft | Denah | OBSERVED | Shaft menerus semua lantai |
| Void halaman tengah | Denah | OBSERVED | Pelat berlubang |
| Strip bersilang X di sisi koridor timur | Denah | UNKNOWN (arti) | Digambar netral, diberi label "simbol belum diketahui" |
| Plafon ruang kuliah | S13 | OBSERVED (tipe) | Plafon ekspos, pipa dan lampu linear. Dipasang di ruang berlabel R. KUL. dan ditandai "tipe dari foto, ruang spesifik belum dicek" |
| Plafon ruang lain | — | UNKNOWN | Pelat datar polos netral |
| Lantai ruang kuliah | S13 | OBSERVED (tipe) | Keramik krem ±60 cm |
| Lantai koridor, lobi, lab | — | UNKNOWN | Keramik netral, ditandai ESTIMATED |
| Dinding koridor | S15 (teks) | VERIFIED (ada); tampilan UNKNOWN | Aksen terakota pada dinding koridor, tampilan ESTIMATED |
| Fasad: pelat, railing, terakota, kaca dasar | S11, S12 | OBSERVED (bahasa) | Penempatan per bay ESTIMATED, dicocokkan dengan foto (hipotesis H1, §4) |
| Fasad L6–L8 | S11/S12 (massa) | ESTIMATED | Ekstrusi garis luar L5 |
| Perabot dari simbol denah | Denah | Posisi OBSERVED; bentuk `illustrative` | Kecuali kursi kuliah: tipe OBSERVED (S13) |
| Lampu interior ruang kuliah | S13 | Tipe OBSERVED; posisi ESTIMATED | Baris linear sejajar papan tulis |
| Lampu interior lain | — | `illustrative` | Downlight netral |
| Lampu luar (jalan, taman, parkir) | — | UNKNOWN | Perlu keputusan (§8, D4) |
| Lanskap halaman (Lantai Dasar) | Denah | OBSERVED | Bak tanaman, simbol pohon, elevasi −3,85 / −3,70 / −3,20 |
| Terrain kampus | S10 (kontur, resolusi rendah) | UNKNOWN | Tetap datar sampai ada site plan resolusi tinggi |
| Kantin | S14 | Ada, letak UNKNOWN | Tidak dimodelkan sampai letaknya pasti |

---

## 4. Konflik & ketidakpastian baru

Nomor C1–C6 ada di dokumen M1.

| ID | Topik | Keterangan |
|---|---|---|
| C7 | Kantin | S14: "Building A, AG Level". Denah Lantai Dasar (2020) tidak punya label kantin. Halaman tengah di denah berupa plaza berpaving, sedangkan foto kantin menunjukkan rangka baja di atas paving. Bisa jadi kantin dibangun setelah 2020 di halaman. Status: hipotesis, UNKNOWN |
| C8 | Lobi berubah | Lobi Carlo Acutis diresmikan 2025 (judul berita). Interior lobi Lantai 1 bisa berbeda dari denah 2020 |
| C9 | Jumlah lantai | Cuplikan Jakarta Post (sekunder, belum terbaca) "8 lantai + basement" mendukung Dasar = basement, total 9 level. Ini konsisten dengan S01 "8 lantai" bila basement tidak dihitung. C1 belum ditutup, tetapi makin kuat |
| C10 | Arah pandang foto S11 | Tidak tercatat. **Hipotesis H1:** foto diambil dari barat ke halaman terbuka C. Sayap kiri adalah sayap utara (lobi berkaca gelap dan kanopi drop-off), bidang terakota tinggi adalah inti timur di seberang halaman, blok kanan adalah sayap selatan. Diuji di Fase 5 dengan menyamakan massing ke foto |
| C11 | Site plan S10 | "FOR CONSTRUCTION, Tahap 1" adalah rencana, bukan kondisi terbangun. Resolusinya terlalu rendah untuk tracing |
| C12 | Gambar gaya vs nyata | Gambar 1–2 (kaca penuh) bertentangan dengan S11/S12. Bangunan dimodelkan mengikuti S11/S12 |
| C13 | Halaman tengah di bawah Lantai 4 | Ditemukan saat pilot Fase 2 (16 Des 2026). Footprint OSM "Gedung Utama" (massa placeholder) menutupi sebagian besar halaman tengah hingga muka Lantai 4, padahal denah Lantai 4 menunjukkan halaman terbuka. Bisa jadi ada podium atau bangunan di lantai bawah (terkait C7), atau footprint OSM terlalu kasar. Dicatat, tidak dikoreksi, sampai denah Dasar/L1/L2 direkonstruksi. Lihat `REKONSTRUKSI-LANTAI-4.md` §7.1 |

---

## 5. Penilaian jujur terhadap target brief

| Permintaan brief | Bisa dipenuhi | Batasan |
|---|---|---|
| Visual mendekati Cycles/Unreal | Sebagian | Real-time PBR + IBL + AO + bayangan lembut + tone mapping. Tanpa GI terbake (Blender tidak ada), cahaya pantul hanya didekati |
| Semua lantai bisa dipilih | Ya, 9 level | 5 lantai berinterior. L3/L6–L8 hanya massa berlabel "denah tidak tersedia" |
| Setiap ruang bisa dipilih | Ruang pada 5 denah | Ruang L3/L6–L8 hanya muncul di daftar S04 tanpa poligon |
| Interior berperabot | Ruang dengan simbol perabot | Lab tanpa simbol tetap kosong dan rapi. Tidak ada peralatan lab karangan |
| Aset GLB perabot | Tidak ada aset GLB | Perabot parametrik prosedural (berbevel, PBR, instanced). Jalur GLB yang sudah ada tetap bisa menggantinya nanti |
| Lampu jalan & taman yang menerangi | Secara teknis ya | Posisi tidak bersumber. Harus ilustratif dan berlabel, atau ditunda (D4) |
| Jendela menyala hangat di malam hari | Ya | Untuk lantai tanpa denah, cahaya jendela bersifat ilustratif |
| Fasad realistis | Ya, bahasa fasad dari foto | Ritme per bay dan L6–L8 ESTIMATED |
| Kolisi kamera, tidak menembus dinding | Ya | Kolisi 2D terhadap segmen dinding dari data denah. Bukaan pintu menjadi celah |
| Pengukuran kinerja | Sebagian | SwiftShader (CI/headless) tidak mewakili GPU nyata. Angka akhir perlu diukur di perangkat Anda |

---

## 6. Rencana implementasi visual

### 6.1 Prinsip

- **Data dan tampilan dipisah.** Geometri dan status berasal dari JSON per lantai; material dan cahaya hanyalah lapisan tampilan. Kualitas visual tidak boleh mengubah posisi apa pun.
- Setiap elemen membawa `confidence` dan, bila perlu, `illustrative`. Panel ruang menampilkannya. Pengguna bisa menyalakan mode "warna status" yang mewarnai elemen menurut tingkat kepastiannya.
- Kode baru masuk ke chunk lazy yang sudah ada. Data lantai dimuat per lantai lewat `import()` dinamis.

### 6.2 Struktur kode (rencana)

```
frontend/src/campus-map/
  data/bsd/floor-plans/
    source-inventory.json        (ada; ditambah bukti S10–S16)
    lantai-4.json …              (baru, satu berkas per lantai berdenah)
  building/                       (baru)
    types.ts                      skema FloorPlanData (model data M1 + ceiling, finish, fixtures)
    archGeometry.ts               pembangun geometri murni (tanpa React; bisa diuji di Node)
    collision.ts                  segmen kolisi 2D + resolusi kapsul
    BuildingModel.tsx             Gedung A: lantai berdenah + massa lantai tanpa denah + fasad
    FloorModel.tsx                satu lantai: pelat, dinding, bukaan, ruang (pick), perabot
    Facade.tsx                    pelat tepi, railing, panel terakota, kaca (instanced)
    furniture/                    perabot parametrik (kursi kuliah, meja lab, meja komputer, loker, sanitair)
  render/                         (baru)
    materials.ts                  pustaka PBR + cache tekstur + dispose
    LightingRig.tsx               siang/malam, blend dari tema, pool lampu
    Effects.tsx                   post-processing bertingkat
    qualityPresets.ts             Performance / Balanced / High / Ultra
  components/
    plan/PlanViewer.tsx           denah raster asli + overlay SVG ruang + opacity + diagnostik
    ModeSwitcher.tsx, FloorStack.tsx, RoomInspector.tsx, WalkControls.tsx
  scene/CameraRig.tsx             diperluas: mode, ortografik, preset baru, orang pertama
public/campus-map/
  plans/bsd/*.jpg                 salinan byte-identik denah (dicek sha256 oleh skrip)
  textures/*.webp                 tekstur PBR CC0 (D3)
```

### 6.3 Geometri arsitektural

- **Dinding:** polyline dengan ketebalan. Setiap bukaan memecah dinding menjadi tiga bagian: segmen kiri/kanan, ambang bawah dan ambang atas. Pendekatan ini tidak memakai CSG, sehingga cepat dan deterministik. Tepi atas dinding diberi chamfer 1 cm supaya sorotan tepi terlihat.
- **Pelat:** garis luar lantai dikurangi void, shaft dan lubang tangga (`Shape` dengan hole). Tepi pelat di fasad diperlakukan sebagai elemen fasad.
- **Pintu & jendela:** kusen, daun pintu dan kaca dari komponen bersama (instanced). Daun pintu diputar sesuai arah ayun dari denah, dalam keadaan setengah terbuka hanya pada mode jelajah.
- **Tangga:** anak tangga dan bordes dari denah. Tingginya dibagi rata dari selisih elevasi. Railing ikut dibuat.
- **Penggabungan:** geometri statis digabung per material per lantai, dengan target ≤ 40 draw call per lantai. Pemilihan ruang memakai mesh lantai ruang yang terpisah dan tidak terlihat oleh renderer (hanya untuk raycast), supaya penggabungan tidak merusak identitas ruang.
- **Identitas:** id stabil sesuai skema M1 (`lantai-4-w-12`, `lantai-4-r-food-tech-lab-a`, `lift-1`). Disimpan di `userData` dan dipetakan ke rentang indeks pada geometri gabungan, untuk sorotan dan isolasi.
- **AO murah:** gradasi gelap di pertemuan dinding dan lantai, dalam bentuk vertex color atau strip, dibuat oleh pembangun geometri. Cara ini bekerja di semua tingkat kualitas, termasuk tanpa post-processing.

### 6.4 Material PBR

Tekstur CC0 dari ambientCG/Poly Haven (D3), resolusi 1K WebP: albedo, normal dan ORM. 2K hanya pada preset Ultra untuk material dekat kamera. Perkiraan ±6–10 MB di `public/`. Ukuran ini ikut masuk `frontend/dist`, yang di-commit ke repo.

| Material | Dipakai di | Dasar bukti |
|---|---|---|
| Keramik krem 60 × 60 | Ruang kuliah | S13 |
| Keramik netral | Koridor, lab, toilet | ESTIMATED |
| Plester cat putih | Dinding dalam | S13 |
| Aksen terakota | Dinding koridor | S15 (tampilan ESTIMATED) |
| Beton/plester putih | Pelat tepi, dinding luar | S11/S12 |
| Panel bilah terakota | Fasad | S11/S12 |
| Baja hitam (railing, kusen, kanopi) | Fasad, lobi | S11/S14 |
| Kaca gelap | Lantai dasar, jendela | S11/S12. `MeshPhysicalMaterial` dengan pantulan IBL. Transmission hanya pada Ultra |
| Paving blok | Plaza, jalur | Denah Dasar ("PAVING"), S14 |
| Aspal, rumput | Tapak | ESTIMATED |

### 6.5 Pencahayaan, siang/malam dan tema

- **Satu sumber tema:** prop `theme` dari `useThemeStore` (sudah ada). `LightingRig` menurunkan nilai blend `t` dari prop itu dan menganimasikannya ±1,2 detik dengan easing. Selama transisi, `invalidate()` dipanggil setiap frame. Kamera, gedung, lantai dan ruang terpilih tetap, karena kanvas tidak di-remount (sudah diverifikasi pada audit).
- **Siang:** langit prosedural drei `<Sky>`, matahari directional dengan bayangan yang dirender sekali (`ShadowBaker`), hemisphere, dan IBL dari `<Environment>` berisi `<Lightformer>`. Seluruhnya prosedural, **tanpa unduhan HDRI dari CDN**.
- **Malam:** kubah langit gradasi navy dengan bintang halus, cahaya bulan directional redup, IBL redup kebiruan, dan exposure tone mapping disesuaikan. Lampu buatan terdiri dari tiga lapis:
  1. **Emisif instanced:** semua armatur dan jendela menyala. Murah, terlihat dari jauh.
  2. **Decal genangan cahaya:** cakram gradasi aditif di tanah, dinding dan plafon di bawah setiap lampu. Membuat lingkungan tampak diterangi tanpa biaya lampu nyata.
  3. **Pool lampu nyata berukuran tetap** (Point/SpotLight: 0/4/8/16 sesuai preset), dipindahkan ke armatur terdekat dari kamera atau fokus. Jumlahnya sengaja tetap supaya shader tidak dikompilasi ulang. Hanya 1–2 yang membuat bayangan, dan hanya di mode jelajah.
- Warna lampu bervariasi menurut jenisnya: koridor dan kelas ±4000 K, lobi dan jalur ±3000 K, jalan ±3500 K. Bloom tipis hanya di malam hari, mulai preset High.
- Tone mapping AgX atau ACES (dipilih lewat screenshot banding) dan output sRGB.

### 6.6 Mode dan kamera

| Mode | Isi | Kamera |
|---|---|---|
| **A: Kampus** (default) | Tapak, lanskap, Gedung A berfasad, gedung lain tetap placeholder berlabel | `CameraControls` yang ada. Preset baru: Ikhtisar, Pintu masuk, Fasad, Isometrik, Atas. Tombol perspektif ↔ ortografik |
| **B: Potongan** | Lantai dipisah vertikal (jarak bisa diatur, animasi pegas). Dinding dipotong rata pada tinggi potong (bidang klip per material, bisa diatur, default 1,2 m). Pilihan: tampilkan, sembunyikan atau isolasi lantai | Bingkai otomatis ke tumpukan lantai atau ke lantai terpilih. Bisa ortografik |
| **C: Jelajah** | Interior ruang: dinding penuh, plafon, bukaan, armatur, perabot | Orang pertama, tinggi mata 1,60 m (bisa diatur). WASD + mouse (pointer lock) atau joystick + seret (layar sentuh). Kolisi kapsul r = 0,25 m terhadap segmen dinding. Pintas "ke ruang…" bergerak lewat titik pintu. Opsi: orbit inspeksi, sembunyikan plafon, sembunyikan dinding menghadap kamera, kembali ke lantai |

State baru di `campusMapStore`: `viewMode`, `explode`, `visibleFloorIds`, `cutHeight`, `walk`, `qualityPreset`, `planOverlay`. Parameter URL `tampilan=kampus|potongan|jelajah`, mengikuti konvensi `lokasi`/`lantai`/`ruang`.

### 6.7 Denah 2D & sinkronisasi

- Raster asli ditampilkan apa adanya. Byte-nya disalin ke `public/` dan diverifikasi sha256 terhadap inventaris. Di atasnya dipasang overlay SVG berisi poligon ruang, as grid dan dinding hasil rekonstruksi, yang ditransformasi lewat kalibrasi per denah.
- Klik ruang di 2D menyorot ruang di 3D, dan sebaliknya, lewat `selectedRoomId`. Opacity overlay bisa diatur.
- Diagnostik ada di `/kelola`: selisih per dinding (warna menurut cm), ruang yang poligonnya tidak tertutup, dan label yang belum dipetakan.
- Penampil 2D tidak butuh WebGL, sehingga juga menjadi fallback yang berguna.

### 6.8 Preset kualitas

| | Performance | Balanced | High | Ultra |
|---|---|---|---|---|
| DPR | 1 | ≤ 1,5 | ≤ 2 | ≤ 2 |
| Bayangan matahari | — (AO strip) | 1024, sekali render | 2048, sekali render | 4096 + filter lembut |
| AO layar | — | — | N8AO setengah resolusi | N8AO penuh |
| IBL | 64 | 128 | 256 | 512 |
| Lampu nyata (malam) | 0 | 4 | 8 | 16 |
| Tekstur | 512 | 1K | 1K | 2K (dekat) |
| Bloom malam | — | — | tipis | tipis |
| Vegetasi | 140 | 260 | 420 | 420 |

Default mengikuti `detectRenderQuality()`: low → Performance, medium → Balanced, high → High. Ultra hanya dipilih manual. E2e dijalankan pada Performance supaya SwiftShader tetap cepat. Screenshot QA memakai High.

**Anggaran awal:**
- Mode kampus ≤ 300 draw call; satu lantai interior ≤ 150 draw call.
- High ≤ 1 juta segitiga dan ≤ 128 MB memori tekstur GPU.
- Interior dan tekstur dekat tidak dimuat sebelum ada lantai atau ruang yang dipilih.

### 6.9 Uji dan QA visual

- **Skrip geometri Node (tanpa browser):** setiap ruang berpoligon tertutup; tidak ada dinding yang saling tumpang; setiap bukaan berada di dalam dindingnya; tangga menghubungkan elevasi yang benar; selisih overlay ≤ 15 cm; jumlah elemen per status tercatat.
- **Grup e2e baru per fase:**
  - mode dan URL;
  - lantai: pilih, isolasi, exploded;
  - ruang: pilih di 2D ↔ 3D, fokus, isolasi, potongan;
  - jelajah: masuk ruang, kolisi (kamera tidak menembus dinding), kembali;
  - tema: blend berjalan dan state navigasi tetap;
  - fallback.
  
  84 cek yang ada tetap harus lulus. Perubahan yang disengaja didokumentasikan.
- **Sembilan screenshot brief.** Masing-masing ditinjau dengan daftar periksa: geometri, material datar, cahaya keras, objek melayang, framing, kekacauan visual.

---

## 7. Fase dan gerbang

Fase brief dipetakan ke milestone M1. Fase berikutnya tidak dimulai bila gerbang fase berjalan gagal karena kesalahan geometri kritis.

| Fase | Isi | Gerbang lulus |
|---|---|---|
| 1 | Audit, inventaris, rencana (dokumen ini + M1) | Persetujuan pengguna |
| **2** | Ekstraksi **Lantai 4**: dinding, kolom, bukaan, tangga, lift, ruang dan simbol perabot. Penampil denah + overlay. `building/` + `render/materials` + **rig siang/malam dasar** (dimajukan dari Fase 6). Lantai 4 tampil di dalam massing Gedung A | Overlay ≤ 15 cm, semua ruang tertutup, screenshot siang dan malam Lantai 4 ditinjau |
| 3 | Lantai Dasar, 1, 2, 5. Mode Potongan (exploded, klip, isolasi). Pemilihan ruang 2D ↔ 3D, inspektur ruang, pencarian ruang | Uji geometri semua lantai; e2e grup lantai dan ruang |
| 4 | Mode Jelajah: kamera orang pertama, kolisi, transisi ruang. Plafon, armatur dan perabot parametrik (ruang kuliah mengikuti S13) | Kamera tidak menembus dinding; tidak ada perabot melayang atau menembus dinding (uji otomatis bounding box terhadap dinding) |
| 5 | Fasad dari S11/S12, uji hipotesis H1, massa L3/L6–L8, atap. Lanskap halaman Lantai Dasar, perbaikan tanah, jalan dan vegetasi kampus | Massing cocok dengan foto dari arah yang diuji |
| 6 | Malam penuh: pool lampu, decal, jendela menyala, lampu luar (sesuai D4). Transisi tema yang dihaluskan | Screenshot malam: lampu menerangi sekitarnya, tidak ada jendela yang terlalu terang |
| 7 | Optimasi (LOD, instancing, dispose, kompresi), preset kualitas di UI, regresi penuh, laporan akhir dengan angka yang diminta §17 brief | Semua e2e lulus, anggaran §6.8 terpenuhi di perangkat nyata |

**Angka saat ini (untuk laporan §17):**
- denah diproses (inventaris & kalibrasi): 5;
- lantai direkonstruksi: 0;
- ruang direkonstruksi: 0;
- ruang teridentifikasi sebagai poligon: belum dihitung; jumlahnya akan keluar dari ekstraksi Fase 2–3. Label yang terbaca per lantai ada di `source-inventory.json`.

---

## 8. Keputusan yang dibutuhkan

| ID | Keputusan | Rekomendasi |
|---|---|---|
| D1 | Setujui rencana dan mulai Fase 2 dengan Lantai 4 | Ya |
| D2 | Tambah dependensi `@react-three/postprocessing` dan `postprocessing` (AO, SMAA, bloom) | Ya, dimuat hanya di chunk lazy |
| D3 | Unduh tekstur PBR CC0 (ambientCG/Poly Haven), ±6–10 MB WebP, ke `frontend/public/campus-map/textures/` | Ya. Alternatifnya tekstur prosedural, yang hasilnya jelas kurang realistis |
| D4 | Lampu luar tanpa sumber posisi | Pasang secara **ilustratif** (jarak teratur di sepanjang jalan dan jalur, berlabel di legenda, bisa dimatikan). Alternatif: tunda sampai ada data |
| D5 | Foto resmi (S11–S14) | Hanya acuan pemodelan, tidak disalin ke repo dan tidak ditampilkan di aplikasi tanpa izin |
| D6 | Opsional: pasang Blender dan KTX-Software (`brew install --cask blender`, `brew install ktx`) untuk baking AO/lightmap interior dan tekstur KTX2 | Ditunda ke Fase 7. Tidak wajib untuk Fase 2–6 |

## 9. Data yang dibutuhkan dari pemilik gedung

Daftar di M1 §6 masih berlaku. Tambahan:
- site plan A00-02 resolusi asli (versi PDF/CAD dari Gambar 2);
- gambar tampak (elevation) Gedung A, untuk ritme fasad, tinggi ambang dan parapet;
- foto atau gambar koridor terakota, lobi (termasuk Lobi Carlo Acutis 2025) dan kantin;
- letak kantin "level AG" pada denah;
- denah titik lampu luar (bila ada), supaya lampu ilustratif bisa diganti posisi nyata;
- izin penggunaan foto resmi bila ingin ditampilkan di aplikasi.
