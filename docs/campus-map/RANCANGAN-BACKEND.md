# Rancangan Backend — 3D Campus Map

Status: **rancangan, belum diimplementasikan.** Tahap sekarang data peta masih
konfigurasi statis di frontend (`frontend/src/campus-map/data/`) dan
manifest model di `frontend/public/models/campus/{kode-universitas}/{kampus}/manifest.json`.
Dokumen ini menjelaskan API yang akan menggantikannya tanpa mengubah komponen
frontend, dan apa yang harus dijaga supaya data antar-universitas tidak bocor.

Ditulis untuk: pengembang backend (Laravel) dan frontend CivitasOne.

---

## 1. Keputusan tahap ini

| Hal | Keputusan | Alasan |
| --- | --- | --- |
| Sumber data peta | Tetap statis (`VITE_CAMPUS_MAP_SOURCE` kosong = `local`) | Baru satu kampus (UAJ — Kampus 3 BSD); data bersumber publik & berubah jarang. Belum ada kebutuhan edit dari UI. |
| Akses halaman peta | **Publik**: `/peta-kampus` di layout Visitor, tanpa login. Alat kelola `/peta-kampus/kelola` tetap di balik `ProtectedRoute` + permission | Peta kampus adalah informasi publik; mengelolanya tidak. |
| Penentuan universitas | Memakai mekanisme tenant yang **sudah ada**: pengguna login → `GET /api/v1/tenant/profile`; pengunjung → konteks publik `GET /api/v1/pmb/public/site` + `X-University-Code` (`ResolvePublicTenant`) | Brief: jangan membuat sistem tenant baru; pengunjung tidak perlu login untuk tahu universitas yang ditampilkan. |
| Hak kelola | `tenant_profile.update` (sudah ada; dimiliki `university_owner`) | Tidak menambah slug sebelum endpoint kelola ada. |
| Migrasi database | **Tidak dijalankan** | `.env` lokal mengarah ke database produksi; perubahan skema harus lewat proses rilis. |

Frontend sudah siap untuk mode API: bila `VITE_CAMPUS_MAP_SOURCE=api`,
`campusMapService` memanggil `GET /campus-maps` dan `GET /campus-maps/{id}`
untuk pengguna login, atau `GET /public/campus-maps` dan
`GET /public/campus-maps/{id}` (tanpa token, dengan `X-University-Code`) untuk
pengunjung, lalu **memvalidasi ulang** `universityCode` setiap respons terhadap
universitas aktif (lihat §6). Skenario e2e grup `api` menguji kedua jalur ini
dengan respons tiruan. Selama sumbernya `local`, **tidak ada endpoint peta
yang dipanggil** — backend tidak perlu diubah untuk membuka peta ke publik.

## 2. Mekanisme tenant yang dipakai ulang

```
Request ── tenant.resolve (ResolveUniversityMiddleware)
            X-University-ID (Tenant Switcher Super Admin) → domain → membership default
        ── auth:sanctum
        ── tenant.access (EnsureUniversityAccessMiddleware)
            400 bila universitas tidak dapat ditentukan
            403 bila pengguna bukan anggota (super_admin dikecualikan)
        ── permission:<slug>   (khusus endpoint kelola)
        ── Model memakai TenantScoped → global scope university_id + isi otomatis saat create
```

- Semua tabel peta memakai trait `App\Support\Tenancy\TenantScoped` dan kolom
  `university_id` (ULID, FK `universities`).
- Route-model binding (`{campusMap}`) otomatis ter-scope; id kampus universitas
  lain menghasilkan **404**, bukan 403 (tidak membocorkan keberadaan data).
- Frontend sudah menangani 400/403 dari `tenant/profile` (empty state, tanpa
  fallback ke Atma Jaya).

Untuk **pengunjung tanpa login** dipakai mekanisme publik yang juga sudah ada
(website PMB, berita di landing):

```
Request ── tenant.resolve
        ── pmb.public (ResolvePublicTenant)
            domain → X-University-ID / X-University-Code (kode atau slug)
            400 bila tidak ditemukan / tidak aktif
        ── throttle:60,1
```

Frontend mengirim `X-University-Code` dari `resolveCampusCode()`
(`?kampus=KODE` → kode tersimpan → `VITE_PMB_UNIVERSITY_CODE` → kosong = domain).
Halaman peta memakai `GET /pmb/public/site` hanya untuk identitas universitas
(`id`, `code`, `name`, `short_name`) — endpoint yang sudah publik, tanpa data
pengguna. Bila endpoint peta publik dibuat (§4a), pakai middleware yang sama
(`ResolvePublicTenant`; boleh diberi alias netral seperti `tenant.public`,
kelasnya tetap satu).

## 3. Model data

Hierarki: **University → Campus → Place (gedung/area) → Floor → Room**, dengan
Facility dan Model 3D sebagai lampiran. Geometri disimpan dalam koordinat lokal
kampus (meter, x timur, y utara) relatif `scene_origin` kampus — sama dengan
`types.ts` di frontend.

### `campus_maps`
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| id | ulid PK | |
| university_id | ulid FK | TenantScoped |
| slug | string | unik per universitas (`bsd`) — dipakai frontend sebagai `CampusDescriptor.id` |
| name | string | "Kampus 3 BSD" |
| scene_origin | json | `{lat, lon, note}` |
| boundary | json | poligon batas kampus |
| site | json | `paths`, `walls`, `gates`, `contextBuildings`, `vegetation`, `walkNetwork` (bentuk `SiteGeometry`) |
| facts | json | `address`, `opened`, `landArea`, … berbentuk `Fact<T>` (nilai + confidence + sources) |
| data_notes | json | |
| attribution | json | atribusi ODbL OSM wajib tampil |
| published_version_id | ulid null | manifest model yang aktif (§3 `campus_map_model_versions`) |
| is_public | boolean, default `false` | kampus tampil di endpoint publik (§4a) |
| timestamps, soft deletes | | |

### `campus_map_places`
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| id | ulid PK | |
| university_id, campus_map_id | ulid FK | |
| key | string | id stabil (`building-a`) — unik per kampus, dipakai URL `?lokasi=` |
| kind | enum `building`/`area` | |
| name, aliases (json), category | | |
| parts | json | footprint per bagian + `sourceFeature` (mis. `way/722992904`) |
| facts | json | `summary`, `status`, `floorCount`, `grossFloorArea`, `footprintArea` — `Fact<T>`, termasuk `alternatives` untuk konflik data |
| massing | json null | placeholder: tinggi, `levelCount`, confidence, basis |
| surface | string null | untuk area |
| notes | json | konflik data / hal yang perlu diverifikasi |
| pickable | bool | |

### `campus_map_floors`
`id, university_id, place_id, key, label, order (int), plan_file_id (FK file_uploads, null)`.
`plan_file_id` null = denah resmi belum ada → frontend tidak menggambar posisi ruangan.

### `campus_map_rooms`
`id, university_id, floor_id, key, name, type (enum RoomType), position (json [x,y] null), sources (json), note`.
`position` **hanya** diisi dari denah resmi; tanpa itu tetap null.

### `campus_map_facilities`
`id, university_id, campus_map_id, place_id null, floor_id null, name, confidence, sources (json), note`.
`place_id` null = fasilitas kampus yang lokasinya belum terpetakan (`unmappedFacilities`).

### `campus_map_sources`
`id, university_id, campus_map_id, code (S01…), title, url, date, accessed, reliability, license`.

### `campus_map_models` (berkas GLB)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| id | ulid PK | |
| university_id, campus_map_id | | |
| place_id | ulid null | null = lapisan site (terrain/landscape) |
| role | enum `base`/`detail`/`lod`/`site` | |
| lod_index, max_distance | int/float null | untuk `role = lod` |
| disk, path, byte_length, sha256 | | berkas di storage privat, path berawalan `campus-maps/{university_id}/` |
| transform | json | `position`, `rotation`, `scale` (konvensi manifest) |
| bounds | json null | |
| confidence | enum Confidence | default `ESTIMATED` |
| sources | json | wajib tidak kosong sebelum publish |
| inspection | json | hasil pemeriksaan GLB (ukuran, segitiga, kompresi) saat unggah |
| status | enum `draft`/`published`/`retired` | |
| uploaded_by | FK users | |

### `campus_map_model_versions`
Snapshot manifest yang dipublikasikan: `id, university_id, campus_map_id, version (string), manifest (json), published_by, published_at`.
Publish = membuat baris baru + mengubah `campus_maps.published_version_id`. Rollback = menunjuk versi lama.

**Tanda publik.** Selain `campus_maps.is_public`, tabel `campus_map_places`,
`campus_map_floors`, `campus_map_rooms`, `campus_map_facilities`, dan
`campus_map_models` juga diberi kolom `is_public` (boolean, default `false`).
Endpoint publik hanya mengembalikan baris yang `is_public = true` **dan**
induknya juga publik; model 3D publik juga harus berstatus `published`.
Data seed dari `frontend/src/campus-map/data/` seluruhnya bersumber publik
(OSM + dokumen resmi yang dicantumkan), jadi boleh diimpor sebagai publik;
data baru yang diinput admin defaultnya **tidak** publik.

## 4. Endpoint baca untuk anggota (pengguna login)

Prefix `api/v1`, middleware `['auth:sanctum', 'tenant.access']`. Semua anggota
universitas boleh membaca — tidak perlu permission tambahan. Anggota dengan
hak kelola juga melihat entri yang belum publik (untuk pratinjau).

| Method & path | Respons (`ApiResponse::success`) |
| --- | --- |
| `GET /campus-maps` | `CampusDescriptor[]`: `{ id: slug, name, universityCode, manifestPath }` — hanya kampus universitas aktif |
| `GET /campus-maps/{slug}` | `CampusMapData` (bentuk persis `frontend/src/campus-map/types.ts`) |
| `GET /campus-maps/{slug}/manifest` | `ModelManifest` versi terpublikasi; URL model = signed URL berumur pendek |
| `GET /campus-maps/{slug}/models/{model}` | stream GLB; dicek tenant + status `published` (atau signed URL) |

Catatan:
- `universityCode` diisi dari `universities.code` milik baris tersebut, bukan
  dari request — frontend menolak data yang kodenya tidak cocok.
- Manifest saat ini file statis per universitas
  (`models/campus/uaj/bsd/manifest.json`). Dengan API, `manifestPath` diganti
  URL endpoint manifest; berkas GLB tidak lagi di `public/` supaya tidak bisa
  diakses lintas-tenant.
- Respons `GET /campus-maps/{slug}` boleh di-cache per `university_id + version`.
  **Jangan** menyimpan Collection mentah di payload `Cache::remember` — ubah ke
  array dulu (gotcha yang pernah merusak `.map()` di frontend).

## 4a. Endpoint baca publik (pengunjung tanpa login)

Prefix `api/v1/public`, middleware `['pmb.public', 'throttle:60,1']` (tanpa
`auth:sanctum`). **Hanya GET**; tidak ada endpoint tulis di bawah `/public`.

| Method & path | Respons |
| --- | --- |
| `GET /public/campus-maps` | `CampusDescriptor[]` — hanya kampus `is_public` universitas dari konteks publik |
| `GET /public/campus-maps/{slug}` | `CampusMapData` berisi hanya gedung/lantai/ruangan/fasilitas `is_public`; 404 bila kampus tidak publik atau milik universitas lain |
| `GET /public/campus-maps/{slug}/manifest` | `ModelManifest` hanya dengan model `published` + `is_public` |

- Pakai Resource khusus (`PublicCampusMapResource`) dengan **daftar putih**
  kolom: jangan kirim `created_by`/`updated_by`, catatan internal, status
  draft, path disk privat, `sha256`, hasil `inspection`, atau data pengguna.
- `universityCode` diisi dari universitas hasil `ResolvePublicTenant`, bukan
  dari input. Kode/slug universitas lain di URL tidak berpengaruh (data
  ter-scope ke tenant publik) → 404, bukan 403.
- Boleh di-cache publik (`Cache-Control: public, max-age=300` + ETag per
  `version`). GLB publik disajikan dari disk publik per universitas atau
  signed URL; draft tidak pernah bisa diunduh tanpa login.
- Frontend memanggilnya dengan `fetch` biasa (`credentials: 'omit'`, tanpa
  `Authorization`/`X-University-ID`) — lihat `publicGet` di
  `frontend/src/campus-map/services/campusMapService.ts`.

## 5. Endpoint kelola (halaman `/peta-kampus/kelola`)

Middleware `['auth:sanctum', 'tenant.access', 'permission:<slug>']` + Policy per
model (pola `BookPolicy`).

| Method & path | Permission |
| --- | --- |
| `POST/PATCH/DELETE /campus-maps[/{slug}]` | `campus_maps.create/update/delete` |
| `POST/PATCH/DELETE /campus-maps/{slug}/places[/{place}]` | `campus_maps.update` |
| `POST/PATCH/DELETE /campus-maps/{slug}/places/{place}/floors[/{floor}]` | `campus_maps.update` |
| `POST/PATCH/DELETE …/floors/{floor}/rooms[/{room}]` | `campus_maps.update` |
| `POST/PATCH/DELETE /campus-maps/{slug}/facilities[/{facility}]` | `campus_maps.update` |
| `POST /campus-maps/{slug}/models` (multipart) | `campus_maps.update` |
| `PATCH /campus-maps/{slug}/models/{model}` (transform, confidence, sources) | `campus_maps.update` |
| `POST /campus-maps/{slug}/publish` | `campus_maps.publish` |
| `GET /campus-maps/{slug}/versions`, `POST …/versions/{v}/restore` | `campus_maps.publish` |

**Unggah GLB** — terpisah dari FileManagement karena `StoreFileUploadRequest`
hanya menerima `pdf,jpg,jpeg,png,doc,docx,xls,xlsx`:
- `mimetypes:model/gltf-binary,application/octet-stream` + cek 4 byte pertama
  `glTF` dan versi 2 (jangan percaya ekstensi saja).
- Batas ukuran dari System Setting baru `campus_map.max_model_size_mb`
  (usul: 50 MB untuk detail; frontend memperingatkan di atas 5 MB / 15 MB).
- Simpan di disk privat `campus-maps/{university_id}/{campus}/{ulid}.glb`;
  hitung `sha256`; isi `inspection` (bisa memakai logika yang sama dengan
  `frontend/src/campus-map/lib/glbInspect.ts`).
- Model baru selalu `draft` + `confidence = ESTIMATED`; publish ditolak bila
  `sources` kosong.
- Catat ke modul AuditLog: unggah, ubah transform/verifikasi, publish, restore.

**Permission baru** (ditambahkan ke `PERMISSION_MAP` di
`RolePermissionSeeder` — belum dibuat sekarang):
`campus_maps.read` (opsional, bila nanti baca perlu dibatasi), `campus_maps.create`,
`campus_maps.update`, `campus_maps.delete`, `campus_maps.publish`.
Usul pemetaan: `university_owner` semua; peran operator sarana-prasarana
(bila ada) `update`; tidak ada untuk mahasiswa/dosen. Setelah slug ada, ganti
`CAMPUS_MAP_ADMIN_PERMISSION` di `frontend/src/campus-map/permissions.ts`.

## 6. Pertahanan berlapis di frontend (sudah ada)

- Tidak ada kampus bawaan: universitas tanpa entri → empty state.
- `listCampuses` membuang entri yang `universityCode`-nya bukan universitas aktif.
- `getCampus` menolak (`403` sisi klien) bila `campus.id` atau `universityCode`
  respons tidak cocok.
- `getModelManifest` menolak manifest dengan `campusId`/`universityCode` lain.
- Pergantian tenant (Tenant Switcher) memuat ulang seluruh data peta.
- Pengunjung: tidak ada token yang dikirim; konteks publik yang tidak dikenali
  (400) → empty state "Universitas tidak dikenali", tanpa fallback; tombol
  "Kelola peta" hanya untuk pengguna login dengan permission kelola.

## 7. Pengujian backend yang wajib saat implementasi (Pest)

1. Anggota UAJ: `GET /campus-maps` hanya berisi kampus UAJ.
2. Anggota universitas lain: `GET /campus-maps/bsd` milik UAJ → 404.
3. Tanpa universitas (pengguna tanpa membership, tanpa header) → 400.
4. Bukan anggota dengan `X-University-ID` universitas lain → 403; super_admin → 200.
5. Pengguna tanpa `campus_maps.update` → 403 untuk semua endpoint kelola.
6. Unggah: berkas bukan GLB, versi glTF ≠ 2, ukuran melebihi batas → 422.
7. Publish tanpa `sources` → 422; publish membuat versi baru, restore mengembalikan.
8. Stream model: model `draft` atau milik tenant lain → 404.
9. Bentuk respons `GET /campus-maps/{slug}` lolos skema zod frontend (uji kontrak).
10. Publik tanpa token: `GET /public/campus-maps` → 200 hanya kampus `is_public` milik universitas `X-University-Code`; kode tak dikenal → 400.
11. Publik: kampus/gedung/lantai/ruangan/fasilitas/model yang tidak publik (atau model `draft`) tidak muncul; slug kampus universitas lain → 404.
12. Publik: respons tidak memuat kolom di luar daftar putih (uji snapshot kunci JSON); `POST/PATCH/DELETE` di bawah `/public` → 405.
13. Publik: throttle 60/menit berlaku.

Jalankan dengan `php artisan test` (SQLite in-memory, non-parallel) — jangan
menjalankan migrasi/seed terhadap `.env` lokal (mengarah ke produksi).

## 8. Langkah migrasi dari statis ke API

1. Implementasi tabel + endpoint baca anggota & publik + uji §7.1–4 dan §7.10–13.
2. Impor data `frontend/src/campus-map/data/bsd` ke tabel (seeder/command satu kali per universitas, dijalankan lewat proses rilis).
3. Set `VITE_CAMPUS_MAP_SOURCE=api` di build frontend; jalankan e2e grup `api` dan `tenant`.
4. Endpoint kelola + unggah GLB + slug permission; ubah halaman kelola dari mode baca ke mode tulis.
5. Hapus `LOCAL_CAMPUSES` di `data/registry.ts` setelah semua universitas pindah.
