import { useMemo } from 'react'
import { Detailed } from '@react-three/drei'
import { Mesh } from 'three'
import { useDisposable } from '../../hooks/useDisposable'
import { extrudeFootprint, footprintRings } from '../../lib/sceneGeometry'
import type { SceneTheme } from '../../lib/sceneTheme'
import type { CampusPlace, FloorInfo, LocalPolygon } from '../../types'
import type { PlaceVisualState } from './types'
import { usePickHandlers } from './usePickHandlers'

/**
 * Lantai berdenah tampil di dalam massa ini: massa di bawah berhenti di bawah
 * pelat lantai (elevasi denah, bukan pita 4 m), pelat sorotan diganti model
 * denah, massa di atas transparan (atau disembunyikan di mode potongan/interior)
 * dan tidak menangkap klik supaya ruang di bawahnya bisa dipilih.
 */
export interface DetailIsolation {
  base: number
  top: number
  hideAbove: boolean
}

const NO_RAYCAST = () => null

export interface PlaceholderBuildingProps {
  place: CampusPlace
  /** Titik tengah footprint (lokal) — geometri dibangun relatif ke titik ini supaya LOD mengukur jarak dengan benar. */
  origin: readonly [number, number]
  theme: SceneTheme
  state: PlaceVisualState
  floor: FloorInfo | null
  detail?: DetailIsolation | null
  castShadow: boolean
  /** true = sedang menunggu model GLB (ditampilkan sebagai placeholder sementara). */
  pending?: boolean
}

/** Jarak kamera (m) di atas ini garis lantai tidak digambar (LOD). */
const DETAIL_DISTANCE = 520

/**
 * Massa placeholder: footprint OSM diekstrusi setinggi estimasi.
 * BUKAN model bangunan asli — panel detail & legenda menyatakannya.
 */
export function PlaceholderBuilding({ place, origin, theme, state, floor, detail = null, castShadow, pending = false }: PlaceholderBuildingProps) {
  const handlers = usePickHandlers(place.id, place.pickable)
  const massing = place.massing!
  const levelCount = massing.levelCount
  const levelHeight = levelCount > 0 ? massing.height / levelCount : massing.height
  const unknownHeight = massing.confidence === 'UNKNOWN'
  const isolatedOrder = floor && levelCount > 0 ? Math.min(Math.max(floor.order, 0), levelCount - 1) : null

  const footprints = useMemo<LocalPolygon[]>(
    () => place.parts.map((part) => part.footprint.map(([x, y]) => [x - origin[0], y - origin[1]] as const)),
    [place.parts, origin],
  )

  const detailBase = detail?.base ?? null
  const detailTop = detail?.top ?? null
  const hideAbove = detail?.hideAbove ?? false
  const bodies = useDisposable(() => {
    if (detailBase !== null && detailTop !== null) {
      return {
        // Lantai berdenah di/di bawah muka tanah (mis. Lantai Dasar) atau dollhouse: tidak ada massa di bawahnya.
        solid: detailBase > 0.05 ? footprints.map((footprint) => extrudeFootprint(footprint, detailBase)) : [],
        slab: [],
        ghost:
          !hideAbove && massing.height - detailTop > 0.1
            ? footprints.map((footprint) => extrudeFootprint(footprint, massing.height - detailTop, detailTop))
            : [],
      }
    }
    if (isolatedOrder === null) return { solid: footprints.map((footprint) => extrudeFootprint(footprint, massing.height)), slab: [], ghost: [] }
    const slabBase = isolatedOrder * levelHeight
    const slabTop = slabBase + levelHeight
    return {
      solid: slabBase > 0 ? footprints.map((footprint) => extrudeFootprint(footprint, slabBase)) : [],
      slab: footprints.map((footprint) => extrudeFootprint(footprint, levelHeight * 0.96, slabBase)),
      ghost: massing.height - slabTop > 0.1 ? footprints.map((footprint) => extrudeFootprint(footprint, massing.height - slabTop, slabTop)) : [],
    }
  }, [footprints, massing.height, levelHeight, isolatedOrder, detailBase, detailTop, hideAbove])

  const lines = useDisposable(() => {
    const elevations = levelCount > 0 ? Array.from({ length: levelCount + 1 }, (_, index) => index * levelHeight) : [0, massing.height]
    return footprints.map((footprint) => footprintRings(footprint, elevations))
  }, [footprints, levelCount, levelHeight, massing.height])

  // Saat lantai rinci tampil, massa di bawahnya netral agar tidak mewarnai model.
  const highlight = detail ? null : state.selected ? theme.accent : state.hovered ? theme.hover : null
  const ghosted = state.dimmed || isolatedOrder !== null
  const bodyOpacity = state.dimmed ? 0.16 : unknownHeight || pending ? 0.6 : 1
  const edgeColor = state.selected ? theme.accent : theme.buildingEdge

  return (
    <group position={[origin[0], 0, -origin[1]]} {...handlers}>
      {bodies.solid.map((geometry, index) => (
        <mesh key={`solid-${index}`} geometry={geometry} castShadow={castShadow && !state.dimmed} receiveShadow>
          <meshStandardMaterial
            color={theme.building}
            roughness={0.88}
            emissive={highlight ?? '#000000'}
            emissiveIntensity={highlight ? (state.selected ? 0.32 : 0.22) : 0}
            transparent={bodyOpacity < 1}
            opacity={bodyOpacity}
            depthWrite={bodyOpacity === 1}
          />
        </mesh>
      ))}

      {bodies.slab.map((geometry, index) => (
        <mesh key={`slab-${index}`} geometry={geometry} castShadow={castShadow}>
          <meshStandardMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={0.35} roughness={0.6} />
        </mesh>
      ))}

      {bodies.ghost.map((geometry, index) => (
        <mesh key={`ghost-${index}`} geometry={geometry} raycast={detail ? NO_RAYCAST : Mesh.prototype.raycast}>
          <meshStandardMaterial color={theme.building} transparent opacity={0.18} depthWrite={false} roughness={0.9} />
        </mesh>
      ))}

      {!state.dimmed && !detail && (
        <Detailed distances={[0, DETAIL_DISTANCE]}>
          <group>
            {lines.map((geometry, index) => (
              <lineSegments key={index} geometry={geometry}>
                <lineBasicMaterial color={edgeColor} transparent opacity={ghosted && !state.selected ? 0.35 : 0.85} />
              </lineSegments>
            ))}
          </group>
          <group />
        </Detailed>
      )}
    </group>
  )
}
