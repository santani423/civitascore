/** Fungsi bantu lantai berdenah (tanpa React): asumsi tinggi & titik pandang interior. */
import { pointInPolygon, type BuildHeights } from './archGeometry'
import type { DetailedFloorSpec } from './registry'
import type { FloorPlanData, PlanPoint, PlanRoom } from './types'

export function heightsFor(spec: DetailedFloorSpec, data: FloorPlanData): BuildHeights {
  const { assumptions } = spec
  return {
    ceiling: assumptions.ceilingHeight.value,
    cut: 99,
    door: assumptions.doorHeight.value,
    windowSill: assumptions.windowSill.value,
    windowHead: assumptions.windowHead.value,
    passage: assumptions.passageHeight.value,
    parapet: assumptions.parapetHeight.value,
    railing: assumptions.railingHeight.value,
    slabThickness: data.slab.thicknessM,
    risers: assumptions.risers.value,
  }
}

/** Titik mata di dalam ruang: dari titik terjauh dari dinding, mundur sepanjang sumbu panjang ruang. */
export function interiorViewpoint(room: PlanRoom): { eye: PlanPoint; look: PlanPoint } {
  const polygon = room.polygon
  const xs = polygon.map((point) => point[0])
  const ys = polygon.map((point) => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const edgeDistance = (point: PlanPoint) => {
    let best = Infinity
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i]
      const b = polygon[(i + 1) % polygon.length]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const length = dx * dx + dy * dy
      const t = length ? Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length)) : 0
      best = Math.min(best, Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy))
    }
    return best
  }
  let pole: PlanPoint = [(minX + maxX) / 2, (minY + maxY) / 2]
  let poleDistance = pointInPolygon(pole, polygon) ? edgeDistance(pole) : -1
  const step = Math.max(0.25, Math.min(maxX - minX, maxY - minY) / 12)
  for (let x = minX + step / 2; x < maxX; x += step) {
    for (let y = minY + step / 2; y < maxY; y += step) {
      const point: PlanPoint = [x, y]
      if (!pointInPolygon(point, polygon)) continue
      const distance = edgeDistance(point)
      if (distance > poleDistance) {
        pole = point
        poleDistance = distance
      }
    }
  }
  const alongX = maxX - minX >= maxY - minY
  const dir: PlanPoint = alongX ? [1, 0] : [0, 1]
  const extent = alongX ? maxX - minX : maxY - minY
  let eye = pole
  for (let back = extent * 0.4; back > 0; back -= 0.25) {
    const candidate: PlanPoint = [pole[0] - dir[0] * back, pole[1] - dir[1] * back]
    if (pointInPolygon(candidate, polygon) && edgeDistance(candidate) >= 0.6) {
      eye = candidate
      break
    }
  }
  return { eye, look: [eye[0] + dir[0] * 4, eye[1] + dir[1] * 4] }
}
