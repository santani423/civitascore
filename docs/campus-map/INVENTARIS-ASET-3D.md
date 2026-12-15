# Inventaris Aset 3D — Kampus 3 BSD (UAJ)

Ditulis untuk: tim pemodelan 3D dan pengelola data peta. Status per 14 Desember 2026.

Isi: daftar aset yang dibutuhkan peta 3D, angka yang **sudah bisa dipertanggungjawabkan**,
dan data yang masih kurang. Angka dimensi dihitung dari geometri OpenStreetMap
(OSM, ODbL) yang dipakai aplikasi (`frontend/src/campus-map/data/bsd/osm.generated.ts`);
koordinat dalam meter relatif titik acuan adegan (x = timur, y = utara).

Tingkat kepastian mengikuti `modeling/web_3d_modeling_spec.md` di paket referensi:
**VERIFIED** (dokumen resmi), **OBSERVED** (terlihat di peta/citra, belum diukur),
**ESTIMATED** (perkiraan visual, perlu divalidasi), **UNKNOWN** (belum ada data).

## Ringkasan

- **Model GLB asli: belum ada satu pun.** Semua gedung tampil sebagai placeholder
  geometris (footprint OSM diekstrusi setinggi estimasi) dan diberi label "bukan model asli".
- Penyebab: paket referensi hanya berisi daftar sumber, spesifikasi, dan daftar
  foto yang perlu diambil — **tidak ada foto, gambar kerja, denah, maupun site plan**.
  Membuat fasad dari situ berarti mengarang; brief melarangnya.
- Blender dan gltf-transform tidak tersedia di lingkungan pengembangan ini.
- Yang sudah siap: jalur integrasi model (manifest, LOD, versi, sumber, verifikasi),
  pemeriksa & pratinjau GLB di `/peta-kampus/kelola`, dan pengujian e2e untuk GLB, LOD, dan fallback.

## Gedung

| Aset | Lokasi | Dimensi (OSM) | Lantai | Sumber | Verifikasi | Kebutuhan tekstur/visual | Status model | Status integrasi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Gedung A** (`building-a`) | pusat (31,5; 154,2) · `way/722992904` | kotak pembatas 77,6 × 88,8 m; footprint 3.764 m²; sisi terpanjang 53,6 m (arah 104° dari timur) | **8** (S01) vs **9** (OSM `building:levels`, hotspot S04: Lantai Dasar + Lantai 1–8) — **konflik, belum difinalkan** | S01, S04, S05 | Footprint OBSERVED; luas lantai 30.875 m² VERIFIED (S01); tinggi UNKNOWN | Fasad (ritme jendela, kaca, panel), atap & parapet, pintu masuk, signage — foto A03–A06 | Belum ada | Placeholder 36 m / 9 pita lantai (ESTIMATED); 9 lantai & 56 ruangan tercatat (S04, 2020) |
| **Gedung Aneks** (`annex-building`) | (82,6; 141,6) · `way/1135495893` | 51,0 × 78,6 m; footprint 2.476 m² | UNKNOWN | S05 | Footprint OBSERVED; fungsi & tinggi UNKNOWN | Seluruh fasad & atap — belum ada referensi visual | Belum ada | Placeholder 12 m (UNKNOWN, ditampilkan transparan) |
| **Gedung Olahraga** (`sports-hall`) | (−4,7; −264,8) · `way/583548514` | 60,8 × 53,4 m; footprint 2.666 m² | 2 (OSM) | S01, S05 | Luas 2.268 m² VERIFIED (S01, berbeda dari footprint OSM); lantai OBSERVED | Bentang & profil atap, tritisan, pintu — foto A08 | Belum ada | Placeholder 10 m (ESTIMATED) |
| **Asrama** (`dormitory`) | (145,4; −253,8) · `way/752931254`, `way/752931253` | 40,9 × 64,1 m; footprint 926 m² (2 massa) | **3** (S01, OSM) vs **4** (S09) — **konflik, belum difinalkan** | S01, S03, S05, S09 | Luas 3.168 m² VERIFIED; lantai konflik | Pola jendela/balkon, pintu masuk — foto/video A07 | Belum ada | Placeholder 9,6 m / 3 pita (ESTIMATED) |
| **Klinik Atma Jaya** (`clinic`) | (50,6; 260,3) · `way/583548522` | 14,3 × 20,2 m; footprint 188 m² | 2 (OSM) | S01, S05 | Luas 206 m² VERIFIED; berdiri sendiri atau menyatu: UNKNOWN | Fasad, pintu, signage — foto A09 | Belum ada | Placeholder 7 m (ESTIMATED) |
| Bangunan konteks (3) | footprint OSM tanpa nama | 3 bangunan kecil, salah satunya gardu listrik (tag `power=substation`) | UNKNOWN | S05 | Fungsi UNKNOWN | — | Tidak direncanakan | Massa rendah 3–4 m, tidak masuk direktori |

## Tapak & lanskap

| Aset | Data yang ada | Verifikasi | Kebutuhan | Status integrasi |
| --- | --- | --- | --- | --- |
| **Terrain** | Tidak ada data elevasi | UNKNOWN | DEM / survei topografi atau fotogrametri drone (A01–A02) | Bidang datar |
| **Batas kampus** | Poligon OSM `way/562002610` | OBSERVED | Konfirmasi batas lahan resmi | Garis batas |
| **Jalan servis** (`service`) | 22 ruas OSM, total ±2.295 m | OBSERVED (garis); lebar ESTIMATED (`est_width` OSM bila ada, selain itu 4–6 m) | Lebar, kerb, radius belok — A10 | Pita jalan |
| **Track** | 3 ruas, ±515 m | OBSERVED | Permukaan & lebar | Pita jalan |
| **Jalur pejalan kaki** (`footway`) | 2 ruas, ±69 m | OBSERVED | **Jaringan pejalan kaki lengkap & pintu masuk gedung** — prasyarat jarak/waktu tempuh | Pita jalan; rute indikatif |
| **Jalan luar & rel** (konteks) | 2 ruas jalan (±1.544 m), 2 ruas rel (±1.682 m) | OBSERVED | — | Pita konteks |
| **Pagar/dinding** | 1 ruas, ±1.568 m | OBSERVED (garis); tinggi UNKNOWN | Tinggi & jenis pagar | Dinding tipis |
| **Gerbang** | 3 gerbang + 2 palang (node OSM), sisi utara & barat laut | OBSERVED | Gerbang yang benar-benar dipakai pejalan kaki & jam buka | Titik asal rute |
| **Area Parkir** (`parking`) | `way/722992903`, 115 × 75,7 m, 5.913 m² | OBSERVED | Tata letak petak, jumlah petak, petak difabel — A11 | Area datar |
| **Parkir Sepeda Beratap** | `way/752931250`, 42,7 × 44,9 m, 898 m² | OBSERVED; struktur atap UNKNOWN | Foto atap & tiang | Area datar |
| **Danau** (`lake`) | `way/1135495892`, 137,8 × 82,5 m, 5.297 m² | OBSERVED | Tepi/talud, kedalaman tidak perlu — A12 | Air (material mengilap) |
| **Taman** | `way/1434651738`, 30 × 59 m, 595 m² | OBSERVED | — | Area datar |
| **Ruang Terbuka Hijau** | `way/1434651737`, 154.899 m² (OSM) | OBSERVED; S01 menyebut 188.609 m² ruang terbuka (94,3%) — definisi berbeda | — | Area rumput |
| **Vegetasi** | 420 titik sebaran **ilustratif** (bukan posisi pohon) | — | Inventaris pohon bila ingin akurat | Pohon/semak ilustratif (instancing), diberi label di legenda |
| **Lapangan sepak bola** | Disebut resmi (S09) | Keberadaan VERIFIED; lokasi UNKNOWN (tidak ada di OSM) | Lokasi & batas lapangan | Hanya di pencarian ("belum terpetakan") |
| **Lampu jalan** | Tidak ada di OSM | UNKNOWN | Survei titik lampu | **Tidak dimodelkan** (tidak dikarang) |

## Interior

| Aset | Data yang ada | Status |
| --- | --- | --- |
| Lantai Gedung A | 9 lantai (Lantai Dasar–8) dari daftar hotspot S04 (2020) | Daftar lantai & ruangan bisa dipilih; **posisi ruangan tidak digambar** (tanpa denah resmi) |
| Ruangan | 56 di Gedung A, 3 di Asrama (S04) — bukan daftar lengkap | Kartu info ruangan; pencarian per ruangan |
| Toilet, kantin (lantai), lab (jenis/lantai) | Tidak ada / tanpa lokasi | Pencarian menyatakan "data lokasi belum tersedia" |

## Data yang dibutuhkan untuk model asli

Mengacu `references/visual_capture_shotlist.csv` paket referensi:

1. **A01–A02** — ortofoto/drone kampus (atap, massa, tinggi relatif) → tinggi & bentuk atap semua gedung.
2. **A03–A06** — tampak depan/samping/belakang & atap Gedung A → fasad Gedung A.
3. **A07** — semua tampak Asrama → menyelesaikan konflik 3 vs 4 lantai.
4. **A08** — Gedung Olahraga (bentang, profil atap).
5. **A09** — Klinik (berdiri sendiri atau tidak).
6. **A10–A11** — jalan, drop-off, gerbang, parkir (ukur lebar & petak).
7. **A12** — tepi danau & lanskap.
8. **A13** — interior publik (lobi, hall, perpustakaan, kapel, kantin) bila interior akan dimodelkan.
9. Dari kampus (bukan foto): **site plan/DWG resmi**, **denah per lantai** (untuk posisi ruangan), **lokasi pintu masuk gedung** (untuk rute), konfirmasi **penamaan lantai Gedung A**, dan **izin penggunaan foto**.

## Anggaran & konvensi model web

| Item | Batas |
| --- | --- |
| Model ringan (`url`, tampilan kampus) | ≤ 5 MB, ≤ 50.000 segitiga per gedung |
| Model detail (`detailUrl` / `lods[0]`) | ≤ 15 MB, ≤ 300.000 segitiga |
| Kompresi geometri | Meshopt (decoder ter-bundle) atau Draco (decoder self-hosted, isi `decoders.draco`) |
| Tekstur | KTX2/Basis (isi `decoders.ktx2`), sisi ≤ 2048 px |
| Satuan & sumbu | meter; glTF +Y atas; pivot di tengah footprint pada permukaan tanah |
| Penempatan | lewat `position`/`rotation`/`scale` manifest (koordinat lokal kampus) — bukan dibakar ke berkas |
| Metadata wajib sebelum tayang | `name`, `version`, `confidence`, `sources` (pembuat, referensi, lisensi) |

Contoh entri manifest (`frontend/public/models/campus/uaj/bsd/manifest.json`):

```json
{
  "version": 1,
  "campusId": "bsd",
  "universityCode": "UAJ",
  "places": {
    "building-a": {
      "url": "./building-a/building-a-lod2.glb",
      "lods": [
        { "url": "./building-a/building-a-lod0.glb", "maxDistance": 250 },
        { "url": "./building-a/building-a-lod1.glb", "maxDistance": 700 },
        { "url": "./building-a/building-a-lod2.glb" }
      ],
      "name": "Gedung A",
      "version": "2027.01.1",
      "position": [31.5, 154.2, 0],
      "rotation": [0, 0, 14.2],
      "scale": 1,
      "bounds": { "min": [-7.3, 109.8, 0], "max": [70.3, 198.6, 36] },
      "confidence": "ESTIMATED",
      "sources": [{ "title": "Foto tampak A03–A06", "author": "…", "license": "…", "capturedAt": "…" }]
    }
  },
  "site": []
}
```

Angka di contoh hanya ilustrasi format, **bukan** ukuran gedung. Gunakan halaman
`/peta-kampus/kelola` → "Periksa & pratinjau model GLB" untuk mendapatkan
`position`/`bounds` dari berkas sebenarnya di atas footprint OSM.

## Lokasi berkas

```
frontend/public/models/campus/
└── uaj/                     ← kode universitas (universities.code)
    └── bsd/                 ← id kampus
        ├── manifest.json    ← saat ini kosong (places: {}, site: [])
        └── <place-id>/*.glb ← belum ada
```
