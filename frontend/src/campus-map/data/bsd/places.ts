import type { CampusPlace, Fact, FloorInfo, PlacePart, RoomInfo, RoomType } from '../../types'
import { BSD_OSM } from './osm.generated'

/**
 * Tempat (gedung & area) Kampus 3 BSD.
 *
 * Aturan pengisian (paket referensi, web_3d_modeling_spec.md):
 * - Setiap angka membawa `confidence` + `sources`. Yang tidak ada sumbernya
 *   diisi `null` + UNKNOWN — jangan ditebak.
 * - Footprint/posisi diambil dari OSM (osm.generated.ts), bukan digambar manual.
 * - Tinggi massa = jumlah level × tinggi lantai ASUMSI → selalu ESTIMATED,
 *   kecuali nanti ada data ukur.
 */

const unknown = <T>(note?: string): Fact<T> => ({ value: null, confidence: 'UNKNOWN', sources: [], note })

/** Footprint dari fitur OSM; kosong (dan tetap tampil di direktori) bila fitur tidak ada di hasil ekstraksi. */
function osmPart(wayId: string, id: string, name: string): PlacePart[] {
  const feature = BSD_OSM.buildings[wayId]
  const area = BSD_OSM.areas[wayId]
  const footprint = feature?.footprint ?? area?.polygon
  if (!footprint) {
    console.warn(`[campus-map] Fitur OSM way/${wayId} (${name}) tidak ditemukan di osm.generated.ts`)
    return []
  }
  return [{ id, name, footprint, sourceFeature: `way/${wayId}` }]
}

function osmArea(...wayIds: string[]): number | null {
  let total = 0
  for (const wayId of wayIds) {
    const size = BSD_OSM.buildings[wayId]?.area ?? BSD_OSM.areas[wayId]?.area
    if (size === undefined) return null
    total += size
  }
  return total
}

function footprintFact(note: string, ...wayIds: string[]): Fact<number> {
  const value = osmArea(...wayIds)
  return value === null
    ? unknown('Fitur OSM tidak tersedia.')
    : { value, confidence: 'OBSERVED', sources: ['S05', 'CALC'], note }
}

function rooms(floorId: string, type: RoomType, names: string[]): RoomInfo[] {
  return names.map((name) => ({
    id: `${floorId}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    type,
    sources: ['S04'],
    position: null,
  }))
}

function floor(id: string, label: string, order: number, roomList: RoomInfo[]): FloorInfo {
  return { id, label, order, rooms: roomList, planUrl: null }
}

const range = (prefix: string, from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, index) => `${prefix}${from + index}`)

/* --------------------------------------------------------------- */
/* Gedung A — lantai & ruangan dari S04 (lokasi hotspot, 2020)      */
/* --------------------------------------------------------------- */

const BUILDING_A_LEVELS: FloorInfo[] = [
  floor('lantai-dasar', 'Lantai Dasar', 0, [
    ...rooms('lantai-dasar', 'classroom', [...range('Kelas AG', 102, 111), 'Kelas AG201-A', 'Kelas AG201-B', 'Kelas AG202-A', 'Kelas AG202-B']),
    ...rooms('lantai-dasar', 'public', ['Selasar Gedung A Lantai Dasar']),
  ]),
  floor('lantai-1', 'Lantai 1', 1, [
    ...rooms('lantai-1', 'classroom', range('Kelas A', 102, 114)),
    ...rooms('lantai-1', 'public', ['Hall Gedung A Lantai 1', 'Selasar Gedung A Lantai 1']),
  ]),
  floor(
    'lantai-2',
    'Lantai 2',
    2,
    rooms('lantai-2', 'classroom', [
      ...range('Kelas A', 2105, 2107),
      ...range('Kelas A', 2112, 2115),
      ...range('Kelas A', 2201, 2208),
    ]),
  ),
  floor('lantai-3', 'Lantai 3', 3, rooms('lantai-3', 'public', ['Selasar Gedung A Lantai 3'])),
  floor('lantai-4', 'Lantai 4', 4, [
    ...rooms('lantai-4', 'classroom', ['Kelas A4206']),
    ...rooms('lantai-4', 'public', ['Selasar Gedung A Lantai 4']),
  ]),
  floor('lantai-5', 'Lantai 5', 5, [
    ...rooms('lantai-5', 'classroom', ['Kelas A5206']),
    ...rooms('lantai-5', 'public', ['Selasar Gedung A Lantai 5']),
  ]),
  floor('lantai-6', 'Lantai 6', 6, rooms('lantai-6', 'public', ['Selasar Gedung A Lantai 6'])),
  floor('lantai-7', 'Lantai 7', 7, [
    ...rooms('lantai-7', 'meeting', ['Ruang Rapat Bersama Gedung A Lantai 7']),
    ...rooms('lantai-7', 'library', ['Ruang Baca Perpustakaan Gedung A Lantai 7', 'Ruang Diskusi Perpustakaan Gedung A Lantai 7']),
  ]),
  floor('lantai-8', 'Lantai 8', 8, [
    ...rooms('lantai-8', 'public', ['Selasar Gedung A Lantai 8']),
    ...rooms('lantai-8', 'worship', ['Kapel Gedung A Lantai 8']),
  ]),
]

const DORMITORY_LEVELS: FloorInfo[] = [1, 2, 3].map((level) =>
  floor(`lantai-${level}`, `Lantai ${level}`, level - 1, rooms(`lantai-${level}`, 'public', [`Selasar Lantai ${level}`])),
)

export const BSD_PLACES: CampusPlace[] = [
  {
    id: 'building-a',
    kind: 'building',
    name: 'Gedung A',
    aliases: ['Gedung Utama', 'Building A', 'Main Academic Building'],
    category: 'academic',
    summary: {
      value: 'Gedung utama untuk kegiatan belajar-mengajar, ruang dosen, administrasi, laboratorium, dan kantin.',
      confidence: 'VERIFIED',
      sources: ['S01', 'PACK'],
    },
    status: {
      value: 'operational',
      confidence: 'VERIFIED',
      sources: ['S01'],
      note: 'Tercantum dalam inventaris gedung Sustainability Report 2024.',
    },
    floorCount: {
      value: 8,
      confidence: 'VERIFIED',
      sources: ['S01'],
      note: 'Halaman hotspot resmi (2020) menyebut Lantai Dasar dan Lantai 1–8, dan OSM mencatat 9 level — kemungkinan laporan tidak menghitung Lantai Dasar. Perlu konfirmasi.',
      alternatives: [{ value: 9, sources: ['S05', 'S04'] }],
    },
    grossFloorArea: { value: 30875, confidence: 'VERIFIED', sources: ['S01'] },
    footprintArea: footprintFact('Dihitung dari poligon OSM "Gedung Utama".', '722992904'),
    parts: osmPart('722992904', 'gedung-utama', 'Gedung Utama (OSM)'),
    massing: {
      height: 36,
      levelCount: 9,
      confidence: 'ESTIMATED',
      basis: '9 level (Lantai Dasar + Lantai 1–8) × 4,0 m per lantai (asumsi). Tinggi sebenarnya belum diukur.',
    },
    levels: BUILDING_A_LEVELS,
    facilities: [
      { name: 'Ruang kelas', confidence: 'VERIFIED', sources: ['S04', 'S09'] },
      { name: 'Ruang dosen', confidence: 'VERIFIED', sources: ['S01'] },
      { name: 'Administrasi', confidence: 'VERIFIED', sources: ['S01'] },
      { name: 'Laboratorium', confidence: 'VERIFIED', sources: ['S01'], note: 'Lantai dan jenis laboratorium belum diketahui.' },
      { name: 'Kantin', confidence: 'VERIFIED', sources: ['S01'], note: 'Lantai belum diketahui.' },
      { name: 'Hall', confidence: 'VERIFIED', sources: ['S04'], floorId: 'lantai-1' },
      { name: 'Perpustakaan (ruang baca & ruang diskusi)', confidence: 'VERIFIED', sources: ['S04'], floorId: 'lantai-7', note: 'Data 2020.' },
      { name: 'Ruang Rapat Bersama', confidence: 'VERIFIED', sources: ['S04'], floorId: 'lantai-7', note: 'Data 2020.' },
      { name: 'Kapel', confidence: 'VERIFIED', sources: ['S04', 'S09'], floorId: 'lantai-8', note: 'Lokasi lantai dari data 2020.' },
      { name: 'Hotspot Wi-Fi (selasar & sebagian ruang kelas)', confidence: 'VERIFIED', sources: ['S04'] },
    ],
    photos: [],
    notes: [
      'Footprint OSM "Gedung Utama" diidentifikasi sebagai Gedung A berdasarkan kesamaan nama dan jumlah lantai; konfirmasi dengan site plan resmi.',
      'Dokumen pembangunan awal menyebut dua massa utama 8 lantai, sedangkan OSM memetakan satu footprint "Gedung Utama" dan "Gedung Aneks" di sebelahnya. Massa fisik perlu dicek di lapangan.',
      'Daftar ruangan per lantai berasal dari lokasi hotspot Wi-Fi (2020) — bukan daftar ruangan lengkap dan posisinya di denah belum diketahui.',
    ],
    pickable: true,
  },
  {
    id: 'annex-building',
    kind: 'building',
    name: 'Gedung Aneks',
    aliases: ['Aneks', 'Annex'],
    category: 'unknown',
    summary: unknown('Fungsi gedung belum diketahui. Yang tersedia hanya nama dan footprint dari OSM (2023).'),
    status: unknown(),
    floorCount: unknown(),
    grossFloorArea: unknown('Tidak tercantum dalam inventaris gedung Sustainability Report 2024.'),
    footprintArea: footprintFact('Dihitung dari poligon OSM "Gedung Aneks".', '1135495893'),
    parts: osmPart('1135495893', 'gedung-aneks', 'Gedung Aneks (OSM)'),
    massing: {
      height: 12,
      levelCount: 0,
      confidence: 'UNKNOWN',
      basis: 'Jumlah lantai belum diketahui. Tinggi 12 m hanya penanda visual; massa digambar transparan.',
    },
    levels: [],
    facilities: [],
    photos: [],
    notes: ['Tidak ada di inventaris 2024 pada paket referensi — kemungkinan bangunan tambahan. Verifikasi fungsi, jumlah lantai, dan status penggunaan.'],
    pickable: true,
  },
  {
    id: 'sports-hall',
    kind: 'building',
    name: 'Gedung Olahraga',
    aliases: ['Sports Hall', 'Sporthall', 'GOR'],
    category: 'sports',
    summary: { value: 'Gedung olahraga (sporthall) kampus.', confidence: 'VERIFIED', sources: ['S09', 'S01'] },
    status: { value: 'operational', confidence: 'VERIFIED', sources: ['S01'], note: 'Tercantum dalam inventaris gedung Sustainability Report 2024.' },
    floorCount: {
      value: 2,
      confidence: 'OBSERVED',
      sources: ['S05'],
      note: 'Laporan 2024 tidak mencantumkan jumlah lantai; nilai dari tag OSM building:levels.',
    },
    grossFloorArea: { value: 2268, confidence: 'VERIFIED', sources: ['S01'] },
    footprintArea: footprintFact(
      'Dihitung dari poligon OSM. Lebih besar dari luas lantai laporan — kemungkinan tracing mengikuti tepi atap.',
      '583548514',
    ),
    parts: osmPart('583548514', 'gedung-olahraga', 'Gedung Olahraga (OSM)'),
    massing: {
      height: 10,
      levelCount: 2,
      confidence: 'ESTIMATED',
      basis: '2 level (OSM) × 5,0 m (asumsi bangunan bentang lebar). Profil atap belum diketahui.',
    },
    levels: [],
    facilities: [{ name: 'Fasilitas olahraga multi-cabang', confidence: 'OBSERVED', sources: ['S05'], note: 'Tag OSM sport=multi; cabang olahraga belum dirinci.' }],
    photos: [],
    notes: ['Bentang, profil atap, dan pintu masuk belum didokumentasikan (shot list A08).'],
    pickable: true,
  },
  {
    id: 'dormitory',
    kind: 'building',
    name: 'Asrama (Dormitory)',
    aliases: ['Dormitory', 'Asrama', 'Asrama Putra', 'Asrama Putri', 'Gedung Dormitory'],
    category: 'residential',
    summary: {
      value: 'Hunian mahasiswa di dalam lingkungan kampus, dengan sistem keamanan 24 jam dan akses Wi-Fi.',
      confidence: 'VERIFIED',
      sources: ['S03', 'S09'],
    },
    status: { value: 'operational', confidence: 'VERIFIED', sources: ['S03'] },
    floorCount: {
      value: 3,
      confidence: 'VERIFIED',
      sources: ['S01', 'S05'],
      note: 'Halaman Student Life resmi menyebut gedung 4 lantai. Hotspot 2020 mencatat selasar Lantai 1–3. Verifikasi kondisi terbangun.',
      alternatives: [{ value: 4, sources: ['S09'] }],
    },
    grossFloorArea: { value: 3168, confidence: 'VERIFIED', sources: ['S01'], note: 'Total untuk asrama.' },
    footprintArea: footprintFact('Jumlah dua poligon OSM: Asrama Putra + Asrama Putri.', '752931254', '752931253'),
    parts: [
      ...osmPart('752931254', 'asrama-putra', 'Asrama Putra'),
      ...osmPart('752931253', 'asrama-putri', 'Asrama Putri'),
    ],
    massing: {
      height: 9.6,
      levelCount: 3,
      confidence: 'ESTIMATED',
      basis: '3 level (laporan 2024 & OSM) × 3,2 m per lantai (asumsi hunian).',
    },
    levels: DORMITORY_LEVELS,
    facilities: [
      { name: 'Sistem keamanan 24 jam', confidence: 'VERIFIED', sources: ['S03', 'S09'] },
      { name: 'Wi-Fi', confidence: 'VERIFIED', sources: ['S03', 'S09'] },
      { name: 'CCTV', confidence: 'VERIFIED', sources: ['S09'] },
      { name: 'Sepeda internal gratis untuk penghuni', confidence: 'VERIFIED', sources: ['S03'] },
      { name: 'Kamar untuk 2 mahasiswa: tempat tidur, meja belajar, lemari, AC', confidence: 'VERIFIED', sources: ['S09'] },
      { name: 'Lobby', confidence: 'VERIFIED', sources: ['S04'], note: 'Lantai belum diketahui.' },
    ],
    photos: [],
    notes: [
      'OSM memetakan dua bangunan: Asrama Putra dan Asrama Putri. Luas lantai laporan (3.168 m²) adalah total asrama.',
      'Daftar selasar per lantai (hotspot 2020) tidak menyebut gedung putra atau putri.',
    ],
    pickable: true,
  },
  {
    id: 'clinic',
    kind: 'building',
    name: 'Klinik Atma Jaya',
    aliases: ['Klinik', 'Clinic', 'Poliklinik'],
    category: 'health',
    summary: { value: 'Klinik yang tercatat dalam inventaris gedung Kampus BSD.', confidence: 'VERIFIED', sources: ['S01', 'S05'] },
    status: { value: 'operational', confidence: 'VERIFIED', sources: ['S01'], note: 'Tercantum dalam inventaris gedung Sustainability Report 2024.' },
    floorCount: {
      value: 2,
      confidence: 'OBSERVED',
      sources: ['S05'],
      note: 'Laporan 2024 tidak mencantumkan jumlah lantai. Luas lantai laporan (206 m²) hampir sama dengan footprint OSM, yang lebih cocok dengan 1 lantai — perlu dicek.',
    },
    grossFloorArea: { value: 206, confidence: 'VERIFIED', sources: ['S01'] },
    footprintArea: footprintFact('Dihitung dari poligon OSM "Klinik Atma Jaya".', '583548522'),
    parts: osmPart('583548522', 'klinik', 'Klinik Atma Jaya (OSM)'),
    massing: { height: 7, levelCount: 2, confidence: 'ESTIMATED', basis: '2 level (OSM) × 3,5 m per lantai (asumsi).' },
    levels: [],
    facilities: [],
    photos: [],
    notes: [
      'OSM mencantumkan jam buka, tetapi tidak ditampilkan karena belum diverifikasi dengan pengelola klinik.',
      'Belum dipastikan apakah klinik berdiri sendiri atau menyatu dengan bangunan lain (shot list A09).',
    ],
    pickable: true,
  },
  {
    id: 'parking',
    kind: 'area',
    name: 'Area Parkir',
    aliases: ['Parkir', 'Parking', 'Lahan Parkir'],
    category: 'parking',
    summary: { value: 'Lahan parkir di bagian utara kampus, dekat gerbang ke Jalan Raya Cisauk.', confidence: 'OBSERVED', sources: ['S05'] },
    status: unknown(),
    floorCount: unknown(),
    grossFloorArea: unknown(),
    footprintArea: footprintFact('Dihitung dari poligon OSM amenity=parking.', '722992903'),
    parts: osmPart('722992903', 'parkir', 'Area Parkir (OSM)'),
    massing: null,
    surface: 'parking',
    levels: [],
    facilities: [],
    photos: [],
    notes: ['Kapasitas, tata letak petak, dan jenis kendaraan belum diketahui (shot list A11).'],
    pickable: true,
  },
  {
    id: 'bicycle-parking',
    kind: 'area',
    name: 'Parkir Sepeda Beratap',
    aliases: ['Parkir Sepeda', 'Bicycle Parking', 'Rak Sepeda'],
    category: 'parking',
    summary: {
      value: 'Parkir sepeda beratap (rak) yang dikelola universitas, di dekat asrama.',
      confidence: 'OBSERVED',
      sources: ['S05'],
    },
    status: unknown(),
    floorCount: unknown(),
    grossFloorArea: unknown(),
    footprintArea: footprintFact('Dihitung dari poligon OSM amenity=bicycle_parking.', '752931250'),
    parts: osmPart('752931250', 'parkir-sepeda', 'Parkir Sepeda (OSM)'),
    massing: null,
    surface: 'paving',
    levels: [],
    facilities: [],
    photos: [],
    notes: ['Kemungkinan terkait layanan sepeda internal asrama (S03) — belum dikonfirmasi.'],
    pickable: true,
  },
  {
    id: 'lake',
    kind: 'area',
    name: 'Danau',
    aliases: ['Danau Kampus', 'Kolam', 'Lake', 'Pond'],
    category: 'open-space',
    summary: { value: 'Danau dengan ruang terbuka hijau di sekitarnya.', confidence: 'VERIFIED', sources: ['S09'] },
    status: unknown(),
    floorCount: unknown(),
    grossFloorArea: unknown(),
    footprintArea: footprintFact('Luas permukaan dari poligon OSM (water=pond).', '1135495892'),
    parts: osmPart('1135495892', 'danau', 'Danau (OSM)'),
    massing: null,
    surface: 'water',
    levels: [],
    facilities: [],
    photos: [],
    notes: ['Garis tepi dari OSM. Kedalaman, tepi penahan, dan jalur di sekeliling danau belum diketahui (shot list A12).'],
    pickable: true,
  },
  {
    id: 'park',
    kind: 'area',
    name: 'Taman',
    aliases: ['Park', 'Taman Kampus'],
    category: 'open-space',
    summary: { value: 'Area taman kecil di dekat gerbang utara.', confidence: 'OBSERVED', sources: ['S05'] },
    status: unknown(),
    floorCount: unknown(),
    grossFloorArea: unknown(),
    footprintArea: footprintFact('Dihitung dari poligon OSM leisure=park.', '1434651738'),
    parts: osmPart('1434651738', 'taman', 'Taman (OSM)'),
    massing: null,
    surface: 'park',
    levels: [],
    facilities: [],
    photos: [],
    notes: [],
    pickable: true,
  },
  {
    id: 'open-space',
    kind: 'area',
    name: 'Ruang Terbuka Hijau',
    aliases: ['RTH', 'Area Terbuka', 'Landscape', 'Lahan Hijau'],
    category: 'open-space',
    summary: {
      value: 'Sebagian besar lahan kampus adalah ruang terbuka: 188.609 m² atau 94,30% dari luas lahan.',
      confidence: 'VERIFIED',
      sources: ['S01'],
    },
    status: unknown(),
    floorCount: unknown(),
    grossFloorArea: unknown(),
    footprintArea: footprintFact(
      'Poligon OSM natural=scrub (semak). Definisinya berbeda dengan angka ruang terbuka pada laporan 2024.',
      '1434651737',
    ),
    parts: osmPart('1434651737', 'ruang-terbuka', 'Ruang Terbuka (OSM natural=scrub)'),
    massing: null,
    surface: 'grass',
    levels: [],
    facilities: [],
    photos: [],
    notes: ['Vegetasi pada peta hanya ilustrasi sebaran di dalam poligon ini — bukan posisi pohon sebenarnya.'],
    pickable: false,
  },
]
