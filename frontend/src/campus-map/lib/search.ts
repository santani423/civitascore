import { ROOM_CATEGORY_LABEL } from '../building/labels'
import { findDetailedFloor, floorStatusOf } from '../building/registry'
import type { CampusPlace, Facility } from '../types'
import { ROOM_TYPE_LABEL } from './labels'
import type { PlanRoomIndex } from './roomIndex'

/**
 * Status data lokasi sebuah hasil — ditampilkan sebagai lencana supaya daftar nama
 * tidak dikira geometri:
 *  - `plan`       ruang hasil rekonstruksi denah (poligon & 3D tersedia);
 *  - `unplaced`   tercatat (inventaris S04/fasilitas) di lantai berdenah, tetapi posisinya di denah belum dipetakan;
 *  - `no-plan`    tercatat di lantai yang denahnya tidak tersedia;
 *  - `unverified` lantai yang keberadaannya belum terverifikasi.
 */
export type HitStatus = 'plan' | 'unplaced' | 'no-plan' | 'unverified'

export interface PlaceHit {
  kind: 'place'
  place: CampusPlace
  /** Teks yang cocok bila bukan nama tempat, mis. "Ruang Baca Perpustakaan · Lantai 7". */
  context: string | null
  /** Lantai yang dibuka saat hasil dipilih (fasilitas/ruangan). */
  floorId: string | null
  /** Ruangan yang dipilih saat hasil dipilih. */
  roomId: string | null
  /** Asal hasil: nama/alias tempat, fasilitas, inventaris ruang S04, atau ruang denah. */
  source: 'place' | 'facility' | 'inventory' | 'plan'
  status: HitStatus | null
  score: number
}

/** Fasilitas yang tercatat di sumber resmi tetapi lokasinya belum bisa dipetakan — tampil sebagai info, tidak bisa dipilih. */
export interface UnmappedHit {
  kind: 'unmapped'
  facility: Facility
  score: number
}

export type SearchHit = PlaceHit | UnmappedHit

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function matches(haystack: string, tokens: string[]): boolean {
  const normalized = normalizeText(haystack)
  return tokens.every((token) => normalized.includes(token))
}

export function searchHitKey(hit: SearchHit): string {
  return hit.kind === 'place' ? `${hit.place.id}|${hit.floorId ?? ''}|${hit.roomId ?? ''}|${hit.context ?? ''}` : `unmapped|${hit.facility.name}`
}

/**
 * Cari tempat berdasarkan nama, alias, fasilitas, ruangan (nama atau
 * jenisnya), lalu fasilitas kampus yang belum terpetakan. Setiap token
 * kueri harus muncul (AND); hasil diurutkan berdasarkan relevansi.
 * Satu gedung bisa muncul beberapa kali bila beberapa ruangannya cocok.
 */
/** Status lokasi untuk entri yang bukan ruang denah (fasilitas/inventaris) di lantai `floorId`. */
function floorHitStatus(placeId: string, floorId: string | null): HitStatus | null {
  const status = floorStatusOf(placeId, floorId)?.status
  if (status === 'geometry') return 'unplaced'
  if (status === 'no-plan') return 'no-plan'
  if (status === 'unverified') return 'unverified'
  return null
}

export function searchPlaces(places: CampusPlace[], query: string, unmapped: Facility[] = [], planRooms: PlanRoomIndex | null = null): SearchHit[] {
  const tokens = normalizeText(query).split(' ').filter(Boolean)
  if (tokens.length === 0) return []
  const joined = tokens.join(' ')
  const hits: SearchHit[] = []
  const place = (
    item: CampusPlace,
    context: string | null,
    score: number,
    source: PlaceHit['source'],
    floorId: string | null = null,
    roomId: string | null = null,
    status: HitStatus | null = null,
  ) => hits.push({ kind: 'place', place: item, context, floorId, roomId, source, status, score })

  for (const item of places) {
    const name = normalizeText(item.name)
    if (name.startsWith(joined)) place(item, null, 100, 'place')
    else if (matches(item.name, tokens)) place(item, null, 85, 'place')
    else {
      const alias = item.aliases.find((value) => matches(value, tokens))
      if (alias) place(item, `Juga disebut “${alias}”`, 75, 'place')
    }

    for (const facility of item.facilities) {
      if (!matches(facility.name, tokens)) continue
      const floorLabel = facility.floorId ? item.levels.find((level) => level.id === facility.floorId)?.label : null
      const where = floorLabel ?? (facility.note && /lantai/i.test(facility.note) ? 'lantai belum diketahui' : null)
      place(item, where ? `${facility.name} · ${where}` : facility.name, 60, 'facility', facility.floorId ?? null, null, floorHitStatus(item.id, facility.floorId ?? null))
    }

    for (const level of item.levels) {
      for (const room of level.rooms) {
        const byName = matches(room.name, tokens)
        if (!byName && !matches(ROOM_TYPE_LABEL[room.type], tokens)) continue
        place(item, `${room.name} · ${level.label}`, byName ? 50 : 40, 'inventory', level.id, room.id, floorHitStatus(item.id, level.id))
      }
    }
  }

  // Ruang hasil rekonstruksi denah (lintas lantai). Semua token harus ada di nama/label/jenis/lantai/gedung,
  // dan minimal satu token di nama, label denah, atau jenisnya (kueri "lantai 4" saja tidak mendaftar semua ruang).
  const building = planRooms ? places.find((item) => item.id === planRooms.placeId) : undefined
  if (planRooms && building) {
    for (const room of planRooms.rooms) {
      const floorLabel = building.levels.find((level) => level.id === room.floorId)?.label ?? findDetailedFloor(building.id, room.floorId)?.label ?? room.floorId
      const category = ROOM_CATEGORY_LABEL[room.category] ?? ''
      if (!matches(`${room.name} ${room.label} ${category} ${floorLabel} ${building.name}`, tokens)) continue
      const own = normalizeText(`${room.name} ${room.label} ${category}`)
      if (!tokens.some((token) => own.includes(token))) continue
      const roomName = normalizeText(room.name)
      const score = roomName.startsWith(joined) ? 58 : matches(room.name, tokens) ? 56 : matches(`${room.name} ${room.label}`, tokens) ? 52 : 46
      place(building, `${room.name} · ${floorLabel}`, score, 'plan', room.floorId, room.id, 'plan')
    }
  }

  for (const facility of unmapped) {
    if (matches(facility.name, tokens)) hits.push({ kind: 'unmapped', facility, score: 30 })
  }

  const label = (hit: SearchHit) => (hit.kind === 'place' ? `${hit.place.name} ${hit.context ?? ''}` : hit.facility.name)
  return hits.sort((a, b) => b.score - a.score || label(a).localeCompare(label(b), 'id', { numeric: true }))
}

/**
 * Pencarian cepat untuk kebutuhan umum. Kata kuncinya dicari dengan
 * `searchPlaces` biasa — chip tidak menambah data; bila tidak ada data
 * lokasinya (mis. toilet), hasilnya menyatakan data belum tersedia.
 */
export const QUICK_SEARCHES: Array<{ label: string; query: string }> = [
  { label: 'Ruang kelas', query: 'kelas' },
  { label: 'Laboratorium', query: 'laboratorium' },
  { label: 'Perpustakaan', query: 'perpustakaan' },
  { label: 'Kantin', query: 'kantin' },
  { label: 'Klinik', query: 'klinik' },
  { label: 'Toilet', query: 'toilet' },
  { label: 'Kapel', query: 'kapel' },
  { label: 'Parkir', query: 'parkir' },
  { label: 'Olahraga', query: 'olahraga' },
]
