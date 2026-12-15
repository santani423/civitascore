import type { CampusPlace, Facility } from '../types'
import { ROOM_TYPE_LABEL } from './labels'

export interface PlaceHit {
  kind: 'place'
  place: CampusPlace
  /** Teks yang cocok bila bukan nama tempat, mis. "Ruang Baca Perpustakaan · Lantai 7". */
  context: string | null
  /** Lantai yang dibuka saat hasil dipilih (fasilitas/ruangan). */
  floorId: string | null
  /** Ruangan yang dipilih saat hasil dipilih. */
  roomId: string | null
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
export function searchPlaces(places: CampusPlace[], query: string, unmapped: Facility[] = []): SearchHit[] {
  const tokens = normalizeText(query).split(' ').filter(Boolean)
  if (tokens.length === 0) return []
  const joined = tokens.join(' ')
  const hits: SearchHit[] = []
  const place = (item: CampusPlace, context: string | null, score: number, floorId: string | null = null, roomId: string | null = null) =>
    hits.push({ kind: 'place', place: item, context, floorId, roomId, score })

  for (const item of places) {
    const name = normalizeText(item.name)
    if (name.startsWith(joined)) place(item, null, 100)
    else if (matches(item.name, tokens)) place(item, null, 85)
    else {
      const alias = item.aliases.find((value) => matches(value, tokens))
      if (alias) place(item, `Juga disebut “${alias}”`, 75)
    }

    for (const facility of item.facilities) {
      if (!matches(facility.name, tokens)) continue
      const floorLabel = facility.floorId ? item.levels.find((level) => level.id === facility.floorId)?.label : null
      const where = floorLabel ?? (facility.note && /lantai/i.test(facility.note) ? 'lantai belum diketahui' : null)
      place(item, where ? `${facility.name} · ${where}` : facility.name, 60, facility.floorId ?? null)
    }

    for (const level of item.levels) {
      for (const room of level.rooms) {
        const byName = matches(room.name, tokens)
        if (!byName && !matches(ROOM_TYPE_LABEL[room.type], tokens)) continue
        place(item, `${room.name} · ${level.label}`, byName ? 50 : 40, level.id, room.id)
      }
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
