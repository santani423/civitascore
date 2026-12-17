/**
 * Penghubung kecil antara lantai berdenah (chunk lazy) dan kamera: lantai aktif
 * mendaftarkan penabrak jalan (building/walkCollision.ts) + mesh dinding untuk
 * tabrakan kamera orang ketiga. Tanpa three.js / archGeometry supaya CameraRig
 * tidak menarik pembangun geometri ke chunk adegan utama.
 */
import type { Object3D } from 'three'
import type { DetailedFloorSpec } from './registry'
import type { PlanPoint } from './types'

export interface WalkCollider {
  /** Gerak dari `from` sejauh `delta` (bingkai denah, m) → posisi akhir setelah meluncur di sepanjang dinding. */
  move(from: PlanPoint, delta: PlanPoint): PlanPoint
  /** Jarak bebas dari `from` ke arah satuan `dir` sebelum mengenai dinding (maks `max`). */
  clearance(from: PlanPoint, dir: PlanPoint, max: number): number
  /** true = titik berada di ruang bebas (tidak di dalam dinding/kolom). */
  isFree(point: PlanPoint): boolean
  /** ID ruang denah yang memuat titik, atau null. */
  roomAt(point: PlanPoint): string | null
}

export interface ActiveWalk {
  spec: DetailedFloorSpec
  collider: WalkCollider
  /** Mesh dinding/kolom lantai aktif (tabrakan kamera orang ketiga). */
  meshes: () => Object3D[]
  /** Elevasi adegan muka lantai (termasuk jarak pisah mode potongan; 0 di interior). */
  floorY: number
}

let active: ActiveWalk | null = null

export function setActiveWalk(value: ActiveWalk | null) {
  active = value
}

export function activeWalk(): ActiveWalk | null {
  return active
}
