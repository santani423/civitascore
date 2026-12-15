import {
  BedDouble,
  CircleHelp,
  Dumbbell,
  GraduationCap,
  SquareParking,
  Stethoscope,
  Trees,
  type LucideIcon,
} from 'lucide-react'
import type { Confidence, PlaceCategory, PlaceStatus, RoomType } from '../types'

export const CATEGORY_META: Record<PlaceCategory, { label: string; icon: LucideIcon }> = {
  academic: { label: 'Akademik', icon: GraduationCap },
  residential: { label: 'Hunian', icon: BedDouble },
  sports: { label: 'Olahraga', icon: Dumbbell },
  health: { label: 'Kesehatan', icon: Stethoscope },
  parking: { label: 'Parkir', icon: SquareParking },
  'open-space': { label: 'Ruang terbuka', icon: Trees },
  unknown: { label: 'Fungsi belum diketahui', icon: CircleHelp },
}

export const CATEGORY_ORDER: PlaceCategory[] = ['academic', 'residential', 'sports', 'health', 'parking', 'open-space', 'unknown']

export const CONFIDENCE_META: Record<Confidence, { label: string; description: string }> = {
  VERIFIED: { label: 'Terverifikasi', description: 'Didukung dokumen atau sumber resmi.' },
  OBSERVED: { label: 'Teramati', description: 'Terlihat dari citra/peta/foto, belum diukur.' },
  ESTIMATED: { label: 'Estimasi', description: 'Perkiraan untuk kebutuhan visual — perlu divalidasi.' },
  UNKNOWN: { label: 'Belum diketahui', description: 'Tidak ada data; tidak diisi dengan perkiraan.' },
}

export const STATUS_LABEL: Record<PlaceStatus, string> = {
  operational: 'Beroperasi',
  'under-construction': 'Dalam pembangunan',
  closed: 'Tidak digunakan',
  unknown: 'Belum diketahui',
}

export const ROOM_TYPE_LABEL: Record<RoomType, string> = {
  classroom: 'Ruang kelas',
  laboratory: 'Laboratorium',
  administration: 'Administrasi',
  library: 'Perpustakaan',
  worship: 'Ibadah',
  meeting: 'Ruang rapat',
  public: 'Area umum',
  residential: 'Hunian',
  other: 'Lainnya',
}

export function formatSquareMeters(value: number): string {
  return `${value.toLocaleString('id-ID')} m²`
}
