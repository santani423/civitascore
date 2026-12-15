import type { LocalPoint, LocalPolygon } from '../types'

/** Utilitas 2D pada koordinat lokal kampus (meter, x = timur, y = utara). */

export function polygonArea(polygon: LocalPolygon): number {
  let area = 0
  for (let i = 0; i < polygon.length; i++) {
    const [x1, y1] = polygon[i]
    const [x2, y2] = polygon[(i + 1) % polygon.length]
    area += x1 * y2 - x2 * y1
  }
  return Math.abs(area / 2)
}

export function pointInPolygon([x, y]: LocalPoint, polygon: LocalPolygon): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export interface Bounds2 {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export function boundsOf(points: readonly LocalPoint[]): Bounds2 {
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  for (const [x, y] of points) {
    bounds.minX = Math.min(bounds.minX, x)
    bounds.maxX = Math.max(bounds.maxX, x)
    bounds.minY = Math.min(bounds.minY, y)
    bounds.maxY = Math.max(bounds.maxY, y)
  }
  return bounds
}

export function boundsCenter(bounds: Bounds2): LocalPoint {
  return [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2]
}

export function distanceToSegment([px, py]: LocalPoint, [ax, ay]: LocalPoint, [bx, by]: LocalPoint): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** PRNG deterministik (mulberry32) — sebaran ilustratif selalu sama di setiap muat ulang. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface ScatterOptions {
  count: number
  seed: number
  /** Poligon yang tidak boleh diisi (gedung, danau, parkir). */
  exclude: LocalPolygon[]
  /** Polyline yang dijauhi sejauh `clearance` meter (jalan). */
  avoidLines: Array<{ points: readonly LocalPoint[]; clearance: number }>
  minSpacing: number
}

/** Rejection sampling di dalam poligon — dipakai untuk vegetasi ILUSTRATIF. */
export function scatterInPolygon(polygon: LocalPolygon, options: ScatterOptions): LocalPoint[] {
  const random = seededRandom(options.seed)
  const bounds = boundsOf(polygon)
  const result: LocalPoint[] = []
  const maxAttempts = options.count * 40

  for (let attempt = 0; attempt < maxAttempts && result.length < options.count; attempt++) {
    const point: LocalPoint = [
      bounds.minX + random() * (bounds.maxX - bounds.minX),
      bounds.minY + random() * (bounds.maxY - bounds.minY),
    ]
    if (!pointInPolygon(point, polygon)) continue
    if (options.exclude.some((area) => pointInPolygon(point, area))) continue
    const nearLine = options.avoidLines.some(({ points, clearance }) =>
      points.some((start, index) => index > 0 && distanceToSegment(point, points[index - 1], start) < clearance),
    )
    if (nearLine) continue
    if (result.some(([x, y]) => Math.hypot(x - point[0], y - point[1]) < options.minSpacing)) continue
    result.push([Math.round(point[0] * 10) / 10, Math.round(point[1] * 10) / 10])
  }

  return result
}

/** Perluas poligon secara kasar dari titik beratnya — cukup untuk zona bebas vegetasi di sekitar gedung. */
export function inflatePolygon(polygon: LocalPolygon, meters: number): LocalPolygon {
  const [cx, cy] = boundsCenter(boundsOf(polygon))
  return polygon.map(([x, y]) => {
    const length = Math.hypot(x - cx, y - cy) || 1
    return [x + ((x - cx) / length) * meters, y + ((y - cy) / length) * meters] as const
  })
}
