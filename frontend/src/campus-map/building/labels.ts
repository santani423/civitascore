import type { RoomCategory } from './types'

export const ROOM_CATEGORY_LABEL: Record<RoomCategory, string> = {
  classroom: 'Ruang kelas',
  lab: 'Laboratorium',
  office: 'Kantor / ruang kerja',
  circulation: 'Sirkulasi',
  stair: 'Tangga',
  lift: 'Lift',
  toilet: 'Toilet',
  storage: 'Gudang',
  service: 'Utilitas',
  worship: 'Ibadah',
  'public-service': 'Layanan umum',
  'student-activity': 'Kegiatan mahasiswa',
  'open-area': 'Area terbuka',
  unknown: 'Fungsi belum diketahui',
}

/** Urutan kategori di daftar ruang & pencarian. */
export const ROOM_CATEGORY_ORDER: RoomCategory[] = [
  'classroom',
  'lab',
  'office',
  'public-service',
  'student-activity',
  'worship',
  'circulation',
  'open-area',
  'toilet',
  'storage',
  'service',
  'stair',
  'lift',
  'unknown',
]

/** Elevasi denah (m, Lantai 1 = ±0,00) dalam format denah: +12,00 / −3,50 / ±0,00. */
export function formatLevel(levelM: number): string {
  if (levelM === 0) return '±0,00'
  return `${levelM > 0 ? '+' : '−'}${Math.abs(levelM).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * Kanvas 3D lebih sempit dari ini (ponsel potret): label lantai rumah boneka diringkas jadi satu baris dan
 * kamera menyisakan ruang di kanan untuk kolom label.
 */
export const NARROW_CANVAS_PX = 640

/** "Lantai Dasar" → "Dasar", "Lantai 4" → "L4" (tombol ringkas). */
export function shortFloorLabel(label: string): string {
  return label.replace(/^Lantai (\d+)$/, 'L$1').replace(/^Lantai /, '')
}

/** Tiga keadaan rekonstruksi per lantai (lihat FloorPlanStatus di registry). */
export const FLOOR_STATUS_META = {
  geometry: { short: 'denah 3D', text: 'Denah resmi tersedia — ruang direkonstruksi dari denah.' },
  'no-plan': { short: 'tanpa denah', text: 'Lantai tercatat di sumber resmi, tetapi denahnya tidak tersedia — tidak ada geometri ruang yang digambar.' },
  unverified: { short: 'belum terverifikasi', text: 'Keberadaan lantai ini belum terverifikasi — tidak ada denah maupun geometri.' },
} as const
