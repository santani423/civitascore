import { pointInPolygon } from '../../building/archGeometry'
import type { CampusMapData, LocalPoint } from '../../types'

/** Jarak antar-lampu sepanjang jalur (m) — pola ilustratif, BUKAN posisi lampu sebenarnya. */
const SPACING = 26
const MIN_GAP = 14

export function lampPositions(data: CampusMapData, limit: number): Array<{ position: LocalPoint; heading: number }> {
  const footprints = [...data.places.flatMap((place) => place.parts.map((part) => part.footprint)), ...data.site.contextBuildings.map((building) => building.footprint)]
  const blocked = (point: LocalPoint) => footprints.some((footprint) => pointInPolygon(point, footprint))
  const out: Array<{ position: LocalPoint; heading: number }> = []
  const paths = data.site.paths.filter((path) => path.kind === 'service' || path.kind === 'road' || path.kind === 'footway')
  for (const path of paths) {
    let carry = SPACING / 2
    for (let index = 0; index + 1 < path.points.length; index += 1) {
      const [ax, ay] = path.points[index]
      const [bx, by] = path.points[index + 1]
      const length = Math.hypot(bx - ax, by - ay)
      if (length < 0.01) continue
      const dx = (bx - ax) / length
      const dy = (by - ay) / length
      const side = path.width / 2 + 0.9
      for (let s = carry; s < length; s += SPACING) {
        const point: LocalPoint = [ax + dx * s + dy * side, ay + dy * s - dx * side]
        if (blocked(point) || out.some(({ position }) => Math.hypot(position[0] - point[0], position[1] - point[1]) < MIN_GAP)) continue
        // Lengan lampu (sumbu x lokal) menghadap ke jalur.
        out.push({ position: point, heading: Math.atan2(dx, -dy) })
        if (out.length >= limit) return out
      }
      if (carry < length) carry += Math.floor((length - carry) / SPACING) * SPACING + SPACING - length
      else carry -= length
    }
  }
  return out
}
