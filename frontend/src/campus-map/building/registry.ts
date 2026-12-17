/**
 * Daftar lantai yang sudah direkonstruksi dari denah resmi (Gedung A: Lantai
 * Dasar, 1, 2, 4, 5 — lantai lain tidak punya denah di paket referensi).
 * Modul ini TANPA three.js — dipakai juga oleh panel DOM (penampil denah 2D,
 * inspektur ruang, pencarian).
 *
 * Semua angka di sini yang bukan dari denah berlabel ESTIMATED beserta
 * dasarnya; panel ruang & laporan menampilkannya apa adanya.
 */
import { useEffect, useState } from 'react'
import type { Confidence, LocalPoint } from '../types'
import type { FloorPlanData, PlanPoint } from './types'

export interface Estimated<T> {
  value: T
  confidence: Confidence
  basis: string
}

/** Penempatan bingkai denah di koordinat kampus (x timur, y utara). */
export interface PlanPlacement {
  /** Rotasi CCW bingkai denah terhadap timur (derajat). */
  rotationDeg: number
  /** Posisi as X1/Y1 (titik 0,0 denah) di koordinat lokal kampus. */
  offset: LocalPoint
  confidence: Confidence
  basis: string
}

export interface DetailedFloorSpec {
  placeId: string
  floorId: string
  label: string
  load: () => Promise<FloorPlanData>
  plan: { url: string; width: number; height: number; sha256: string }
  placement: PlanPlacement
  /** Tinggi muka lantai di atas tanah adegan (m). */
  sceneElevation: Estimated<number>
  /** Tinggi lantai ke lantai di atasnya (m) — dasar tinggi plafon & jumlah anak tangga. */
  floorToFloor: Estimated<number>
  /** Asumsi render untuk hal yang tidak tertulis di denah. */
  assumptions: {
    ceilingHeight: Estimated<number>
    doorHeight: Estimated<number>
    windowSill: Estimated<number>
    windowHead: Estimated<number>
    passageHeight: Estimated<number>
    parapetHeight: Estimated<number>
    railingHeight: Estimated<number>
    risers: Estimated<number>
  }
}

const est = <T>(value: T, basis: string): Estimated<T> => ({ value, confidence: 'ESTIMATED', basis })

/** URL aset di `public/` relatif BASE_URL (sama seperti manifest model). */
export function publicAsset(path: string): string {
  return new URL(path, new URL(import.meta.env.BASE_URL, window.location.origin)).href
}

/** Penempatan bersama: semua denah Gedung A memakai grid as yang sama (kalibrasi shared-grid-transfer). */
const BUILDING_A_PLACEMENT: PlanPlacement = {
  rotationDeg: 14.2,
  offset: [-11.67, 180.94],
  confidence: 'ESTIMATED',
  basis:
    'Rotasi 14,2° = arah sisi lurus footprint OSM "Gedung Utama" (way/722992904). Geser dicocokkan otomatis: garis luar pelat Lantai 4 ke poligon OSM (median selisih 1,3 m). Semua denah memakai grid as X1/Y1 yang sama, jadi penempatan ini berlaku untuk setiap lantai. Di sisi tenggara footprint OSM ±5–8 m lebih besar dari denah Lantai 4 — belum diketahui apakah OSM memetakan lantai bawah/atap atau kurang akurat.',
}

/** Lantai Dasar (−3,50, VERIFIED) diletakkan di muka tanah adegan: elevasi adegan = elevasi denah + 3,50 m. */
const GROUND_OFFSET = 3.5
const SLAB = 0.25

interface FloorSource {
  floorId: string
  label: string
  /** Elevasi tertulis di denah (m, Lantai 1 = ±0,00). */
  levelM: number
  file: string
  width: number
  height: number
  sha256: string
  /** Tinggi lantai ke lantai di atasnya. */
  floorToFloor: Estimated<number>
  load: () => Promise<{ default: unknown }>
}

const verified = <T>(value: T, basis: string): Estimated<T> => ({ value, confidence: 'VERIFIED', basis })

function floorSpec(source: FloorSource): DetailedFloorSpec {
  const f2f = source.floorToFloor
  const ceiling = Math.round((f2f.value - SLAB) * 100) / 100
  const risers = Math.round(f2f.value / 0.175)
  const sign = source.levelM < 0 ? '−' : source.levelM > 0 ? '+' : '±'
  const level = `${sign}${Math.abs(source.levelM).toFixed(2).replace('.', ',')}`
  return {
    placeId: 'building-a',
    floorId: source.floorId,
    label: source.label,
    load: () => source.load().then((module) => module.default as FloorPlanData),
    plan: { url: `campus-map/plans/bsd/${source.file}`, width: source.width, height: source.height, sha256: source.sha256 },
    placement: BUILDING_A_PLACEMENT,
    sceneElevation: est(
      source.levelM + GROUND_OFFSET,
      `Elevasi denah ${level} (VERIFIED) diukur dari Lantai 1 = ±0,00; Lantai Dasar −3,50 (VERIFIED) diasumsikan berada di muka tanah adegan, jadi ${source.label} = ${level.replace(',', '.')} + 3,50 m.`,
    ),
    floorToFloor: f2f,
    assumptions: {
      ceilingHeight: { value: ceiling, confidence: 'ESTIMATED', basis: `Tinggi lantai ke lantai ${f2f.value.toLocaleString('id-ID')} m (${f2f.confidence}) dikurangi tebal pelat 0,25 m (ESTIMATED).` },
      doorHeight: est(2.1, 'Tidak tertulis di denah; tinggi pintu umum.'),
      windowSill: est(0.9, 'Tidak tertulis di denah.'),
      windowHead: est(Math.min(2.7, ceiling - 0.3), 'Tidak tertulis di denah.'),
      passageHeight: est(Math.min(2.7, ceiling - 0.3), 'Bukaan tanpa daun pintu; tinggi tidak tertulis.'),
      parapetHeight: est(0.3, 'Tepi teritis: upstand beton putih; tinggi tidak tertulis (tampilan dari foto fasad S11/S12).'),
      railingHeight: est(1.1, 'Railing hitam di tepi teritis (tampilan dari foto fasad); tinggi tidak tertulis.'),
      risers: est(risers, `${f2f.value.toLocaleString('id-ID')} m ÷ ±0,175 m per anak tangga; jumlah anak tangga di denah tidak dihitung.`),
    },
  }
}

export const DETAILED_FLOORS: DetailedFloorSpec[] = [
  floorSpec({
    floorId: 'lantai-dasar',
    label: 'Lantai Dasar',
    levelM: -3.5,
    file: 'Lantai-Dasar-BSD3.jpg',
    width: 3586,
    height: 3389,
    sha256: '32dde22fae3f5f9eb1d2712e57b86df87ebfe08bc805e1fbbd465343187b0ce2',
    floorToFloor: verified(3.5, 'Elevasi tertulis −3,50 (Lantai Dasar) dan ±0,00 (Lantai 1).'),
    load: () => import('../data/bsd/floor-plans/lantai-dasar.json'),
  }),
  floorSpec({
    floorId: 'lantai-1',
    label: 'Lantai 1',
    levelM: 0,
    file: 'Lantai-1-BSD3.jpg',
    width: 3586,
    height: 3390,
    sha256: '8f75a497051f7389bf635266338f545d4e58c583a223898ccc60238d9b01d01b',
    floorToFloor: verified(5, 'Elevasi tertulis ±0,00 (Lantai 1) dan +5,00 (Lantai 2).'),
    load: () => import('../data/bsd/floor-plans/lantai-1.json'),
  }),
  floorSpec({
    floorId: 'lantai-2',
    label: 'Lantai 2',
    levelM: 5,
    file: 'Lantai-2-BSD3.jpg',
    width: 3586,
    height: 3390,
    sha256: '68614226462a92862d787f29d37c3cca51e04a85d13e11e5e3cb6378a309359c',
    floorToFloor: est(3.5, 'Lantai 3 tanpa denah/elevasi tertulis; +5,00 → +12,00 (Lantai 4) dibagi rata dua lantai = 3,5 m (asumsi).'),
    load: () => import('../data/bsd/floor-plans/lantai-2.json'),
  }),
  floorSpec({
    floorId: 'lantai-4',
    label: 'Lantai 4',
    levelM: 12,
    file: 'Lantai-4-BSD3.jpg',
    width: 4767,
    height: 3390,
    sha256: '20f3db0221fd45cce9eb4a415a54f369646ae9f1b78d1264aa29528e75047059',
    floorToFloor: verified(3.5, 'Elevasi tertulis +12,00 (Lantai 4) dan +15,50 (Lantai 5).'),
    load: () => import('../data/bsd/floor-plans/lantai-4.json'),
  }),
  floorSpec({
    floorId: 'lantai-5',
    label: 'Lantai 5',
    levelM: 15.5,
    file: 'Lantai-5-BSD3.jpg',
    width: 4767,
    height: 3389,
    sha256: '0b6c1d0bb255d78d1cd9e35b8a6e78717b166b09270c69af863ad2db0c04e7e2',
    floorToFloor: est(3.5, 'Elevasi Lantai 6 tidak tertulis; disamakan dengan +12,00 → +15,50 (Lantai 4 → 5, VERIFIED).'),
    load: () => import('../data/bsd/floor-plans/lantai-5.json'),
  }),
]

/**
 * Status rekonstruksi per lantai gedung — tiga keadaan yang dibedakan di UI:
 * `geometry` = denah resmi tersedia & direkonstruksi; `no-plan` = lantai
 * tercatat di sumber resmi tetapi denahnya tidak ada (tidak ada geometri ruang
 * yang digambar); `unverified` = keberadaan lantainya sendiri belum terverifikasi.
 * Daftar ruang inventaris (S04) BUKAN geometri ruang.
 */
export type FloorPlanStatus = 'geometry' | 'no-plan' | 'unverified'

export interface FloorStatusEntry {
  floorId: string
  label: string
  status: FloorPlanStatus
  /** Elevasi denah (m, Lantai 1 = ±0,00); null = tidak diketahui. */
  levelM: Estimated<number> | null
  basis: string
}

const S04 = 'Tercatat di daftar lokasi hotspot Wi-Fi resmi (S04, 2020) dan jumlah lantai inventaris (S01).'

export const BUILDING_FLOOR_STATUS: Record<string, FloorStatusEntry[]> = {
  'building-a': [
    { floorId: 'lantai-dasar', label: 'Lantai Dasar', status: 'geometry', levelM: verified(-3.5, 'Tertulis di denah Lantai Dasar.'), basis: 'Denah resmi Lantai-Dasar-BSD3.jpg.' },
    { floorId: 'lantai-1', label: 'Lantai 1', status: 'geometry', levelM: verified(0, 'Tertulis di denah Lantai 1.'), basis: 'Denah resmi Lantai-1-BSD3.jpg.' },
    { floorId: 'lantai-2', label: 'Lantai 2', status: 'geometry', levelM: verified(5, 'Tertulis di denah Lantai 2.'), basis: 'Denah resmi Lantai-2-BSD3.jpg.' },
    { floorId: 'lantai-3', label: 'Lantai 3', status: 'no-plan', levelM: est(8.5, 'Tidak tertulis; +5,00 dan +12,00 dibagi rata (asumsi).'), basis: `${S04} Denah Lantai 3 tidak ada di paket referensi.` },
    { floorId: 'lantai-4', label: 'Lantai 4', status: 'geometry', levelM: verified(12, 'Tertulis di denah Lantai 4.'), basis: 'Denah resmi Lantai-4-BSD3.jpg.' },
    { floorId: 'lantai-5', label: 'Lantai 5', status: 'geometry', levelM: verified(15.5, 'Tertulis di denah Lantai 5.'), basis: 'Denah resmi Lantai-5-BSD3.jpg.' },
    { floorId: 'lantai-6', label: 'Lantai 6', status: 'no-plan', levelM: est(19, 'Tidak tertulis; +15,50 + 3,50 m (asumsi).'), basis: `${S04} Denah Lantai 6 tidak ada di paket referensi.` },
    { floorId: 'lantai-7', label: 'Lantai 7', status: 'no-plan', levelM: est(22.5, 'Tidak tertulis; +3,50 m per lantai (asumsi).'), basis: `${S04} Denah Lantai 7 tidak ada di paket referensi.` },
    { floorId: 'lantai-8', label: 'Lantai 8', status: 'no-plan', levelM: est(26, 'Tidak tertulis; +3,50 m per lantai (asumsi).'), basis: `${S04} Denah Lantai 8 tidak ada di paket referensi.` },
    {
      floorId: 'atap',
      label: 'Atap',
      status: 'unverified',
      levelM: null,
      basis: 'Tidak ada sumber yang menyebut lantai atap yang dapat diakses (dak/rooftop). OSM mencatat 9 level = Lantai Dasar + Lantai 1–8. Keberadaannya belum terverifikasi.',
    },
  ],
}

export function floorStatusOf(placeId: string | null, floorId: string | null): FloorStatusEntry | null {
  if (!placeId || !floorId) return null
  return BUILDING_FLOOR_STATUS[placeId]?.find((entry) => entry.floorId === floorId) ?? null
}

/** Lantai berdenah satu gedung, urut dari bawah. */
export function detailedFloorsOf(placeId: string | null): DetailedFloorSpec[] {
  if (!placeId) return []
  return DETAILED_FLOORS.filter((spec) => spec.placeId === placeId).sort((a, b) => a.sceneElevation.value - b.sceneElevation.value)
}

/** Elevasi adegan lantai tanpa denah (untuk placeholder ESTIMATED), atau null bila tidak diketahui. */
export function sceneElevationOf(entry: FloorStatusEntry): number | null {
  return entry.levelM ? entry.levelM.value + GROUND_OFFSET : null
}

/** ID lantai dari ID ruang denah (`<lantai>-r-<id>`), atau null bila bukan ruang denah. */
export function floorIdOfRoom(roomId: string | null): string | null {
  if (!roomId) return null
  const index = roomId.indexOf('-r-')
  return index > 0 && roomId.startsWith('lantai-') ? roomId.slice(0, index) : null
}

export function findDetailedFloor(placeId: string | null, floorId: string | null): DetailedFloorSpec | null {
  if (!placeId || !floorId) return null
  return DETAILED_FLOORS.find((spec) => spec.placeId === placeId && spec.floorId === floorId) ?? null
}

/** Titik denah (x timur, y selatan) → koordinat lokal kampus (x timur, y utara). */
export function planToLocal(placement: PlanPlacement, [x, y]: PlanPoint): LocalPoint {
  const theta = (placement.rotationDeg * Math.PI) / 180
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  const v = -y
  return [x * cos - v * sin + placement.offset[0], x * sin + v * cos + placement.offset[1]]
}

/** Posisi adegan (x, z) → titik denah (kebalikan `planToScene`, tanpa tinggi). */
export function sceneToPlan(spec: DetailedFloorSpec, x: number, z: number): PlanPoint {
  const theta = (spec.placement.rotationDeg * Math.PI) / 180
  const dx = x - spec.placement.offset[0]
  const dy = -z - spec.placement.offset[1]
  const u = dx * Math.cos(theta) + dy * Math.sin(theta)
  const v = -dx * Math.sin(theta) + dy * Math.cos(theta)
  return [u, -v]
}

/** Titik denah → posisi adegan Three.js [x, tinggi, z] (z = −utara). */
export function planToScene(spec: DetailedFloorSpec, point: PlanPoint, height = 0): [number, number, number] {
  const [x, y] = planToLocal(spec.placement, point)
  return [x, spec.sceneElevation.value + height, -y]
}

/* ------------------------------------------------------------------ */
/* Pemuat data lantai (cache per modul, dipakai adegan & panel DOM)    */
/* ------------------------------------------------------------------ */

type LoadState = { status: 'loading' } | { status: 'ready'; data: FloorPlanData } | { status: 'error'; message: string }

const cache = new Map<string, { promise: Promise<FloorPlanData>; state: LoadState }>()

function keyOf(spec: DetailedFloorSpec) {
  return `${spec.placeId}/${spec.floorId}`
}

function ensure(spec: DetailedFloorSpec) {
  const key = keyOf(spec)
  let entry = cache.get(key)
  if (!entry) {
    const created: { promise: Promise<FloorPlanData>; state: LoadState } = { promise: spec.load(), state: { status: 'loading' } }
    created.promise.then(
      (data) => {
        created.state = { status: 'ready', data }
      },
      (error: unknown) => {
        created.state = { status: 'error', message: error instanceof Error ? error.message : String(error) }
      },
    )
    cache.set(key, created)
    entry = created
  }
  return entry
}

/** Data denah beberapa lantai sekaligus (mode potongan/dollhouse); urutan sama dengan `specs`. */
export function useFloorPlans(specs: readonly DetailedFloorSpec[]): LoadState[] {
  const [, force] = useState(0)
  const entries = specs.map(ensure)
  const pending = entries.filter((entry) => entry.state.status === 'loading')
  const pendingKey = pending.map((entry) => entries.indexOf(entry)).join(',')
  useEffect(() => {
    if (pending.length === 0) return
    let alive = true
    const rerender = () => alive && force((value) => value + 1)
    for (const entry of pending) entry.promise.then(rerender, rerender)
    return () => {
      alive = false
    }
    // `pendingKey` mewakili daftar entri yang masih dimuat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, specs])
  return entries.map((entry) => entry.state)
}

/** Data denah lantai terdetail; `null` spec → selalu idle. */
export function useFloorPlan(spec: DetailedFloorSpec | null): LoadState | null {
  const [, force] = useState(0)
  const entry = spec ? ensure(spec) : null
  useEffect(() => {
    if (!entry || entry.state.status !== 'loading') return
    let alive = true
    const rerender = () => alive && force((value) => value + 1)
    entry.promise.then(rerender, rerender)
    return () => {
      alive = false
    }
  }, [entry])
  return entry ? entry.state : null
}
