import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { toScene } from '../../lib/sceneGeometry'
import type { SceneTheme } from '../../lib/sceneTheme'
import { useCampusMapStore } from '../../store/campusMapStore'
import type { CampusPlace } from '../../types'

/**
 * Penanda ruangan terpilih — HANYA bila ruangan punya `position` dari denah
 * resmi. Tanpa posisi tidak ada penanda (yang disorot cukup lantainya);
 * posisi ruangan tidak pernah ditebak. Ketinggian mengikuti pita lantai
 * placeholder (tinggi lantai rata-rata) sampai model GLB per lantai tersedia.
 */
export function RoomMarker({ places, theme }: { places: CampusPlace[]; theme: SceneTheme }) {
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const invalidate = useThree((s) => s.invalidate)

  const marker = useMemo(() => {
    const place = places.find((item) => item.id === selectedId)
    const floor = place?.levels.find((level) => level.id === selectedFloorId)
    const room = floor?.rooms.find((item) => item.id === selectedRoomId)
    if (!place || !floor || !room?.position) return null
    const levelCount = place.massing?.levelCount || place.levels.length || 1
    const levelHeight = (place.massing?.height ?? levelCount * 4) / levelCount
    return { position: toScene(room.position, (Math.min(floor.order, levelCount - 1) + 1) * levelHeight), point: room.position }
  }, [places, selectedId, selectedFloorId, selectedRoomId])

  useEffect(() => {
    invalidate()
    if (marker) useCampusMapStore.getState().cameraApi?.lookAt(marker.point[0], marker.point[1])
  }, [marker, invalidate])

  if (!marker) return null
  return (
    <group position={marker.position} name="room-marker">
      <mesh position={[0, 3, 0]} renderOrder={7}>
        <cylinderGeometry args={[0.25, 0.25, 6, 8]} />
        <meshBasicMaterial color={theme.accent} depthTest={false} />
      </mesh>
      <mesh position={[0, 6.5, 0]} renderOrder={7}>
        <sphereGeometry args={[1.4, 16, 12]} />
        <meshBasicMaterial color={theme.accent} depthTest={false} />
      </mesh>
    </group>
  )
}
