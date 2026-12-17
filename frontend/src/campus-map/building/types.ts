/**
 * Skema data lantai berdenah (keluaran scripts/campus-map/floor-plans/extract.py).
 *
 * Bingkai koordinat denah: meter, x = timur dari as X1, y = SELATAN dari as Y1
 * (arah bawah gambar denah). Konversi ke koordinat kampus hanya di
 * building/transform.ts.
 */
import type { Confidence } from '../types'

export type PlanPoint = readonly [x: number, y: number]
/** Kotak [x0, y0, x1, y1] dalam bingkai denah. */
export type PlanBox = readonly [number, number, number, number]

/** partition = partisi tipis/movable (garis abu-abu tipis di denah). */
export type WallKind = 'exterior' | 'interior' | 'ledge-edge' | 'void-edge' | 'glazing' | 'partition'
export type OpeningKind = 'door' | 'double-door' | 'window' | 'passage'

export interface PlanWall {
  id: string
  kind: WallKind
  a: PlanPoint
  b: PlanPoint
  thickness: number
  /** solid = garis pejal; hollow = garis ganda; manual = dilacak tangan. */
  construction: 'solid' | 'hollow' | 'manual'
  confidence: Confidence
  thicknessConfidence: Confidence
  method: string
  note?: string
}

export interface PlanOpening {
  id: string
  kind: OpeningKind
  a: PlanPoint
  b: PlanPoint
  width: number
  wallId: string | null
  wallKind: WallKind
  thickness: number
  /**
   * Sisi ayun daun pintu, MUTLAK di bingkai denah: bukaan mendatar (a→b ke timur)
   * +1 = selatan, −1 = utara; bukaan tegak (a→b ke selatan) +1 = timur, −1 = barat.
   * 0 = tidak ada simbol ayun.
   */
  swingSide: -1 | 0 | 1
  /** Ujung engsel daun pintu: a, b, atau keduanya (pintu dua daun). Hanya untuk pintu bersimbol. */
  hinge?: 'a' | 'b' | 'both'
  /** Bentuk daun dari simbol denah (single/double/…); null bila tidak terbaca. */
  leaf?: string | null
  leafConfidence?: Confidence
  confidence: Confidence
  heightConfidence: Confidence
  method: string
  note?: string
}

export type RoomCategory =
  | 'lab'
  | 'office'
  | 'classroom'
  | 'circulation'
  | 'stair'
  | 'lift'
  | 'toilet'
  | 'storage'
  | 'service'
  | 'worship'
  | 'public-service'
  | 'student-activity'
  | 'open-area'
  | 'unknown'

export interface PlanRoom {
  id: string
  name: string
  labelOnPlan: string | null
  labelStatus: 'clear' | 'partial' | 'obscured' | 'none'
  category: RoomCategory
  polygon: PlanPoint[]
  areaM2: number
  polygonMethod: string
  confidence: Confidence
  nameConfidence: Confidence
  finish: string | null
  note?: string
  s04Code?: string
}

export interface PlanColumn {
  id: string
  center: PlanPoint
  size: PlanPoint
  confidence: Confidence
}

export interface PlanStair {
  id: string
  name: string
  runAxis: 'x' | 'y'
  landingSide: 'min' | 'max'
  confidence: Confidence
  treadConfidence: Confidence
  box: PlanBox
}

export interface PlanArea {
  id: string
  name: string
  confidence: Confidence
  note?: string
  box: PlanBox
}

export interface PlanFixture {
  id: string
  source: string
  roomId: string | null
  center: PlanPoint
  size: PlanPoint
  positionConfidence: Confidence
  illustrative: true
}

export interface FloorPlanData {
  schemaVersion: number
  floorId: string
  generatedBy: string
  source: {
    file: string
    sha256: string
    pixelSize: [number, number]
    pxPerCm: number
    originPx: [number, number]
    calibration: string
    maxResidualCm: number
  }
  frame: { units: string; x: string; y: string; yScale: string }
  levelM: number
  levelConfidence: Confidence
  floorToFloorM: { value: number; confidence: Confidence; basis: string }
  grid: { x: number[]; y: number[]; xConfidence: Confidence; yConfidence: Confidence }
  slab: {
    outline: PlanPoint[]
    thicknessM: number
    confidence: Confidence
    thicknessConfidence: Confidence
    /** Bidang yang sengaja dikeluarkan dari pelat (mis. atap lantai bawah) — sudah tidak termasuk di `outline`. */
    exclusions?: Array<{ id: string; box: PlanBox; note: string }>
  }
  walls: PlanWall[]
  columns: PlanColumn[]
  openings: PlanOpening[]
  rooms: PlanRoom[]
  stairs: PlanStair[]
  lifts: PlanArea[]
  zones: PlanArea[]
  voids: PlanArea[]
  fixtures: PlanFixture[]
  notes: string[]
}
