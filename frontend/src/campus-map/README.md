# 3D Campus Map — Kampus 3 BSD

Peta 3D interaktif Kampus 3 BSD Universitas Katolik Indonesia Atma Jaya di dalam aplikasi OneAtma.

- **Rute publik:** `/peta-kampus` (`ROUTES.petaKampus` = `LANDING_PATHS.campusMap`), di layout Visitor (`src/landing`), **tanpa login**. Didaftarkan sekali lewat `LANDING_ROUTE_PATTERNS`, jadi berada di luar `ProtectedRoute`. Halaman pembungkusnya `src/landing/pages/CampusMapPage.tsx`: judul `3D Campus Map | OneAtma`, meta, Open Graph, breadcrumb.
- **Rute kelola:** `/peta-kampus/kelola` (`CampusMapAdminRoute`), di dalam `ProtectedRoute` dengan permission `tenant_profile.update` (`CAMPUS_MAP_ADMIN_PERMISSION`, lewat `routePermissions.ts`). Tombol "Kelola peta" hanya tampil bagi pemegang permission itu.
- **Menu:**
  - Visitor: navbar ("Peta 3D" di desktop, "Peta Kampus 3D" di mobile), footer "Jelajahi", dan kartu CTA "Jelajahi Kampus dalam 3D" di beranda (`CampusMapTeaser`, tanpa three.js);
  - aplikasi: "3D Campus Map" di menu tenant dan Portal Mahasiswa.
- **Pemuatan:**
  - beranda Visitor tidak memuat modul peta;
  - halaman peta di-lazy-load;
  - three.js/R3F (±1 MB minified) berada di chunk terpisah yang baru diunduh saat kanvas dipasang.

## Universitas yang ditampilkan

`hooks/useCampusMapData.ts` memilih sumber identitas universitas:

| Keadaan | Sumber | Keterangan |
|---|---|---|
| Login | sesi (`getActiveUniversity`, `access: 'session'`) | Mengikuti Tenant Switcher untuk super admin. |
| Pengunjung | konteks publik PMB (`getPublicUniversity`, `access: 'public'`) | `GET /pmb/public/site` dengan header `X-University-Code` dari `resolveCampusCode()`: `?kampus=KODE` (disimpan) → `VITE_PMB_UNIVERSITY_CODE` → domain. Tanpa token, `credentials: 'omit'`. |

Peta dipilih per kode universitas di `data/registry.ts`. Universitas yang tidak terdaftar mendapat empty state. **Tidak ada kampus bawaan dan tidak ada fallback ke peta universitas lain.** Kode tidak dikenal (400/404) juga menghasilkan empty state; galat jaringan menampilkan "Coba lagi".

## Parameter URL (`lib/urlParams.ts`)

| Parameter | Isi | Contoh |
|---|---|---|
| `lokasi-kampus` | id kampus (bila universitas punya lebih dari satu) | `bsd` |
| `lokasi` | id tempat | `building-a` |
| `lantai` | id lantai | `lantai-7` |
| `ruang` | id ruang | `lantai-1-kelas-a102`, `lantai-4-r-koridor` (ruang dari denah) |
| `tampilan` | mode lantai berdenah: `potongan` atau `interior` (kosong = Gedung) | `tampilan=potongan` |

`?kampus=` sengaja tidak dipakai peta karena itu parameter kode universitas publik milik PMB. Contoh deep link: `/peta-kampus?lokasi=building-a&lantai=lantai-7`.

## Struktur

```
src/campus-map/
├── routes.tsx                  # CampusMapAdminRoute (lazy) — peta publik didaftarkan oleh src/landing
├── permissions.ts              # CAMPUS_MAP_ADMIN_PERMISSION, useCanManageCampusMap()
├── pages/
│   ├── CampusMapPage.tsx       # isi peta (prop `header`), loading/error/empty, sinkronisasi URL
│   └── CampusMapAdminPage.tsx  # status model, cek manifest, uji GLB lokal
├── components/
│   ├── CampusMapShell.tsx      # tata letak, fullscreen, keyboard, panel desktop / panel bawah mobile
│   ├── CampusMapStateView.tsx  # empty/error state per mode akses (sesi / publik)
│   ├── CampusSearch.tsx, PlaceDirectory.tsx, PlaceDetail.tsx, CampusOverview.tsx, RoutePanel.tsx
│   ├── MapToolbar.tsx, MapNavigator.tsx, MapOverlays.tsx, PlaceLabelLayer.tsx, MapDialogs.tsx
│   ├── MobileSheet.tsx, CampusFallback.tsx, Provenance.tsx, ErrorBoundary.tsx
│   ├── DetailFloor.tsx         # kontrol mode lantai berdenah (pengaturan terlipat di ponsel) + panel denah/inspektur ruang
│   ├── plan/                   # PlanViewer (denah 2D + overlay ruang, sinkron dengan 3D)
│   ├── admin/                  # GlbWorkbench, GlbPreview, ManifestCheck, ModelStatusTable
│   └── scene/                  # semua kode three.js (hanya ada di chunk lazy)
├── building/                   # rekonstruksi lantai dari denah: registry (tanpa three), archGeometry (pembangun murni), BuildingDetail (R3F)
├── render/                     # preset kualitas, materi PBR, transisi siang/malam, efek pascaproses
├── data/
│   ├── registry.ts             # kode universitas → kampus (mode lokal)
│   └── bsd/                    # data kurasi Kampus 3 BSD + floor-plans/ (inventaris denah)
├── hooks/  lib/  services/  store/  styles/
└── types.ts                    # skema data (juga kontrak API)
public/models/campus/uaj/bsd/manifest.json   # daftar model GLB
scripts/campus-map/extract-osm.mjs           # ekstraksi footprint OpenStreetMap
scripts/campus-map/floor-plans/analyze.py    # analisis denah raster (alat dev, Python + Pillow)
scripts/campus-map/floor-plans/extract.py    # ekstraksi denah → floor-plans/<lantai>.json (+ <lantai>.manual.json); Dasar, 1, 2, 4, 5
scripts/campus-map/floor-plans/check-geometry.ts # pemeriksaan geometri, uji jalur pintu & tabrakan; --write-index → room-index.json
scripts/campus-map/e2e/run.cjs               # uji end-to-end (Playwright)
```

## Akurasi data

Setiap angka memakai `Fact<T>`. Panel detail menampilkan semua bagiannya:
- `value` (atau `null` bila tidak diketahui);
- `confidence`;
- `sources`;
- `note`;
- `alternatives`, bila sumber berbeda pendapat.

| Tingkat | Arti | Contoh |
|---|---|---|
| `VERIFIED` | Dokumen resmi Atma Jaya | luas lantai dari Sustainability Report 2024 (S01) |
| `OBSERVED` | Terlihat di data terbuka | footprint & jumlah level dari OpenStreetMap (S05) |
| `ESTIMATED` | Turunan / asumsi | tinggi massa = jumlah level × tinggi lantai asumsi |
| `UNKNOWN` | Belum ada sumber | fungsi Gedung Aneks |

- **Posisi dan bentuk gedung** berasal dari footprint OSM (`osm.generated.ts`), **bukan** site plan resmi. Atribusi "© OpenStreetMap contributors" (ODbL) wajib tetap tampil di legenda.
- **Massa gedung** adalah **placeholder geometris** dan diberi label begitu.
- **Vegetasi** hanya ilustrasi.
- **Ruangan Gedung A** berasal dari halaman lokasi Wi-Fi resmi (S04, 2020). `position` dan `planUrl` masih `null`.
- **Denah Gedung A:** lima denah raster (Dasar, 1, 2, 4, 5) sudah diinventaris dan dikalibrasi di `data/bsd/floor-plans/source-inventory.json`. Rencana rekonstruksinya ada di `docs/campus-map/REKONSTRUKSI-DENAH-GEDUNG-A.md`. Selama geometri belum diekstrak dan divalidasi, posisi ruang tidak diisi perkiraan.

## Mengganti placeholder dengan model GLB

Tidak perlu mengubah kode. Cukup taruh file dan isi manifest di `manifestPath` kampus (`registry.ts`):

```jsonc
// public/models/campus/uaj/bsd/manifest.json
{
  "version": 1,
  "campusId": "bsd",
  "universityCode": "UAJ",                      // harus cocok dengan universitas aktif
  "places": {
    "building-a": {
      "url": "building-a.glb",                  // relatif terhadap manifest
      "lods": [                                  // opsional; urut dari paling detail
        { "url": "building-a-lod0.glb", "maxDistance": 600 },
        { "url": "building-a-lod1.glb" }
      ],
      "name": "Gedung A", "version": "2026.12", // version → ?v= untuk cache-busting
      "position": [46.8, 172.9, 0],              // meter lokal: x timur, y utara, z naik
      "rotation": [0, 0, 30],                    // derajat (atau rotationDeg untuk sumbu vertikal saja)
      "scale": [1, 1, 1],                        // atau satu angka
      "confidence": "ESTIMATED",
      "sources": [{ "title": "Survei lapangan", "license": "…" }],
      "note": "…"
    }
  },
  "site": [{ "id": "terrain", "url": "campus-terrain.glb", "replaces": ["ground", "paths"] }]
}
```

- **Kunci `places`** sama dengan `id` di `data/bsd/places.ts`.
- **`site[].replaces`** menyembunyikan lapisan prosedural (`ground`, `paths`, `vegetation`, `context-buildings`) setelah GLB lapisan itu dimuat.
- **Bila gagal** (404, file rusak, decoder tidak ada), gedung itu kembali ke placeholder disertai peringatan. Manifest yang tidak valid membuat semua gedung tetap placeholder dan menampilkan peringatan.
- **Decoder.** Meshopt ter-bundle. Draco dan KTX2/Basis disalin Vite dari paket three ke `assets/` dan baru diunduh bila model memakainya. `decoders.draco`/`decoders.ktx2` di manifest hanya untuk menimpa lokasi. Tidak ada CDN pihak ketiga.
- **Kelola** (`/peta-kampus/kelola`) dipakai untuk:
  - memeriksa manifest dan keberadaan berkas;
  - menguji GLB lokal (dimensi, pratinjau, rotasi/skala);
  - menyalin entri manifest.

## Menambah gedung, area, atau kampus

1. **Footprint.** Bila belum ada di OSM, tambahkan dulu (atau pakai site plan resmi), lalu jalankan ulang ekstraksi.
2. **Data tempat.** Tambah entri di `data/<kampus>/places.ts`:
   - setiap angka sebagai `Fact` dengan sumber; pakai `unknown()` bila belum ada data;
   - `massing` dengan `confidence: 'ESTIMATED'`.
3. **Sumber baru** → `data/<kampus>/sources.ts`. **Kategori baru** → `types.ts` dan `lib/labels.ts`.
4. **Kampus atau universitas baru:** tambahkan entri ke `LOCAL_CAMPUSES` di `data/registry.ts` dengan kunci kode universitas (`universities.code`), lalu buat manifestnya.

## Pindah ke Laravel API

Set `VITE_CAMPUS_MAP_SOURCE=api`. Kontrak lengkapnya ada di `docs/campus-map/RANCANGAN-BACKEND.md`:

| Pengguna | Endpoint | Perlindungan |
|---|---|---|
| Login | `GET /campus-maps`, `GET /campus-maps/{id}` | middleware tenant yang sudah ada |
| Pengunjung | `GET /public/campus-maps`, `GET /public/campus-maps/{id}` | read-only, hanya data `is_public`, tenant dari `X-University-Code` |

Klien juga menyaring kampus berdasarkan kode universitas dan menolak data milik universitas lain. Mode lokal tidak memanggil endpoint peta apa pun.

## Memperbarui data OpenStreetMap

```sh
curl -o /tmp/bsd-osm.json "https://api.openstreetmap.org/api/0.6/map.json?bbox=106.6470,-6.3235,106.6528,-6.3170"
node scripts/campus-map/extract-osm.mjs /tmp/bsd-osm.json src/campus-map/data/bsd/osm.generated.ts
```

Satu request sudah cukup; patuhi kebijakan penggunaan OSM.

## Performa

- `frameloop="demand"`: adegan hanya dirender saat ada perubahan.
- Tingkat kualitas otomatis (`lib/device.ts`) mengatur DPR, bayangan, dan jumlah vegetasi. `prefers-reduced-motion` mematikan animasi kamera.
- Optimasi aset:
  - vegetasi memakai `InstancedMesh`;
  - geometri digabung per lapisan;
  - LOD GLB berdasarkan jarak;
  - GLB di-cache (`lib/gltfCache.ts`).
- Geometry, material, dan texture dibuang saat komponen dilepas (`useDisposable`).
- Lantai berdenah Gedung A (Dasar, 1, 2, 4, 5) punya preset kualitas sendiri (`render/qualityPresets.ts`: Hemat, Seimbang, Tinggi, Ultra). Data denah dimuat lazy per lantai; pembangun geometri, tekstur, HDRI, dan efek pascaproses ada di chunk terpisah yang baru diunduh saat lantai berdenah tampil. Indeks ruang pencarian (`room-index.json`) baru diunduh saat kotak pencarian dipakai. Di mode Potongan, lantai selain yang terpilih memakai LOD `shell` (tanpa perabot, tanpa bayangan); lantai di atas lantai terpilih hanya digambar sebagai pelat tembus pandang tanpa klik; label lantai yang bertumpuk dijarangkan (`FloorLabelDeclutter`) dan diringkas di layar sempit. Lihat `docs/campus-map/REKONSTRUKSI-SEMUA-LANTAI.md`.
- Hasil Playwright headless (SwiftShader) **bukan** ukuran performa GPU sebenarnya. Adegan pertama di sana butuh ±40 detik CPU. Performa perangkat fisik belum diukur.

## Pengujian

- Tipe & lint: `npx tsc -b`, `npx oxlint src/campus-map src/landing`.
- Geometri lantai berdenah: `node scripts/campus-map/floor-plans/check-geometry.ts`.
- End-to-end (dev server lokal; semua API di-mock dan lalu lintas non-localhost diblokir):

  ```sh
  PLAYWRIGHT_MODULE=<path ke paket playwright> E2E_API_BASE=http://localhost:5198 \
    node scripts/campus-map/e2e/run.cjs [grup,grup]
  ```

- Grup yang tersedia: `desktop`, `glb`, `badmanifest`, `nowebgl`, `mobile`, `student`, `tenant`, `rooms`, `detail` (Lantai 4 berdenah), `floors` (semua lantai berdenah: indeks ruang & ID stabil, pencarian lintas lantai, isolasi, status lantai, rumah boneka, tabrakan jalan, tema, mobile), `route`, `lod`, `admin`, `visitor`, `regression`, `api`. Grup `api` butuh server kedua dengan `VITE_CAMPUS_MAP_SOURCE=api`.

## Data yang masih dibutuhkan

- Site plan / footprint resmi dan titik kontrol survei.
- Tinggi gedung & tinggi lantai sebenarnya; fasad, material, foto.
- Konfirmasi jumlah lantai: Gedung A (8 vs 9 level), Asrama (3 vs 4), Klinik.
- Fungsi Gedung Aneks.
- Denah Gedung A Lantai 3, 6–8, denah vektor, nomor ruang terbaru (lihat `docs/campus-map/REKONSTRUKSI-DENAH-GEDUNG-A.md` §6).
- Model GLB setiap gedung (`docs/Atma_Jaya_BSD_3D_Modeling_Reference_Pack/modeling/web_3d_modeling_spec.md`).
