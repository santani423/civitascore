/**
 * Pembangun geometri arsitektural satu lantai dari data denah — murni, tanpa
 * React, bisa dijalankan di Node (lihat scripts/campus-map/floor-plans/check-geometry.ts).
 *
 * Bingkai keluaran = "bingkai adegan denah": x = timur denah, y = tinggi di atas
 * muka lantai, z = SELATAN denah. Komponen React memutar & menggeser grup
 * sesuai `placement` (building/registry.ts); geometri tidak pernah tahu posisi kampus.
 *
 * Prinsip: posisi dari denah (OBSERVED); tinggi & tampilan dari asumsi
 * berlabel (ESTIMATED). Tidak ada CSG — setiap bukaan memecah dinding menjadi
 * pita vertikal (kiri/kanan, ambang bawah, ambang atas).
 */
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import type { FloorPlanData, PlanOpening, PlanPoint, PlanRoom, PlanWall } from './types'

export type SurfaceKey =
  | 'plaster'
  | 'brick'
  | 'facade'
  | 'wallTop'
  | 'parapet'
  | 'slabTop'
  | 'slabEdge'
  | 'slabBottom'
  | 'column'
  | 'unknownWall'
  | 'floorCream'
  | 'floorNeutral'
  | 'floorStair'
  | 'floorLift'
  | 'stair'
  | 'glass'
  | 'frame'
  | 'door'
  | 'railing'
  | 'furniture'
  | 'chair'
  | 'ceilingExposed'
  | 'ceilingPlain'
  | 'slabSoffit'
  | 'sprinkler'
  | 'lightLinear'
  | 'lightPanel'
  | 'unknownZone'

export interface BuildHeights {
  /** Tinggi plafon/dinding penuh (m di atas muka lantai). */
  ceiling: number
  /** Tinggi potong dinding (mode potongan); ≥ ceiling = tidak dipotong. */
  cut: number
  door: number
  windowSill: number
  windowHead: number
  passage: number
  parapet: number
  railing: number
  slabThickness: number
  risers: number
}

export interface FloorLightPoint {
  position: [number, number, number]
  roomId: string
  kind: 'linear' | 'panel'
  /** true = posisi lampu tidak bersumber (hanya tipe lampu ruang kuliah yang dari foto). */
  illustrative: boolean
}

export interface FloorBuild {
  surfaces: Partial<Record<SurfaceKey, BufferGeometry>>
  /** Per permukaan lantai ruang: indeks ruang per segitiga (untuk raycast → ruang). */
  pick: Partial<Record<SurfaceKey, Int32Array>>
  rooms: PlanRoom[]
  lights: FloorLightPoint[]
  stats: BuildStats
}

export interface BuildStats {
  walls: { full: number; parapet: number; glazing: number; voidEdge: number; envelope: number }
  openings: { rendered: number; ignoredNoRoom: number; door: number; leafOpen: number; wideDoor: number; window: number; passage: number }
  rooms: number
  columns: number
  stairs: number
  furniture: number
  chairs: number
  lights: { classroomLinear: number; illustrative: number }
  triangles: number
}

/* ------------------------------------------------------------------ */
/* Penampung mesh                                                      */
/* ------------------------------------------------------------------ */

type V3 = [number, number, number]

class MeshBuilder {
  positions: number[] = []
  normals: number[] = []
  uvs: number[] = []
  colors: number[] | null = null
  tri = 0

  /** Segi empat a→b→c→d; urutan dibalik otomatis bila normalnya berlawanan `normal`. */
  quad(a: V3, b: V3, c: V3, d: V3, normal: V3, uv: (p: V3) => [number, number], color?: V3) {
    const ab = sub(b, a)
    const ac = sub(c, a)
    const n = cross(ab, ac)
    const flip = dot(n, normal) < 0
    const verts = flip ? [a, d, c, b] : [a, b, c, d]
    for (const index of [0, 1, 2, 0, 2, 3]) this.vertex(verts[index], normal, uv(verts[index]), color)
    this.tri += 2
  }

  triangle(a: V3, b: V3, c: V3, normal: V3, uv: (p: V3) => [number, number]) {
    const n = cross(sub(b, a), sub(c, a))
    const verts = dot(n, normal) < 0 ? [a, c, b] : [a, b, c]
    for (const vertex of verts) this.vertex(vertex, normal, uv(vertex))
    this.tri += 1
  }

  vertex(p: V3, n: V3, uv: [number, number], color?: V3) {
    this.positions.push(p[0], p[1], p[2])
    this.normals.push(n[0], n[1], n[2])
    this.uvs.push(uv[0], uv[1])
    if (color) {
      this.colors ??= []
      this.colors.push(color[0], color[1], color[2])
    }
  }

  /** Kotak sejajar sumbu lokal (dir horizontal `d`, normal kiri `n`). Semua sisi ikut. */
  box(center: readonly [number, number], d: readonly [number, number], length: number, depth: number, y0: number, y1: number, color?: V3, skipBottom = false) {
    if (y1 - y0 < 1e-4 || length < 1e-4 || depth < 1e-4) return
    const n: [number, number] = [-d[1], d[0]]
    const hl = length / 2
    const hd = depth / 2
    const corner = (sl: number, sd: number, y: number): V3 => [center[0] + d[0] * sl + n[0] * sd, y, center[1] + d[1] * sl + n[1] * sd]
    const alongUv = (p: V3): [number, number] => [p[0] * d[0] + p[2] * d[1], p[1]]
    const acrossUv = (p: V3): [number, number] => [p[0] * n[0] + p[2] * n[1], p[1]]
    const flatUv = (p: V3): [number, number] => [p[0], p[2]]
    // sisi kiri (+n) & kanan (−n)
    this.quad(corner(-hl, hd, y0), corner(hl, hd, y0), corner(hl, hd, y1), corner(-hl, hd, y1), [n[0], 0, n[1]], alongUv, color)
    this.quad(corner(-hl, -hd, y0), corner(hl, -hd, y0), corner(hl, -hd, y1), corner(-hl, -hd, y1), [-n[0], 0, -n[1]], alongUv, color)
    // ujung
    this.quad(corner(hl, -hd, y0), corner(hl, hd, y0), corner(hl, hd, y1), corner(hl, -hd, y1), [d[0], 0, d[1]], acrossUv, color)
    this.quad(corner(-hl, -hd, y0), corner(-hl, hd, y0), corner(-hl, hd, y1), corner(-hl, -hd, y1), [-d[0], 0, -d[1]], acrossUv, color)
    // atas & bawah
    this.quad(corner(-hl, -hd, y1), corner(hl, -hd, y1), corner(hl, hd, y1), corner(-hl, hd, y1), [0, 1, 0], flatUv, color)
    if (!skipBottom) this.quad(corner(-hl, -hd, y0), corner(hl, -hd, y0), corner(hl, hd, y0), corner(-hl, hd, y0), [0, -1, 0], flatUv, color)
  }

  /** Poligon datar pada tinggi y, menghadap `up` (true = ke atas). */
  polygon(points: readonly PlanPoint[], y: number, up: boolean, holes: readonly (readonly PlanPoint[])[] = []): number {
    const contour = points.map(([x, z]) => new Vector2(x, z))
    const holeVecs = holes.map((hole) => hole.map(([x, z]) => new Vector2(x, z)))
    const faces = ShapeUtils.triangulateShape(contour, holeVecs)
    const all = [...contour, ...holeVecs.flat()]
    const normal: V3 = [0, up ? 1 : -1, 0]
    for (const [i, j, k] of faces) {
      this.triangle([all[i].x, y, all[i].y], [all[j].x, y, all[j].y], [all[k].x, y, all[k].y], normal, (p) => [p[0], p[2]])
    }
    return faces.length
  }

  isEmpty() {
    return this.positions.length === 0
  }

  toGeometry(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2))
    if (this.colors) geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/* ------------------------------------------------------------------ */
/* Geometri 2D                                                         */
/* ------------------------------------------------------------------ */

export function signedArea(points: readonly PlanPoint[]): number {
  let total = 0
  for (let i = 0; i < points.length; i += 1) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[(i + 1) % points.length]
    total += x0 * y1 - x1 * y0
  }
  return total / 2
}

export function pointInPolygon([x, y]: PlanPoint, polygon: readonly PlanPoint[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Geser poligon keluar sejauh `distance` (miter, dibatasi 2,5×). */
export function offsetPolygon(points: readonly PlanPoint[], distance: number): PlanPoint[] {
  const ccw = signedArea(points) > 0
  const count = points.length
  const outward = (a: PlanPoint, b: PlanPoint): [number, number] => {
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const length = Math.hypot(dx, dy) || 1
    return ccw ? [dy / length, -dx / length] : [-dy / length, dx / length]
  }
  return points.map((point, index) => {
    const prev = points[(index - 1 + count) % count]
    const next = points[(index + 1) % count]
    const n1 = outward(prev, point)
    const n2 = outward(point, next)
    let mx = n1[0] + n2[0]
    let my = n1[1] + n2[1]
    const ml = Math.hypot(mx, my)
    if (ml < 1e-6) return [point[0] + n1[0] * distance, point[1] + n1[1] * distance] as const
    mx /= ml
    my /= ml
    const scale = Math.min(distance / Math.max(mx * n1[0] + my * n1[1], 1e-3), distance * 2.5)
    return [point[0] + mx * scale, point[1] + my * scale] as const
  })
}

function polygonBox(points: readonly PlanPoint[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

class RoomIndex {
  private entries: Array<{ room: PlanRoom; index: number; box: ReturnType<typeof polygonBox> }>
  constructor(rooms: PlanRoom[]) {
    this.entries = rooms.filter((room) => room.polygon.length >= 3).map((room, index) => ({ room, index, box: polygonBox(room.polygon) }))
  }
  at(point: PlanPoint): PlanRoom | null {
    for (const entry of this.entries) {
      const { box } = entry
      if (point[0] < box.minX || point[0] > box.maxX || point[1] < box.minY || point[1] > box.maxY) continue
      if (pointInPolygon(point, entry.room.polygon)) return entry.room
    }
    return null
  }
}

/** Ruang yang koridornya berdinding aksen terakota (S15, tampilan ESTIMATED). */
export function isCorridor(room: PlanRoom | null): boolean {
  return Boolean(room && room.category === 'circulation' && /koridor/i.test(room.id))
}

/** Ruang yang interiornya mengikuti tipe foto ruang kuliah S13. */
export function isClassroom(room: PlanRoom | null): boolean {
  return room?.category === 'classroom'
}

function floorSurface(room: PlanRoom): SurfaceKey {
  if (isClassroom(room)) return 'floorCream'
  if (room.category === 'stair') return 'floorStair'
  if (room.category === 'lift') return 'floorLift'
  return 'floorNeutral'
}

/* ------------------------------------------------------------------ */
/* Pembangun utama                                                     */
/* ------------------------------------------------------------------ */

export interface BuildOptions {
  heights: BuildHeights
  /** Plafon, pipa sprinkler & armatur (mode interior). */
  ceiling: boolean
  /** 'shell' = tanpa perabot, kursi, lampu & plafon (lantai lain di mode potongan / LOD). */
  detail?: 'full' | 'shell'
  /** Isolasi: hanya dinding pembatas, bukaan, lantai, kolom & perabot ruang ini yang dibangun. */
  isolateRoomId?: string | null
}

export function buildFloor(data: FloorPlanData, { heights, ceiling, detail = 'full', isolateRoomId = null }: BuildOptions): FloorBuild {
  const builders = new Map<SurfaceKey, MeshBuilder>()
  const get = (key: SurfaceKey) => {
    let builder = builders.get(key)
    if (!builder) {
      builder = new MeshBuilder()
      builders.set(key, builder)
    }
    return builder
  }
  const allRooms = data.rooms.filter((room) => room.polygon.length >= 3)
  const roomIndex = new RoomIndex(allRooms)
  const isolated = isolateRoomId ? (allRooms.find((room) => room.id === isolateRoomId) ?? null) : null
  // Zona isolasi: poligon ruang diperluas melewati tebal dinding pembatasnya.
  const zone = isolated ? offsetPolygon(isolated.polygon, 0.45) : null
  const inZone = (point: PlanPoint) => !zone || pointInPolygon(point, zone)
  const rooms = isolated ? [isolated] : allRooms
  const shell = detail === 'shell'
  const top = Math.min(heights.cut, heights.ceiling)
  const stats: BuildStats = {
    walls: { full: 0, parapet: 0, glazing: 0, voidEdge: 0, envelope: 0 },
    openings: { rendered: 0, ignoredNoRoom: 0, door: 0, leafOpen: 0, wideDoor: 0, window: 0, passage: 0 },
    rooms: rooms.length,
    columns: 0,
    stairs: 0,
    furniture: 0,
    chairs: 0,
    lights: { classroomLinear: 0, illustrative: 0 },
    triangles: 0,
  }

  const { hosts } = resolveOpenings(data.walls, data.openings)
  const { ignoredOpenings } = edgeElements(data, hosts)
  const drawn = data.openings.filter((opening) => !ignoredOpenings.has(opening.id))
  const { cuts } = resolveOpenings(data.walls, drawn)
  for (const wall of data.walls) {
    const clipped = zone ? clipWallToZone(wall, cuts.get(wall.id) ?? [], inZone) : { wall, cuts: cuts.get(wall.id) ?? [] }
    if (!clipped) continue
    buildWall(clipped.wall, clipped.cuts, { get, roomIndex, heights, top, stats })
  }
  for (const opening of data.openings) {
    if (zone && !inZone([(opening.a[0] + opening.b[0]) / 2, (opening.a[1] + opening.b[1]) / 2])) continue
    buildOpening(opening, hosts.get(opening.id) ?? null, { get, roomIndex, heights, top, stats })
  }

  // Kolom
  for (const column of data.columns) {
    if (!inZone(column.center)) continue
    get('column').box([column.center[0], column.center[1]], [1, 0], column.size[0], column.size[1], 0, top, undefined, true)
    stats.columns += 1
  }

  if (zone) buildSlabOutline(zone, [], get, heights)
  else buildSlabOutline(data.slab.outline, voidHoles(data), get, heights)
  const pick = buildRoomFloors(rooms, get)
  if (!zone) buildUnknownZones(data, get)
  for (const stair of data.stairs) {
    if (isolated && !isolated.id.endsWith(`-r-${stair.id}`)) continue
    buildStair(stair.box, stair.runAxis, stair.landingSide, heights, top, get('stair'))
    stats.stairs += 1
  }
  const lights: FloorLightPoint[] = []
  if (!shell) {
    const seatRooms = new Set(rooms.filter(isClassroom).map((room) => room.id))
    stats.furniture = buildFurniture(data, rooms, seatRooms, get('furniture'), top, isolated !== null)
    stats.chairs = buildClassroomChairs(data, rooms, get('chair'), top)
    buildLights(rooms, heights, lights, stats, ceiling ? get : null)
    if (ceiling) buildCeiling(data, rooms, heights, get, isolated === null)
  }

  const surfaces: FloorBuild['surfaces'] = {}
  for (const [key, builder] of builders) {
    if (builder.isEmpty()) continue
    surfaces[key] = builder.toGeometry()
    stats.triangles += builder.tri
  }
  return { surfaces, pick, rooms, lights, stats }
}

/** Bukaan bersimbol pintu yang lebih lebar dari ini digambar tanpa daun pintu. */
const MAX_LEAF_SPAN = 2.4

interface WallContext {
  get: (key: SurfaceKey) => MeshBuilder
  roomIndex: RoomIndex
  heights: BuildHeights
  top: number
  stats: BuildStats
}

interface Frame {
  d: [number, number]
  n: [number, number]
  length: number
  along: (s: number, side: number) => PlanPoint
  sideRoom: (s: number, sign: 1 | -1) => PlanRoom | null
  leftAny: boolean
  rightAny: boolean
}

function frameOf(a: PlanPoint, b: PlanPoint, thickness: number, roomIndex: RoomIndex): Frame | null {
  const [ax, ay] = a
  const length = Math.hypot(b[0] - ax, b[1] - ay)
  if (length < 0.03) return null
  const d: [number, number] = [(b[0] - ax) / length, (b[1] - ay) / length]
  const n: [number, number] = [-d[1], d[0]]
  const probe = Math.max(thickness, 0.08) / 2 + 0.35
  const along = (s: number, side: number): PlanPoint => [ax + d[0] * s + n[0] * side, ay + d[1] * s + n[1] * side]
  const sideRoom = (s: number, sign: 1 | -1) => roomIndex.at(along(s, sign * probe))
  const samples = length > 1 ? [0.2, 0.5, 0.8] : [0.5]
  return {
    d,
    n,
    length,
    along,
    sideRoom,
    leftAny: samples.some((f) => sideRoom(f * length, 1)),
    rightAny: samples.some((f) => sideRoom(f * length, -1)),
  }
}

/**
 * Elemen tanpa ruang — aturan yang sama dengan `buildWall`/`buildOpening` (lantai utuh, tanpa isolasi):
 *  - dinding tepi/luar tanpa ruang di kedua sisinya digambar sebagai parapet UTUH (tanpa potongan bukaan);
 *  - bukaan tanpa ruang di kedua sisinya (celah pot/pohon taman, tepian tanaman, shaft) maknanya belum pasti →
 *    tidak digambar dan TIDAK memotong dinding.
 * Dipakai juga tabrakan jalan supaya yang tampak = yang menghalangi.
 */
export function edgeElements(data: FloorPlanData, hosts = resolveOpenings(data.walls, data.openings).hosts) {
  const roomIndex = new RoomIndex(data.rooms.filter((room) => room.polygon.length >= 3))
  const parapets = new Set<string>()
  for (const wall of data.walls) {
    if (wall.kind !== 'ledge-edge' && wall.kind !== 'exterior') continue
    const frame = frameOf(wall.a, wall.b, Math.max(wall.thickness, 0.08), roomIndex)
    if (frame && !frame.leftAny && !frame.rightAny) parapets.add(wall.id)
  }
  const ignoredOpenings = new Set<string>()
  for (const opening of data.openings) {
    const host = hosts.get(opening.id) ?? null
    const frame = frameOf(opening.a, opening.b, Math.max(opening.thickness || host?.thickness || 0.15, 0.08), roomIndex)
    if (frame && !frame.leftAny && !frame.rightAny) ignoredOpenings.add(opening.id)
  }
  return { parapets, ignoredOpenings }
}

/**
 * Dinding inang tiap bukaan ditentukan dari geometri (bukan `wallId`, yang pada
 * beberapa bukaan hasil sinar menunjuk dinding lain): dinding segaris yang
 * menutupi bukaan (→ dipotong) atau yang ujungnya menempel ≤ 20 cm (celah).
 * Pintu & bukaan tanpa daun juga memotong garis dinding interior/partisi
 * SEJAJAR di dekatnya (≤ setengah tebal + 32 cm, menutupi ≥ 50 % lebar
 * bukaan): muka kedua dinding bergaris ganda — jika tidak, ambang pintu
 * tertutup garis kedua (tampak di 3D dan menghalangi jalan interior).
 */
export function resolveOpenings(walls: PlanWall[], openings: PlanOpening[]) {
  const hosts = new Map<string, PlanWall | null>()
  const cuts = new Map<string, Array<[number, number]>>()
  const addCut = (wall: PlanWall, s0: number, s1: number, length: number) => {
    const list = cuts.get(wall.id) ?? []
    list.push([Math.max(0, s0), Math.min(length, s1)])
    cuts.set(wall.id, list)
  }
  for (const opening of openings) {
    const ox = opening.b[0] - opening.a[0]
    const oy = opening.b[1] - opening.a[1]
    const olength = Math.hypot(ox, oy) || 1
    const passable = opening.kind !== 'window'
    let best: { wall: PlanWall; overlap: boolean; gap: number; s0: number; s1: number } | null = null
    for (const wall of walls) {
      const [ax, ay] = wall.a
      const dx = wall.b[0] - ax
      const dy = wall.b[1] - ay
      const length = Math.hypot(dx, dy)
      if (length < 0.03) continue
      if (Math.abs((ox * dy - oy * dx) / (olength * length)) > 0.05) continue // tidak sejajar
      const offset = (p: PlanPoint) => Math.abs(((p[0] - ax) * dy - (p[1] - ay) * dx) / length)
      const offA = offset(opening.a)
      const offB = offset(opening.b)
      const tolerance = Math.max(wall.thickness / 2, 0.06) + 0.06
      const near = offA <= tolerance && offB <= tolerance
      const band = wall.thickness / 2 + 0.32
      const twin = !near && passable && (wall.kind === 'interior' || wall.kind === 'partition') && offA <= band && offB <= band
      if (!near && !twin) continue
      const along = (p: PlanPoint) => ((p[0] - ax) * dx + (p[1] - ay) * dy) / length
      const s0 = Math.min(along(opening.a), along(opening.b))
      const s1 = Math.max(along(opening.a), along(opening.b))
      const shared = Math.min(length, s1) - Math.max(0, s0)
      const overlap = shared > 0.05
      if (twin) {
        if (shared >= 0.5 * (s1 - s0)) addCut(wall, s0, s1, length)
        continue
      }
      const gap = overlap ? 0 : Math.min(Math.abs(s0 - length), Math.abs(s1), Math.abs(s0), Math.abs(s1 - length))
      if (!overlap && gap > 0.2) continue
      const better = !best || (overlap && !best.overlap) || (overlap === best.overlap && gap < best.gap)
      if (better) best = { wall, overlap, gap, s0, s1 }
      if (overlap) addCut(wall, s0, s1, length)
    }
    hosts.set(opening.id, best?.wall ?? null)
  }
  return { hosts, cuts }
}

/**
 * Isolasi ruang: potong dinding ke bagian yang berada di zona ruang (sampel tiap
 * 0,25 m) supaya dinding koridor panjang tidak ikut tergambar utuh.
 */
function clipWallToZone(wall: PlanWall, cuts: Array<[number, number]>, inZone: (point: PlanPoint) => boolean) {
  const dx = wall.b[0] - wall.a[0]
  const dy = wall.b[1] - wall.a[1]
  const length = Math.hypot(dx, dy)
  if (length < 0.03) return null
  const ux = dx / length
  const uy = dy / length
  let from = Infinity
  let to = -Infinity
  const samples = Math.max(2, Math.ceil(length / 0.25))
  for (let index = 0; index <= samples; index += 1) {
    const s = (length * index) / samples
    if (inZone([wall.a[0] + ux * s, wall.a[1] + uy * s])) {
      from = Math.min(from, s)
      to = Math.max(to, s)
    }
  }
  if (!(to > from)) return null
  const step = length / samples
  from = Math.max(0, from - step / 2)
  to = Math.min(length, to + step / 2)
  const clipped: PlanWall = {
    ...wall,
    a: [wall.a[0] + ux * from, wall.a[1] + uy * from],
    b: [wall.a[0] + ux * to, wall.a[1] + uy * to],
  }
  const span = to - from
  const shifted = cuts
    .map(([c0, c1]) => [Math.max(0, c0 - from), Math.min(span, c1 - from)] as [number, number])
    .filter(([c0, c1]) => c1 - c0 > 0.01)
  return { wall: clipped, cuts: shifted }
}

/** [0, length] dikurangi interval potongan. */
function solidIntervals(length: number, cuts: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...cuts].sort((p, q) => p[0] - q[0])
  const out: Array<[number, number]> = []
  let cursor = 0
  for (const [c0, c1] of sorted) {
    if (c0 > cursor + 0.01) out.push([cursor, c0])
    cursor = Math.max(cursor, c1)
  }
  if (length > cursor + 0.01) out.push([cursor, length])
  return out
}

function buildWall(wall: PlanWall, cuts: Array<[number, number]>, context: WallContext): 'parapet' | 'wall' | null {
  const { get, roomIndex, heights, top, stats } = context
  const thickness = Math.max(wall.thickness, 0.08)
  const frame = frameOf(wall.a, wall.b, thickness, roomIndex)
  if (!frame) return null
  const { d, length, along, sideRoom, leftAny, rightAny } = frame

  if (wall.kind === 'void-edge') {
    // Garis ganda di tepi jalur bersilang: sifatnya UNKNOWN → dinding rendah netral.
    get('unknownWall').box(along(length / 2, 0), d, length, thickness, 0, Math.min(1, top))
    stats.walls.voidEdge += 1
    return 'wall'
  }

  if (!leftAny && !rightAny && (wall.kind === 'ledge-edge' || wall.kind === 'exterior')) {
    // Tepi teritis (H2): upstand putih + railing hitam (tampilan dari foto fasad).
    get('parapet').box(along(length / 2, 0), d, length, Math.max(thickness, 0.15), 0, Math.min(heights.parapet, top))
    if (top > heights.parapet) buildRailing(get('railing'), wall.a, d, length, heights.parapet, Math.min(heights.railing, top))
    stats.walls.parapet += 1
    return 'parapet'
  }

  if (leftAny !== rightAny) stats.walls.envelope += 1
  const solid = solidIntervals(length, cuts)
  if (wall.kind === 'glazing') {
    stats.walls.glazing += 1
    for (const [s0, s1] of solid) buildCurtain(get, along((s0 + s1) / 2, 0), d, s1 - s0, top)
    return 'wall'
  }
  stats.walls.full += 1
  for (const [from, to] of solid) {
    // Dinding panjang bisa berbatasan dengan beberapa ruang: material sisi per potongan ±4 m.
    const span = to - from
    const pieces = Math.max(1, Math.round(span / 4))
    for (let index = 0; index < pieces; index += 1) {
      const s0 = from + (span * index) / pieces
      const s1 = from + (span * (index + 1)) / pieces
      const mid = (s0 + s1) / 2
      const left = sideRoom(mid, 1)
      const right = sideRoom(mid, -1)
      wallBox(get, along(mid, 0), d, s1 - s0, thickness, 0, top, faceSurface(left, right, leftAny, rightAny), faceSurface(right, left, rightAny, leftAny), true)
    }
  }
  return 'wall'
}

function buildOpening(opening: PlanOpening, host: PlanWall | null, context: WallContext) {
  const { get, roomIndex, heights, top, stats } = context
  const thickness = Math.max(opening.thickness || host?.thickness || 0.15, 0.08)
  const frame = frameOf(opening.a, opening.b, thickness, roomIndex)
  if (!frame) return
  const { d, length, along, sideRoom, leftAny, rightAny } = frame
  if (!leftAny && !rightAny) {
    // Bukaan tanpa ruang di kedua sisinya (tepi teritis, pot/pohon taman, shaft): maknanya belum pasti → tidak digambar
    // (dinding inangnya juga tidak dipotong — lihat edgeElements).
    stats.openings.ignoredNoRoom += 1
    return
  }
  const mid = length / 2
  const center = along(mid, 0)
  const left = sideRoom(mid, 1)
  const right = sideRoom(mid, -1)
  const leftSurface = faceSurface(left, right, leftAny, rightAny)
  const rightSurface = faceSurface(right, left, rightAny, leftAny)
  stats.openings.rendered += 1

  if (host?.kind === 'glazing') {
    // Pintu/bukaan di dinding kaca: panel kaca setinggi pintu + ambang atas kaca.
    pane(get('glass'), center, d, length, 0, Math.min(heights.door, top))
    if (top > heights.door) buildCurtain(get, center, d, length, top, heights.door)
    stats.openings.door += 1
    return
  }

  for (const [y0, y1] of openingRanges(opening, heights, top)) {
    if (y1 - y0 < 0.01) continue
    wallBox(get, center, d, length, thickness, y0, y1, leftSurface, rightSurface, y1 >= top - 1e-3)
  }

  if (opening.kind === 'window') {
    stats.openings.window += 1
    const y0 = Math.min(heights.windowSill, top)
    const y1 = Math.min(heights.windowHead, top)
    if (y1 > y0 + 0.02) {
      pane(get('glass'), center, d, length, y0, y1)
      frameAround(get('frame'), center, d, length, y0, y1, thickness)
    }
  } else if ((opening.kind === 'door' || opening.kind === 'double-door') && length > MAX_LEAF_SPAN) {
    // Bukaan > 2,4 m bersimbol pintu: daun tidak digambar (lebar tak lazim, perlu dicek di denah).
    stats.openings.wideDoor += 1
  } else if (opening.kind === 'door' || opening.kind === 'double-door') {
    stats.openings.door += 1
    const y1 = Math.min(heights.door - 0.01, top)
    const swing = swingDirection(opening, d)
    if (opening.hinge && swing) {
      // Engsel & sisi ayun terbaca dari busur pintu di denah → daun digambar TERBUKA 90° seperti simbolnya.
      const leaves: Array<['a' | 'b', number]> = opening.hinge === 'both' ? [['a', length / 2], ['b', length / 2]] : [[opening.hinge, length]]
      for (const [end, span] of leaves) {
        const leaf = Math.max(span - 0.03, 0.2)
        const s = end === 'a' ? 0.03 : length - 0.03
        const hinge = along(s, 0)
        const offset = thickness / 2 + leaf / 2
        get('door').box([hinge[0] + swing[0] * offset, hinge[1] + swing[1] * offset], swing, leaf, 0.045, 0, y1)
      }
      stats.openings.leafOpen += 1
      return
    }
    // Engsel/sisi ayun tidak terbaca: daun digambar TERTUTUP (tidak ditebak).
    if (opening.kind === 'double-door') {
      const leaf = length / 2 - 0.01
      get('door').box(along(leaf / 2 + 0.005, 0), d, leaf, 0.045, 0, y1)
      get('door').box(along(length - leaf / 2 - 0.005, 0), d, leaf, 0.045, 0, y1)
    } else {
      get('door').box(center, d, length - 0.02, 0.045, 0, y1)
    }
  } else {
    stats.openings.passage += 1
  }
}

/**
 * Arah ayun daun pintu di bingkai denah. `swingSide` bersifat mutlak: bukaan
 * mendatar (a→b ke timur) +1 = selatan; bukaan tegak (a→b ke selatan) +1 = timur.
 */
function swingDirection(opening: PlanOpening, d: [number, number]): [number, number] | null {
  if (!opening.swingSide) return null
  return [Math.abs(d[1]) * opening.swingSide, Math.abs(d[0]) * opening.swingSide]
}

function openingRanges(opening: PlanOpening, heights: BuildHeights, top: number): Array<[number, number]> {
  const clip = (y0: number, y1: number): [number, number] => [Math.min(y0, top), Math.min(y1, top)]
  switch (opening.kind) {
    case 'window':
      return [clip(0, heights.windowSill), clip(heights.windowHead, heights.ceiling)]
    case 'door':
    case 'double-door':
      return [clip(heights.door, heights.ceiling)]
    case 'passage':
      return [clip(heights.passage, heights.ceiling)]
  }
}

/** Material sisi dinding menurut ruang di sisi itu. */
function faceSurface(room: PlanRoom | null, other: PlanRoom | null, sideAny: boolean, otherAny: boolean): SurfaceKey {
  if (room) return isCorridor(room) ? 'brick' : 'plaster'
  // Sisi tanpa ruang yang berseberangan dengan ruang = muka luar selubung (fasad).
  if (!sideAny && (other || otherAny)) return 'facade'
  return 'plaster'
}

function wallBox(
  get: (key: SurfaceKey) => MeshBuilder,
  center: PlanPoint,
  d: [number, number],
  length: number,
  thickness: number,
  y0: number,
  y1: number,
  leftSurface: SurfaceKey,
  rightSurface: SurfaceKey,
  isTop: boolean,
) {
  const n: [number, number] = [-d[1], d[0]]
  const hl = length / 2
  const hd = thickness / 2
  const corner = (sl: number, sd: number, y: number): V3 => [center[0] + d[0] * sl + n[0] * sd, y, center[1] + d[1] * sl + n[1] * sd]
  const alongUv = (p: V3): [number, number] => [p[0] * d[0] + p[2] * d[1], p[1]]
  const acrossUv = (p: V3): [number, number] => [p[0] * n[0] + p[2] * n[1], p[1]]
  get(leftSurface).quad(corner(-hl, hd, y0), corner(hl, hd, y0), corner(hl, hd, y1), corner(-hl, hd, y1), [n[0], 0, n[1]], alongUv)
  get(rightSurface).quad(corner(-hl, -hd, y0), corner(hl, -hd, y0), corner(hl, -hd, y1), corner(-hl, -hd, y1), [-n[0], 0, -n[1]], alongUv)
  const jamb = get('plaster')
  jamb.quad(corner(hl, -hd, y0), corner(hl, hd, y0), corner(hl, hd, y1), corner(hl, -hd, y1), [d[0], 0, d[1]], acrossUv)
  jamb.quad(corner(-hl, -hd, y0), corner(-hl, hd, y0), corner(-hl, hd, y1), corner(-hl, -hd, y1), [-d[0], 0, -d[1]], acrossUv)
  // Muka atas: gelap (poché) bila dinding terpotong/terlihat dari atas; ambang jendela = plester.
  get(isTop ? 'wallTop' : 'plaster').quad(
    corner(-hl, -hd, y1),
    corner(hl, -hd, y1),
    corner(hl, hd, y1),
    corner(-hl, hd, y1),
    [0, 1, 0],
    (p) => [p[0], p[2]],
  )
  if (y0 > 0.001) {
    jamb.quad(corner(-hl, -hd, y0), corner(hl, -hd, y0), corner(hl, hd, y0), corner(-hl, hd, y0), [0, -1, 0], (p) => [p[0], p[2]])
  }
}

function pane(builder: MeshBuilder, center: PlanPoint, d: readonly [number, number], length: number, y0: number, y1: number) {
  const corner = (sl: number, y: number): V3 => [center[0] + d[0] * sl, y, center[1] + d[1] * sl]
  const hl = length / 2
  const n: V3 = [-d[1], 0, d[0]]
  // Satu muka; material kaca DoubleSide.
  builder.quad(corner(-hl, y0), corner(hl, y0), corner(hl, y1), corner(-hl, y1), n, (p) => [p[0] * d[0] + p[2] * d[1], p[1]])
}

function frameAround(builder: MeshBuilder, center: PlanPoint, d: [number, number], length: number, y0: number, y1: number, thickness: number) {
  const bar = 0.05
  const depth = Math.min(thickness, 0.12)
  builder.box(center, d, length, depth, y0 - bar, y0)
  builder.box(center, d, length, depth, y1, y1 + bar)
  builder.box([center[0] - d[0] * (length / 2 - bar / 2), center[1] - d[1] * (length / 2 - bar / 2)], d, bar, depth, y0, y1)
  builder.box([center[0] + d[0] * (length / 2 - bar / 2), center[1] + d[1] * (length / 2 - bar / 2)], d, bar, depth, y0, y1)
  // Mulion tengah untuk bukaan lebar
  const panels = Math.max(1, Math.round(length / 1.2))
  for (let index = 1; index < panels; index += 1) {
    const s = -length / 2 + (length * index) / panels
    builder.box([center[0] + d[0] * s, center[1] + d[1] * s], d, 0.04, depth, y0, y1)
  }
}

/** Dinding kaca (glazing): panel kaca setinggi plafon + mulion hitam tiap ±1,5 m (ritme ESTIMATED). */
function buildCurtain(get: (key: SurfaceKey) => MeshBuilder, center: PlanPoint, d: [number, number], length: number, top: number, base = 0) {
  pane(get('glass'), center, d, length, base + 0.05, top)
  const frame = get('frame')
  frame.box(center, d, length, 0.12, base, base + 0.05)
  if (top >= 3) frame.box(center, d, length, 0.12, top - 0.06, top)
  const panels = Math.max(1, Math.round(length / 1.5))
  for (let index = 0; index <= panels; index += 1) {
    const s = -length / 2 + (length * index) / panels
    frame.box([center[0] + d[0] * s, center[1] + d[1] * s], d, 0.06, 0.12, base, top)
  }
  if (base === 0 && top > 1.1) frame.box(center, d, length, 0.1, 1.05, 1.1)
}

function buildRailing(builder: MeshBuilder, start: PlanPoint, d: [number, number], length: number, y0: number, y1: number) {
  const at = (s: number): [number, number] => [start[0] + d[0] * s, start[1] + d[1] * s]
  builder.box(at(length / 2), d, length, 0.05, y1 - 0.05, y1)
  builder.box(at(length / 2), d, length, 0.04, y0, y0 + 0.04)
  const spacing = 0.14
  const count = Math.max(1, Math.floor(length / spacing))
  for (let index = 0; index <= count; index += 1) {
    builder.box(at(Math.min(index * spacing, length)), d, 0.018, 0.018, y0, y1 - 0.05, undefined, true)
  }
}

function voidHoles(data: FloorPlanData): PlanPoint[][] {
  return data.voids.map(({ box: [x0, y0, x1, y1] }) => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ] as PlanPoint[])
}

function buildSlabOutline(outline: readonly PlanPoint[], holes: PlanPoint[][], get: (key: SurfaceKey) => MeshBuilder, heights: BuildHeights) {
  const thickness = heights.slabThickness
  get('slabTop').polygon(outline, 0, true, holes)
  get('slabBottom').polygon(outline, -thickness, false, holes)
  const ring = (points: readonly PlanPoint[], outward: boolean) => {
    const ccw = signedArea(points) > 0
    for (let index = 0; index < points.length; index += 1) {
      const a = points[index]
      const b = points[(index + 1) % points.length]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const length = Math.hypot(dx, dy)
      if (length < 1e-4) continue
      let nx = ccw ? dy / length : -dy / length
      let nz = ccw ? -dx / length : dx / length
      if (!outward) {
        nx = -nx
        nz = -nz
      }
      get('slabEdge').quad([a[0], -thickness, a[1]], [b[0], -thickness, b[1]], [b[0], 0, b[1]], [a[0], 0, a[1]], [nx, 0, nz], (p) => [
        p[0] * (dx / length) + p[2] * (dy / length),
        p[1],
      ])
    }
  }
  ring(outline, true)
  for (const hole of holes) ring(hole, false)
}

function buildRoomFloors(rooms: PlanRoom[], get: (key: SurfaceKey) => MeshBuilder): FloorBuild['pick'] {
  const triRooms = new Map<SurfaceKey, number[]>()
  rooms.forEach((room, index) => {
    const key = floorSurface(room)
    // Poligon ruang ±10 cm di dalam muka dinding (hasil dilasi raster) → diperluas kembali.
    const polygon = offsetPolygon(room.polygon, 0.1)
    const count = get(key).polygon(polygon, 0.012, true)
    const list = triRooms.get(key) ?? []
    for (let i = 0; i < count; i += 1) list.push(index)
    triRooms.set(key, list)
  })
  const pick: FloorBuild['pick'] = {}
  for (const [key, list] of triRooms) pick[key] = Int32Array.from(list)
  return pick
}

function buildUnknownZones(data: FloorPlanData, get: (key: SurfaceKey) => MeshBuilder) {
  for (const area of [...data.voids, ...data.zones]) {
    const [x0, y0, x1, y1] = area.box
    get('unknownZone').polygon(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      0.03,
      true,
    )
  }
}

/**
 * Tangga balik (switchback) dari kotak denah: dua lajur sejajar `runAxis`,
 * bordes di `landingSide`. Lajur mana yang naik lebih dulu & tinggi anak
 * tangga = ESTIMATED.
 */
function buildStair(
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  runAxis: 'x' | 'y',
  landingSide: 'min' | 'max',
  heights: BuildHeights,
  top: number,
  builder: MeshBuilder,
) {
  const along = runAxis === 'x' ? [x0, x1] : [y0, y1]
  const across = runAxis === 'x' ? [y0, y1] : [x0, x1]
  const runLength = along[1] - along[0]
  const width = across[1] - across[0]
  const landing = Math.min(1.6, runLength * 0.3)
  const flightLength = runLength - landing
  const risers = Math.max(2, Math.round(heights.risers / 2))
  const riser = (heights.ceiling + heights.slabThickness) / 2 / risers
  const tread = flightLength / risers
  const laneWidth = (width - 0.12) / 2
  const dir = landingSide === 'max' ? 1 : -1
  const start = landingSide === 'max' ? along[0] : along[1]
  const toPlan = (a: number, c: number): [number, number] => (runAxis === 'x' ? [a, c] : [c, a])
  const d: [number, number] = runAxis === 'x' ? [1, 0] : [0, 1]
  const step = (a: number, c: number, length: number, w: number, yBottom: number, yTop: number) => {
    const clippedTop = Math.min(yTop, top)
    if (clippedTop - yBottom < 0.02) return
    builder.box(toPlan(a, c), d, length, w, yBottom, clippedTop)
  }
  const lane1 = across[0] + laneWidth / 2
  const lane2 = across[1] - laneWidth / 2
  for (let index = 0; index < risers; index += 1) {
    const yTop = riser * (index + 1)
    const a = start + dir * (tread * index + tread / 2)
    step(a, lane1, tread, laneWidth, Math.max(0, yTop - 0.35), yTop)
  }
  const mid = riser * risers
  const landingCenter = landingSide === 'max' ? along[1] - landing / 2 : along[0] + landing / 2
  step(landingCenter, (across[0] + across[1]) / 2, landing, width, mid - 0.2, mid)
  for (let index = 0; index < risers; index += 1) {
    const yTop = mid + riser * (index + 1)
    const a = start + dir * (flightLength - tread * index - tread / 2)
    step(a, lane2, tread, laneWidth, yTop - 0.35, yTop)
  }
}

/** Simbol hijau di ruang kuliah = simbol kursi (lihat buildClassroomChairs). */
function isSeatSymbol(fixture: FloorPlanData['fixtures'][number], seatRooms: Set<string>): boolean {
  return fixture.source === 'plan-symbol-green' && Boolean(fixture.roomId && seatRooms.has(fixture.roomId))
}

/** Perabot dari simbol denah: posisi & ukuran OBSERVED, bentuk & tinggi ilustratif. */
function buildFurniture(data: FloorPlanData, rooms: PlanRoom[], seatRooms: Set<string>, builder: MeshBuilder, top: number, roomsOnly = false): number {
  const known = new Set(rooms.map((room) => room.id))
  let count = 0
  for (const fixture of data.fixtures) {
    if (fixture.roomId ? !known.has(fixture.roomId) : roomsOnly) continue
    if (isSeatSymbol(fixture, seatRooms)) continue
    const [w, h] = fixture.size
    const long = Math.max(w, h)
    const short = Math.min(w, h)
    let height = 0.75
    if (fixture.source === 'plan-symbol-gray') height = 0.9
    else if (long >= 1.4 && short >= 0.45) height = 0.9
    else if (long < 0.55) height = 0.45
    const depth = Math.max(short, 0.12)
    const d: [number, number] = w >= h ? [1, 0] : [0, 1]
    builder.box([fixture.center[0], fixture.center[1]], d, Math.max(long, 0.12), depth, 0.012, Math.min(height, top), undefined, true)
    count += 1
  }
  return count
}

/** Warna verteks dalam ruang linear (materi Three.js menganggap atribut warna linear). */
function srgb(r: number, g: number, b: number): V3 {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return [lin(r), lin(g), lin(b)]
}

/** Jarak antar-simbol kursi pada denah (≈20 px ÷ 38,98 px/m). */
const SEAT_PITCH = 0.52

/**
 * Kursi kuliah ber-tablet di ruang berkategori kelas. Posisi = simbol kursi
 * hijau pada denah (OBSERVED; kotak simbol yang tergabung dibagi per
 * ≈0,52 m). Bagian yang tertutup ikon Wi-Fi TIDAK diisi (UNKNOWN). Tipe kursi
 * dari foto S13 (2024). Arah hadap ESTIMATED: timur denah — simbol kursi
 * berbentuk "[" dengan bilah sandaran di sisi barat, dan ada bilah hijau
 * panjang di dinding timur (kemungkinan papan tulis).
 */
function buildClassroomChairs(data: FloorPlanData, rooms: PlanRoom[], builder: MeshBuilder, top: number): number {
  if (top < 0.5) return 0
  const seatRooms = new Set(rooms.filter(isClassroom).map((room) => room.id))
  let count = 0
  const seat = srgb(0.16, 0.18, 0.21)
  const tablet = srgb(0.83, 0.81, 0.77)
  const metal = srgb(0.07, 0.07, 0.075)
  const forward: [number, number] = [1, 0] // timur denah
  const right: [number, number] = [-forward[1], forward[0]]
  for (const fixture of data.fixtures) {
    if (!isSeatSymbol(fixture, seatRooms)) continue
    const [w, h] = fixture.size
    const nx = Math.max(1, Math.round(w / SEAT_PITCH))
    const ny = Math.max(1, Math.round(h / SEAT_PITCH))
    for (let ix = 0; ix < nx; ix += 1) {
      for (let iy = 0; iy < ny; iy += 1) {
        const x = fixture.center[0] - w / 2 + (w * (ix + 0.5)) / nx
        const y = fixture.center[1] - h / 2 + (h * (iy + 0.5)) / ny
        // (r, f) = geser ke kanan / ke depan kursi
        const at = (r: number, f: number): [number, number] => [x + r * right[0] + f * forward[0], y + r * right[1] + f * forward[1]]
        builder.box(at(0, -0.02), right, 0.42, 0.4, 0.42, 0.46, seat)
        builder.box(at(0, -0.21), right, 0.42, 0.04, 0.46, Math.min(0.86, top), seat)
        builder.box(at(0.12, 0.16), right, 0.26, 0.22, 0.7, 0.72, tablet)
        for (const [r, f] of [
          [-0.18, 0.15],
          [0.18, 0.15],
          [-0.18, -0.19],
          [0.18, -0.19],
        ] as const) {
          builder.box(at(r, f), right, 0.025, 0.025, 0.012, 0.42, metal, true)
        }
        builder.box(at(0.22, 0.04), right, 0.025, 0.025, 0.46, 0.7, metal, true)
        count += 1
      }
    }
  }
  return count
}

/**
 * Titik lampu plafon. Ruang kuliah: baris lampu linear (tipe dari foto S13,
 * posisi ESTIMATED). Ruang lain: armatur panel ILUSTRATIF (tidak bersumber).
 */
function buildLights(
  rooms: PlanRoom[],
  heights: BuildHeights,
  out: FloorLightPoint[],
  stats: BuildStats,
  get: ((key: SurfaceKey) => MeshBuilder) | null,
) {
  for (const room of rooms) {
    if (room.category === 'lift' || room.category === 'stair') continue
    const box = polygonBox(room.polygon)
    const classroom = isClassroom(room)
    const corridor = isCorridor(room) || room.category === 'circulation'
    const spacing = classroom ? 2.4 : corridor ? 3.2 : 3.0
    const inset = 0.8
    const width = box.maxX - box.minX
    const depth = box.maxY - box.minY
    const xs = gridPositions(box.minX + inset, box.maxX - inset, spacing)
    const ys = gridPositions(box.minY + inset, box.maxY - inset, spacing)
    const y = classroom ? heights.ceiling - 0.6 : heights.ceiling - 0.03
    let placed = 0
    for (const px of xs) {
      for (const pz of ys) {
        if (!pointInPolygon([px, pz], room.polygon)) continue
        out.push({ position: [px, y, pz], roomId: room.id, kind: classroom || corridor ? 'linear' : 'panel', illustrative: !classroom })
        placed += 1
        if (get) {
          if (classroom || corridor) {
            const d: [number, number] = classroom ? (width >= depth ? [0, 1] : [1, 0]) : width >= depth ? [1, 0] : [0, 1]
            get('lightLinear').box([px, pz], d, 1.2, 0.07, y - 0.04, y)
            if (classroom) {
              // Penggantung kabel lampu (ekspos)
              get('frame').box([px - d[0] * 0.5, pz - d[1] * 0.5], [1, 0], 0.01, 0.01, y, heights.ceiling, undefined, true)
              get('frame').box([px + d[0] * 0.5, pz + d[1] * 0.5], [1, 0], 0.01, 0.01, y, heights.ceiling, undefined, true)
            }
          } else {
            get('lightPanel').box([px, pz], [1, 0], 0.6, 0.6, y - 0.02, y)
          }
        }
      }
    }
    if (classroom) stats.lights.classroomLinear += placed
    else stats.lights.illustrative += placed
  }
}

function gridPositions(from: number, to: number, spacing: number): number[] {
  if (to <= from) return [(from + to) / 2]
  const count = Math.max(1, Math.round((to - from) / spacing) + 1)
  if (count === 1) return [(from + to) / 2]
  return Array.from({ length: count }, (_, index) => from + ((to - from) * index) / (count - 1))
}

/** Plafon (mode interior): ruang kuliah ekspos (S13) + pipa sprinkler merah; ruang lain datar polos (UNKNOWN). */
function buildCeiling(data: FloorPlanData, rooms: PlanRoom[], heights: BuildHeights, get: (key: SurfaceKey) => MeshBuilder, soffit = true) {
  if (soffit) get('slabSoffit').polygon(data.slab.outline, heights.ceiling + 0.004, false, voidHoles(data))
  for (const room of rooms) {
    if (room.category === 'lift') continue
    const polygon = offsetPolygon(room.polygon, 0.1)
    const classroom = isClassroom(room)
    get(classroom ? 'ceilingExposed' : 'ceilingPlain').polygon(polygon, heights.ceiling - (classroom ? 0 : 0.002), false)
    if (classroom) {
      const box = polygonBox(room.polygon)
      const width = box.maxX - box.minX
      const depth = box.maxY - box.minY
      const alongX = width >= depth
      const lines = gridPositions((alongX ? box.minY : box.minX) + 1.2, (alongX ? box.maxY : box.maxX) - 1.2, 3.0)
      for (const line of lines) {
        const from = (alongX ? box.minX : box.minY) + 0.2
        const to = (alongX ? box.maxX : box.maxY) - 0.2
        const center: [number, number] = alongX ? [(from + to) / 2, line] : [line, (from + to) / 2]
        get('sprinkler').box(center, alongX ? [1, 0] : [0, 1], to - from, 0.06, heights.ceiling - 0.38, heights.ceiling - 0.32)
        // Kepala sprinkler tiap ±3 m
        for (const s of gridPositions(from + 1, to - 1, 3)) {
          const head: [number, number] = alongX ? [s, line] : [line, s]
          get('sprinkler').box(head, [1, 0], 0.035, 0.035, heights.ceiling - 0.5, heights.ceiling - 0.38)
        }
      }
    }
  }
}
