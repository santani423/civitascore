/**
 * Tabrakan berjalan di lantai berdenah (mode interior), murni 2D di bingkai
 * denah (meter). Penghalang: dinding (dipotong hanya oleh pintu, pintu ganda &
 * bukaan tanpa daun — JENDELA tetap menghalangi), kolom, void, dan tepi pelat.
 * Perabot tidak menghalangi (simbol denah, bentuk ilustratif). Masuk ruang
 * hanya lewat bukaan yang ada di denah.
 */
import { edgeElements, pointInPolygon, resolveOpenings } from './archGeometry'
import type { FloorPlanData, PlanBox } from './types'
import type { WalkCollider } from './walkState'

export interface Segment {
  ax: number
  ay: number
  bx: number
  by: number
  /** Setengah tebal penghalang. */
  h: number
}

const PASSABLE = new Set(['door', 'double-door', 'passage'])
const CELL = 2
/** Langkah sub-gerak: lebih kecil dari radius supaya tidak menembus dinding tipis. */
const SUBSTEP = 0.08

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

export function walkSegments(data: FloorPlanData): Segment[] {
  const segments: Segment[] = []
  // Parapet tepi teritis digambar utuh dan bukaan di garisnya tidak digambar → keduanya juga tidak dipotong di sini.
  const { parapets, ignoredOpenings } = edgeElements(data)
  const passable = data.openings.filter((opening) => PASSABLE.has(opening.kind) && !ignoredOpenings.has(opening.id))
  const { cuts } = resolveOpenings(
    data.walls.filter((wall) => !parapets.has(wall.id)),
    passable,
  )
  /** Ujung dinding segaris yang berhenti tepat di tepi bukaan yang bisa dilalui (kusen). */
  const atJamb = (x: number, y: number, ux: number, uy: number, h: number) =>
    passable.some((opening) => {
      const ox = opening.b[0] - opening.a[0]
      const oy = opening.b[1] - opening.a[1]
      const length = Math.hypot(ox, oy)
      if (length < 0.05 || Math.abs((ox * uy - oy * ux) / length) > 0.05) return false // tidak sejajar
      const along = ((x - opening.a[0]) * ox + (y - opening.a[1]) * oy) / length
      const across = Math.abs(((x - opening.a[0]) * oy - (y - opening.a[1]) * ox) / length)
      return along > -0.06 && along < length + 0.06 && across <= h + 0.08
    })
  for (const wall of data.walls) {
    const dx = wall.b[0] - wall.a[0]
    const dy = wall.b[1] - wall.a[1]
    const length = Math.hypot(dx, dy)
    if (length < 0.03) continue
    const ux = dx / length
    const uy = dy / length
    const h = Math.max(wall.thickness, 0.08) / 2
    for (const [s0, s1] of solidIntervals(length, cuts.get(wall.id) ?? [])) {
      // Penghalang = kapsul (segmen ⊕ cakram h); muka kusen di denah rata. Ujung di kusen ditarik mundur h supaya
      // bentang bebas = lebar bukaan di denah (tanpa ini pintu menyempit 2h, mis. 0,25 m pada dinding 25 cm).
      // Ujung bebas lain (sudut/pertemuan dinding) tetap kapsul utuh agar sudut tidak bercelah.
      let p0 = s0
      let p1 = s1
      if (s0 > 0.01 || atJamb(wall.a[0] + ux * s0, wall.a[1] + uy * s0, ux, uy, h)) p0 = s0 + h
      if (s1 < length - 0.01 || atJamb(wall.a[0] + ux * s1, wall.a[1] + uy * s1, ux, uy, h)) p1 = s1 - h
      if (p1 < p0) p0 = p1 = (s0 + s1) / 2 // potongan pendek di antara dua kusen → cakram di tengahnya
      segments.push({ ax: wall.a[0] + ux * p0, ay: wall.a[1] + uy * p0, bx: wall.a[0] + ux * p1, by: wall.a[1] + uy * p1, h })
    }
  }
  // Jendela (juga yang mengisi celah antar-dinding) selalu menghalangi. Bukaan tanpa ruang di kedua sisi tidak digambar:
  // celahnya tampak kosong (atau dindingnya utuh bila ada dinding yang melintasinya) → diperlakukan sama di sini.
  for (const opening of data.openings) {
    if (PASSABLE.has(opening.kind) || ignoredOpenings.has(opening.id)) continue
    segments.push({ ax: opening.a[0], ay: opening.a[1], bx: opening.b[0], by: opening.b[1], h: 0.06 })
  }
  const box = ([x0, y0, x1, y1]: PlanBox, h = 0.02) => {
    segments.push({ ax: x0, ay: y0, bx: x1, by: y0, h }, { ax: x1, ay: y0, bx: x1, by: y1, h }, { ax: x1, ay: y1, bx: x0, by: y1, h }, { ax: x0, ay: y1, bx: x0, by: y0, h })
  }
  for (const column of data.columns) {
    const [cx, cy] = column.center
    const [w, d] = column.size
    box([cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2])
  }
  for (const area of data.voids) box(area.box)
  const outline = data.slab.outline
  for (let index = 0; index < outline.length; index += 1) {
    const a = outline[index]
    const b = outline[(index + 1) % outline.length]
    segments.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], h: 0.02 })
  }
  return segments
}

function closest(segment: Segment, x: number, y: number): [number, number] {
  const dx = segment.bx - segment.ax
  const dy = segment.by - segment.ay
  const length = dx * dx + dy * dy
  const t = length > 1e-12 ? Math.max(0, Math.min(1, ((x - segment.ax) * dx + (y - segment.ay) * dy) / length)) : 0
  return [segment.ax + dx * t, segment.ay + dy * t]
}

/**
 * Radius badan 0,2 m: pintu ±0,8 m (denah) masih bisa dilalui dengan sisa ±6–12 cm
 * di tiap sisi kusen; kamera orang pertama (near 0,05 m) tidak menembus dinding.
 */
export function createWalkCollider(data: FloorPlanData, radius = 0.2): WalkCollider {
  const segments = walkSegments(data)
  const rooms = data.rooms.filter((room) => room.polygon.length >= 3)
  const grid = new Map<string, Segment[]>()
  const reach = radius + 0.2
  for (const segment of segments) {
    const pad = segment.h + reach
    const x0 = Math.floor((Math.min(segment.ax, segment.bx) - pad) / CELL)
    const x1 = Math.floor((Math.max(segment.ax, segment.bx) + pad) / CELL)
    const y0 = Math.floor((Math.min(segment.ay, segment.by) - pad) / CELL)
    const y1 = Math.floor((Math.max(segment.ay, segment.by) + pad) / CELL)
    for (let gx = x0; gx <= x1; gx += 1) {
      for (let gy = y0; gy <= y1; gy += 1) {
        const key = `${gx},${gy}`
        const list = grid.get(key)
        if (list) list.push(segment)
        else grid.set(key, [segment])
      }
    }
  }
  const near = (x: number, y: number) => grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []

  const resolve = (x: number, y: number, pushDir: [number, number]): [number, number] => {
    for (let iteration = 0; iteration < 4; iteration += 1) {
      let moved = false
      for (const segment of near(x, y)) {
        const [cx, cy] = closest(segment, x, y)
        const min = radius + segment.h
        const dx = x - cx
        const dy = y - cy
        const distance = Math.hypot(dx, dy)
        if (distance >= min) continue
        if (distance < 1e-6) {
          // Tepat di garis tengah: dorong balik berlawanan arah gerak.
          x -= pushDir[0] * min
          y -= pushDir[1] * min
        } else {
          const k = (min - distance) / distance
          x += dx * k
          y += dy * k
        }
        moved = true
      }
      if (!moved) break
    }
    return [x, y]
  }

  return {
    move([x, y], [dx, dy]) {
      const distance = Math.hypot(dx, dy)
      if (distance < 1e-6) return [x, y]
      const steps = Math.max(1, Math.ceil(distance / SUBSTEP))
      const dir: [number, number] = [dx / distance, dy / distance]
      let px = x
      let py = y
      for (let index = 0; index < steps; index += 1) {
        ;[px, py] = resolve(px + dx / steps, py + dy / steps, dir)
      }
      return [px, py]
    },
    clearance([x, y], [ux, uy], max) {
      for (let t = 0; t <= max; t += 0.05) {
        const px = x + ux * t
        const py = y + uy * t
        for (const segment of near(px, py)) {
          const [cx, cy] = closest(segment, px, py)
          if (Math.hypot(px - cx, py - cy) < segment.h + 0.12) return Math.max(0, t - 0.05)
        }
      }
      return max
    },
    roomAt(point) {
      return rooms.find((room) => pointInPolygon(point, room.polygon))?.id ?? null
    },
    isFree([x, y]) {
      return near(x, y).every((segment) => {
        const [cx, cy] = closest(segment, x, y)
        return Math.hypot(x - cx, y - cy) >= radius + segment.h - 1e-3
      })
    },
  }
}
