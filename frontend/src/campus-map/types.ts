/**
 * Kontrak data 3D Campus Map.
 *
 * Bentuknya sengaja sama dengan respons yang nanti dikirim API Laravel
 * (lihat src/campus-map/README.md §API) — saat sumber data berpindah dari
 * file lokal ke backend, komponen tidak perlu berubah.
 *
 * Koordinat lokal mengikuti paket referensi modeling: meter, x = timur,
 * y = utara (Z-up). Konversi ke ruang Three.js (Y-up) hanya di
 * lib/coordinates.ts.
 */

/** Tingkat kepastian sebuah fakta — definisi dari web_3d_modeling_spec.md. */
export type Confidence = 'VERIFIED' | 'OBSERVED' | 'ESTIMATED' | 'UNKNOWN'

export interface SourceRef {
  id: string
  title: string
  url?: string
  /** Tanggal terbit/tanggal halaman, bila tercantum. */
  date?: string
  /** Tanggal sumber terakhir diperiksa. */
  accessed?: string
  reliability: string
  license?: string
}

/** Sebuah nilai beserta tingkat kepastian dan sumbernya. `value: null` = belum diketahui. */
export interface Fact<T> {
  value: T | null
  confidence: Confidence
  sources: string[]
  note?: string
  /** Nilai berbeda dari sumber lain — ditampilkan sebagai konflik data, bukan disembunyikan. */
  alternatives?: Array<{ value: T; sources: string[] }>
}

export type LocalPoint = readonly [x: number, y: number]
/** Ring poligon tanpa titik penutup, CCW. */
export type LocalPolygon = readonly LocalPoint[]

export type PlaceKind = 'building' | 'area'

export type PlaceCategory = 'academic' | 'residential' | 'sports' | 'health' | 'parking' | 'open-space' | 'unknown'

export type PlaceStatus = 'operational' | 'under-construction' | 'closed' | 'unknown'

/** Permukaan area datar (warna render). */
export type AreaSurface = 'grass' | 'park' | 'water' | 'parking' | 'paving'

export type RoomType =
  | 'classroom'
  | 'laboratory'
  | 'administration'
  | 'library'
  | 'worship'
  | 'meeting'
  | 'public'
  | 'residential'
  | 'other'

export interface RoomInfo {
  id: string
  name: string
  type: RoomType
  sources: string[]
  /** Posisi ruangan pada denah — null selama denah resmi belum tersedia. */
  position: LocalPoint | null
  note?: string
}

export interface FloorInfo {
  id: string
  /** Label sesuai penamaan resmi, mis. "Lantai Dasar", "Lantai 7". */
  label: string
  /** Urutan vertikal dari bawah, 0 = lantai paling bawah yang dimodelkan. */
  order: number
  rooms: RoomInfo[]
  /** Gambar denah resmi (SVG/PNG). null = belum tersedia, jangan diganti denah karangan. */
  planUrl: string | null
}

export interface Facility {
  name: string
  confidence: Confidence
  sources: string[]
  /** Lantai tempat fasilitas berada, bila diketahui (merujuk FloorInfo.id). */
  floorId?: string
  note?: string
}

export interface PlacePart {
  id: string
  name: string
  footprint: LocalPolygon
  /** Asal footprint, mis. "way/722992904" untuk OpenStreetMap. */
  sourceFeature?: string
}

/** Massa placeholder yang dirender selama model GLB asli belum ada. */
export interface PlaceholderMassing {
  /** Tinggi total (meter) yang dipakai untuk render. */
  height: number
  /** Jumlah pita lantai yang digambar. */
  levelCount: number
  confidence: Confidence
  /** Penjelasan cara tinggi diperoleh — selalu tampil di panel detail. */
  basis: string
}

export interface CampusPlace {
  id: string
  kind: PlaceKind
  name: string
  /** Nama lain untuk pencarian (mis. "Gedung Utama", "Dormitory"). */
  aliases: string[]
  category: PlaceCategory
  summary: Fact<string>
  status: Fact<PlaceStatus>
  /** Jumlah lantai menurut sumber, bisa berbeda dari `levels.length`. */
  floorCount: Fact<number>
  grossFloorArea: Fact<number>
  footprintArea: Fact<number>
  parts: PlacePart[]
  massing: PlaceholderMassing | null
  /** Hanya untuk `kind: 'area'`. */
  surface?: AreaSurface
  levels: FloorInfo[]
  facilities: Facility[]
  photos: Array<{ url: string; caption: string; sources: string[] }>
  /** Catatan konflik data / hal yang perlu diverifikasi. */
  notes: string[]
  /** false = hanya bisa dipilih dari direktori (mis. area luas yang menutupi tanah kampus). */
  pickable: boolean
}

export type PathKind = 'service' | 'footway' | 'track' | 'road' | 'rail'

export interface SitePath {
  id: string
  kind: PathKind
  points: readonly LocalPoint[]
  width: number
  name?: string
}

export interface SiteGeometry {
  boundary: LocalPolygon
  paths: SitePath[]
  walls: Array<readonly LocalPoint[]>
  /** Bangunan tanpa nama/fungsi yang diketahui — ditampilkan sebagai konteks, tidak masuk direktori. */
  contextBuildings: Array<{ id: string; footprint: LocalPolygon; height: number; label: string }>
  gates: Array<{ id: string; position: LocalPoint; kind: 'gate' | 'barrier'; label: string }>
  /** Titik sebaran vegetasi ILUSTRATIF (bukan posisi pohon sebenarnya). */
  vegetation: { points: readonly LocalPoint[]; illustrative: true; basis: string }
  /** Metadata jaringan jalur untuk rute (lihat lib/routing.ts). */
  walkNetwork: WalkNetworkInfo
}

export interface WalkNetworkInfo {
  /** Jenis `paths` yang boleh dilalui pejalan kaki. */
  kinds: PathKind[]
  /**
   * true hanya bila jaringan & pintu masuk gedung sudah dicek di lapangan.
   * Selama false, UI menampilkan rute sebagai indikasi TANPA jarak/waktu tempuh.
   */
  validated: boolean
  basis: string
  /** Kecepatan jalan (m/detik) untuk estimasi waktu — hanya dipakai bila `validated`. */
  walkingSpeed: number
}

export interface CampusInfo {
  id: string
  name: string
  university: string
  /**
   * Kode universitas pemilik (kolom `universities.code`). Dicocokkan dengan
   * universitas aktif sebelum peta ditampilkan — lihat campusMapService.
   */
  universityCode: string
  address: Fact<string>
  opened: Fact<string>
  landArea: Fact<number>
  openSpaceShare: Fact<number>
  access: Fact<string>
  /** Fasilitas yang diketahui ada di kampus tetapi lokasinya belum bisa dipetakan. */
  unmappedFacilities: Facility[]
  /** Titik acuan adegan 3D — bukan titik kontrol survei. */
  sceneOrigin: { lat: number; lon: number; note: string }
  dataNotes: string[]
}

export interface CampusMapData {
  campus: CampusInfo
  places: CampusPlace[]
  site: SiteGeometry
  sources: SourceRef[]
  attribution: { text: string; url: string; license: string; extractedAt: string }
}

/* ------------------------------------------------------------------ */
/* Manifest model 3D (public/models/campus/<id>/manifest.json)          */
/* ------------------------------------------------------------------ */

export type Vec3 = [x: number, y: number, z: number]

/** Satu tingkat detail. Urutkan dari paling detail (LOD 0) ke paling ringan. */
export interface ModelLod {
  url: string
  /** Dipakai selama jarak kamera ke gedung ≤ nilai ini (meter). Tingkat terakhir boleh tanpa batas. */
  maxDistance?: number
}

export interface ModelSourceRef {
  title: string
  url?: string
  author?: string
  license?: string
  /** Tanggal pengambilan foto/survei yang menjadi dasar model. */
  capturedAt?: string
}

export interface ModelAsset {
  /**
   * Model bawaan. Tanpa `lods`: dipakai di semua jarak. Dengan `lods`: dimuat
   * lebih dulu sebagai pratinjau ringan (progressive loading) sementara
   * tingkat yang sesuai jarak diunduh — sebaiknya file paling ringan.
   */
  url: string
  /** Tingkat detail berdasarkan jarak kamera (LOD 0–3). */
  lods?: ModelLod[]
  /** Model detail — baru dimuat saat gedung dipilih (kompatibel dengan manifest lama). */
  detailUrl?: string
  /** Nama model untuk halaman kelola, mis. "Gedung A — massa + fasad utara". */
  name?: string
  /** Kategori aset bebas, mis. "building", "landscape". Informasi saja. */
  category?: string
  /** Versi model; ditambahkan ke URL (`?v=`) supaya cache browser diperbarui saat model diganti. */
  version?: string
  /** Transformasi bila model TIDAK diekspor dalam koordinat kampus (meter lokal: x timur, y utara, z naik). */
  position?: Vec3
  /** Rotasi derajat pada sumbu lokal [x, y, z]; z = putaran horizontal. */
  rotation?: Vec3
  /** Lama: sama dengan `rotation[2]`. Diabaikan bila `rotation` diisi. */
  rotationDeg?: number
  scale?: number | Vec3
  /** Kotak batas dalam koordinat kampus (meter). Bila diisi, dipakai untuk fokus kamera & posisi label. */
  bounds?: { min: Vec3; max: Vec3 }
  /** Tingkat keyakinan bentuk model (VERIFIED = diukur/dari gambar teknis). */
  confidence?: Confidence
  sources?: ModelSourceRef[]
  note?: string
}

export interface SiteLayerAsset {
  id: string
  url: string
  /** Lapisan prosedural yang disembunyikan saat model ini tersedia. */
  replaces?: Array<'ground' | 'paths' | 'vegetation' | 'context-buildings'>
}

export interface ModelManifest {
  version: 1
  campusId: string
  /** Kode universitas pemilik; bila diisi harus sama dengan kampus yang diminta. */
  universityCode?: string
  /** Path decoder self-hosted. Kosong = format terkompresi itu tidak diaktifkan (tidak ada CDN eksternal). */
  decoders?: { draco?: string; ktx2?: string }
  /** Model per tempat, kunci = CampusPlace.id. */
  places: Record<string, ModelAsset>
  site: SiteLayerAsset[]
}

/* ------------------------------------------------------------------ */
/* Keluaran scripts/campus-map/extract-osm.mjs                          */
/* ------------------------------------------------------------------ */

interface OsmFeatureMeta {
  osmId: string
  version: number
  timestamp: string
  tags: Record<string, string>
}

export interface OsmExtract {
  meta: {
    source: string
    attribution: string
    license: string
    licenseUrl: string
    extractedAt: string
    campusWay: string
    campusWayVersion: number
    campusWayTimestamp: string
    origin: { lat: number; lon: number }
    units: string
  }
  boundary: LocalPoint[]
  boundaryArea: number
  buildings: Record<string, OsmFeatureMeta & { footprint: LocalPoint[]; area: number }>
  areas: Record<string, OsmFeatureMeta & { polygon: LocalPoint[]; area: number }>
  paths: Array<OsmFeatureMeta & { points: LocalPoint[] }>
  walls: Array<OsmFeatureMeta & { points: LocalPoint[] }>
  context: Array<OsmFeatureMeta & { points: LocalPoint[] }>
  gates: Array<{ osmId: string; kind: string; position: LocalPoint; tags: Record<string, string> }>
}

/* ------------------------------------------------------------------ */
/* Universitas → kampus                                                 */
/* ------------------------------------------------------------------ */

/** Universitas yang petanya ditampilkan, menurut backend (lihat `access`). */
export interface ActiveUniversity {
  id: string
  code: string
  name: string
  shortName: string | null
  /**
   * Dari mana universitas ini ditentukan: `session` = tenant pengguna login
   * (GET /tenant/profile), `public` = konteks publik pengunjung tanpa login
   * (GET /pmb/public/site + X-University-Code). Menentukan endpoint data peta
   * mana yang dipakai pada mode `api`.
   */
  access: 'session' | 'public'
}

/** Satu kampus yang punya peta 3D. */
export interface CampusDescriptor {
  /** Unik dalam satu universitas. */
  id: string
  name: string
  universityCode: string
  /** Lokasi manifest model — path relatif BASE_URL atau URL absolut. */
  manifestPath: string
}
