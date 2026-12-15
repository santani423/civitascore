import { useLayoutEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { Color, CylinderGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three'
import { useDisposable } from '../../hooks/useDisposable'
import { seededRandom } from '../../lib/geometry'
import type { LocalPoint } from '../../types'

export interface VegetationProps {
  points: readonly LocalPoint[]
  limit: number
  color: string
  trunkColor: string
  castShadow: boolean
}

/** Porsi titik yang digambar sebagai pohon (batang + tajuk); sisanya semak. */
const TREE_SHARE = 0.6

interface Plant {
  x: number
  y: number
  tree: boolean
  crownRadius: number
  crownHeight: number
  trunkHeight: number
  tint: number
}

/**
 * Vegetasi ILUSTRATIF: pohon (batang + tajuk) dan semak dalam tiga
 * InstancedMesh — 3 draw call untuk ratusan objek. Titiknya dari
 * SiteGeometry.vegetation — bukan posisi/jenis tanaman sebenarnya; legenda
 * peta menyatakannya. Bentuknya deterministik (seed tetap).
 */
export function Vegetation({ points, limit, color, trunkColor, castShadow }: VegetationProps) {
  const crownsRef = useRef<InstancedMesh>(null)
  const trunksRef = useRef<InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  const crownGeometry = useDisposable(() => new IcosahedronGeometry(1, 1), [])
  const trunkGeometry = useDisposable(() => {
    const geometry = new CylinderGeometry(0.75, 1, 1, 6)
    geometry.translate(0, 0.5, 0)
    return geometry
  }, [])

  const plants = useMemo<Plant[]>(() => {
    const random = seededRandom(31)
    return points.slice(0, limit).map(([x, y]) => {
      const tree = random() < TREE_SHARE
      const crownRadius = tree ? 2.2 + random() * 1.8 : 1.6 + random() * 1.8
      return {
        x,
        y,
        tree,
        crownRadius,
        crownHeight: crownRadius * (tree ? 1.1 + random() * 0.4 : 0.55 + random() * 0.4),
        trunkHeight: tree ? 2.2 + random() * 1.6 : 0,
        tint: (random() - 0.5) * 0.12,
      }
    })
  }, [points, limit])
  const treeCount = useMemo(() => plants.filter((plant) => plant.tree).length, [plants])

  useLayoutEffect(() => {
    const crowns = crownsRef.current
    if (!crowns) return
    const matrix = new Matrix4()
    const rotation = new Quaternion()
    const base = new Color(color)
    const tint = new Color()
    let trunkIndex = 0
    plants.forEach((plant, index) => {
      // Tajuk pohon sedikit menumpang ke batang supaya tidak tampak melayang.
      const centerY = plant.tree ? plant.trunkHeight + plant.crownHeight * 0.4 : plant.crownHeight * 0.5
      matrix.compose(new Vector3(plant.x, centerY, -plant.y), rotation, new Vector3(plant.crownRadius, plant.crownHeight, plant.crownRadius))
      crowns.setMatrixAt(index, matrix)
      crowns.setColorAt(index, tint.copy(base).offsetHSL(0, 0, plant.tint))
      const trunks = trunksRef.current
      if (plant.tree && trunks) {
        matrix.compose(new Vector3(plant.x, 0, -plant.y), rotation, new Vector3(0.28, plant.trunkHeight + plant.crownHeight * 0.2, 0.28))
        trunks.setMatrixAt(trunkIndex++, matrix)
      }
    })
    crowns.instanceMatrix.needsUpdate = true
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true
    crowns.computeBoundingSphere()
    if (trunksRef.current) {
      trunksRef.current.instanceMatrix.needsUpdate = true
      trunksRef.current.computeBoundingSphere()
    }
    invalidate()
  }, [plants, color, invalidate])

  if (plants.length === 0) return null

  return (
    <>
      <instancedMesh key={`crowns-${plants.length}`} ref={crownsRef} args={[crownGeometry, undefined, plants.length]} castShadow={castShadow} receiveShadow>
        <meshStandardMaterial roughness={1} flatShading />
      </instancedMesh>
      {treeCount > 0 && (
        <instancedMesh key={`trunks-${treeCount}`} ref={trunksRef} args={[trunkGeometry, undefined, treeCount]} castShadow={castShadow}>
          <meshStandardMaterial color={trunkColor} roughness={1} flatShading />
        </instancedMesh>
      )}
    </>
  )
}
