import type { ModelAsset, ModelLod, Vec3 } from '../types'

/**
 * Transformasi entri manifest (koordinat lokal kampus: x timur, y utara,
 * z atas, derajat) → props `<group>` Three.js (Y atas, utara = −Z).
 *
 * - position [x, y, z]        → [x, z, −y]
 * - rotation [rx, ry, rz]°    → Euler(rx, rz, −ry, 'YXZ'): yaw (rz, berlawanan
 *   jarum jam dilihat dari atas) diterapkan paling luar, lalu pitch & roll.
 *   `rotationDeg` lama = rz saja.
 * - scale s | [sx, sy, sz]    → [sx, sz, sy]
 */
export interface SceneTransform {
  position: [number, number, number]
  rotation: [number, number, number, 'YXZ']
  scale: [number, number, number]
}

const RAD = Math.PI / 180

export function assetTransform(asset: Pick<ModelAsset, 'position' | 'rotation' | 'rotationDeg' | 'scale'>): SceneTransform {
  const [x, y, z] = asset.position ?? [0, 0, 0]
  const [rx, ry, rz]: Vec3 = asset.rotation ?? [0, 0, asset.rotationDeg ?? 0]
  const scale = asset.scale ?? 1
  const [sx, sy, sz]: Vec3 = typeof scale === 'number' ? [scale, scale, scale] : scale
  return {
    position: [x, z, -y],
    rotation: [rx * RAD, rz * RAD, -ry * RAD, 'YXZ'],
    scale: [sx, sz, sy],
  }
}

/**
 * Tingkat LOD untuk jarak kamera `distance` (meter). `lods` berurutan dari
 * paling detail (LOD0) ke paling ringan; level dipakai selama jarak ≤
 * `maxDistance`-nya (level terakhir tanpa batas). Histeresis 10% mencegah
 * model berganti-ganti saat kamera berada tepat di batas.
 */
export function pickLodLevel(lods: readonly ModelLod[], distance: number, current: number | null): number {
  for (let index = 0; index < lods.length; index++) {
    const max = lods[index].maxDistance ?? Number.POSITIVE_INFINITY
    const limit = current === null ? max : index === current ? max * 1.1 : index < current ? max * 0.9 : max
    if (distance <= limit) return index
  }
  return lods.length - 1
}
