import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, ShapeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { LocalPoint, LocalPolygon, Vec3 } from '../types'

/**
 * Pembangun geometri Three.js dari koordinat lokal kampus.
 *
 * Konvensi data: x = timur, y = utara, z = atas (meter).
 * Konvensi Three.js: Y = atas → (x, y_utara, z_atas) ⇒ (x, z_atas, −y_utara).
 * Utara = −Z, sehingga azimut kamera 0 = utara di atas layar.
 */

export function toScene([x, y]: LocalPoint, elevation = 0): [number, number, number] {
  return [x, elevation, -y]
}

export function sceneToLocal(x: number, z: number): LocalPoint {
  return [x, -z]
}

function shapeFromPolygon(polygon: LocalPolygon): Shape {
  const shape = new Shape()
  polygon.forEach(([x, y], index) => (index === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  shape.closePath()
  return shape
}

/** Footprint diekstrusi ke atas mulai `base` setinggi `height`. */
export function extrudeFootprint(polygon: LocalPolygon, height: number, base = 0): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(shapeFromPolygon(polygon), { depth: Math.max(height, 0.05), bevelEnabled: false })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, base, 0)
  geometry.computeBoundingSphere()
  return geometry
}

/** Poligon datar di ketinggian `elevation` (permukaan tanah, danau, parkir). */
export function flatPolygon(polygon: LocalPolygon, elevation: number): ShapeGeometry {
  const geometry = new ShapeGeometry(shapeFromPolygon(polygon))
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, elevation, 0)
  return geometry
}

/** Garis keliling footprint pada setiap ketinggian di `elevations` — pita lantai placeholder. */
export function footprintRings(polygon: LocalPolygon, elevations: number[]): BufferGeometry {
  const positions: number[] = []
  for (const elevation of elevations) {
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]
      const b = polygon[(i + 1) % polygon.length]
      positions.push(...toScene(a, elevation), ...toScene(b, elevation))
    }
  }
  // Rusuk vertikal di setiap sudut supaya massa tetap terbaca dari jauh.
  const top = Math.max(...elevations)
  const bottom = Math.min(...elevations)
  for (const point of polygon) positions.push(...toScene(point, bottom), ...toScene(point, top))

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  return geometry
}

/** Pita datar selebar `width` mengikuti polyline (jalan, jalur pejalan kaki, garis batas). */
export function ribbon(points: readonly LocalPoint[], width: number, elevation: number, closed = false): BufferGeometry | null {
  const path = closed ? [...points, points[0]] : [...points]
  if (path.length < 2) return null

  const half = width / 2
  const positions: number[] = []
  const indices: number[] = []
  const direction = (a: LocalPoint, b: LocalPoint) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length] as const
  }

  for (let i = 0; i < path.length; i++) {
    const previous = i > 0 ? direction(path[i - 1], path[i]) : null
    const next = i < path.length - 1 ? direction(path[i], path[i + 1]) : null
    const incoming = previous ?? next!
    const outgoing = next ?? previous!
    // Sambungan miter, dibatasi agar sudut tajam tidak membuat paku panjang.
    let nx = -(incoming[1] + outgoing[1])
    let ny = incoming[0] + outgoing[0]
    const length = Math.hypot(nx, ny)
    if (length < 1e-6) {
      nx = -incoming[1]
      ny = incoming[0]
    } else {
      nx /= length
      ny /= length
    }
    const dot = nx * -incoming[1] + ny * incoming[0]
    const scale = Math.min(half / Math.max(dot, 0.2), half * 2.5)
    const [x, y] = path[i]
    positions.push(...toScene([x + nx * scale, y + ny * scale], elevation), ...toScene([x - nx * scale, y - ny * scale], elevation))
    if (i > 0) {
      const base = (i - 1) * 2
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // Pita dibangun searah/berlawanan jarum jam tergantung arah garis — normal dipaksa ke atas.
  const normals = geometry.getAttribute('normal')
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0)
  return geometry
}

/** Dinding/pagar tipis: persegi panjang vertikal per segmen. */
export function fence(points: readonly LocalPoint[], height: number): BufferGeometry | null {
  if (points.length < 2) return null
  const positions: number[] = []
  const indices: number[] = []
  points.forEach((point, index) => {
    positions.push(...toScene(point, 0), ...toScene(point, height))
    if (index > 0) {
      const base = (index - 1) * 2
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** Gabungkan banyak geometri menjadi satu draw call. */
export function mergeAll(geometries: Array<BufferGeometry | null>): BufferGeometry | null {
  const valid = geometries.filter((geometry): geometry is BufferGeometry => geometry !== null)
  if (valid.length === 0) return null
  const merged = mergeGeometries(valid, false)
  for (const geometry of valid) geometry.dispose()
  return merged
}

export interface PlaceBounds {
  center: Vector3
  radius: number
  /** Titik tengah footprint pada tanah (untuk label & minimap). */
  ground: LocalPoint
  top: number
}

/** Bola pembatas sebuah tempat — dipakai kamera untuk fokus. */
export function placeBounds(footprints: LocalPolygon[], height: number): PlaceBounds | null {
  const points = footprints.flat()
  if (points.length === 0) return null
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const ground: LocalPoint = [(minX + maxX) / 2, (minY + maxY) / 2]
  const halfDiagonal = Math.hypot(maxX - minX, maxY - minY) / 2
  return {
    center: new Vector3(...toScene(ground, height / 2)),
    radius: Math.max(Math.hypot(halfDiagonal, height / 2), 12),
    ground,
    top: height,
  }
}

/**
 * Bola pembatas dari `bounds` manifest model (koordinat lokal absolut, z atas)
 * — dipakai bila model GLB lebih besar/kecil dari footprint OSM.
 */
export function placeBoundsFromBox(min: Vec3, max: Vec3): PlaceBounds {
  const ground: LocalPoint = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]
  const height = max[2] - min[2]
  const halfDiagonal = Math.hypot(max[0] - min[0], max[1] - min[1]) / 2
  return {
    center: new Vector3(...toScene(ground, min[2] + height / 2)),
    radius: Math.max(Math.hypot(halfDiagonal, height / 2), 12),
    ground,
    top: max[2],
  }
}
