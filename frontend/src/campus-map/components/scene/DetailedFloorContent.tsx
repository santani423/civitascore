import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { BuildingDetail, EnvironmentBinder, type FloorLabelInfo } from '../../building/BuildingDetail'
import { resetCameraDirector } from '../../building/cameraDirectorState'
import { FloorLabelDeclutter } from '../../building/FloorLabelDeclutter'
import { FloorPlaceholder } from '../../building/FloorPlaceholder'
import { formatLevel, NARROW_CANVAS_PX } from '../../building/labels'
import { BUILDING_FLOOR_STATUS, planToScene, sceneElevationOf, type DetailedFloorSpec } from '../../building/registry'
import type { FloorPlanData, PlanPoint } from '../../building/types'
import { useDisposable } from '../../hooks/useDisposable'
import { DetailEffects } from '../../render/Effects'
import { createMaterialLibrary } from '../../render/materials'
import type { QualitySettings } from '../../render/qualityPresets'
import { useCampusMapStore } from '../../store/campusMapStore'
import type { LocalPolygon } from '../../types'

export interface DetailedFloorContentProps {
  placeId: string
  /** Lantai berdenah yang datanya sudah siap (lantai terpilih + lantai lain di mode potongan). */
  floors: Array<{ spec: DetailedFloorSpec; data: FloorPlanData }>
  primaryId: string
  /** Semua lantai tumpukan selesai dimuat (siap atau gagal). */
  stackSettled: boolean
  /** Footprint OSM gedung (lokal kampus) untuk placeholder lantai tanpa denah. */
  footprints: LocalPolygon[]
  settings: QualitySettings
  shadows: boolean
  reducedMotion: boolean
  onBuilt: () => void
}

/**
 * Isi lantai berdenah (chunk lazy). Mode Gedung/Interior: hanya lantai
 * terpilih. Mode Potongan = dollhouse: semua lantai berdenah gedung (lantai
 * lain LOD `shell`; lantai di atas lantai terpilih tembus pandang),
 * placeholder ESTIMATED untuk lantai tanpa denah, jarak pisah vertikal,
 * sembunyikan per lantai, label lantai + elevasi (ringkas & dijarangkan di layar
 * sempit). Satu pustaka material,
 * satu IBL, satu rantai pascaproses untuk semua lantai.
 */
export default function DetailedFloorContent({ placeId, floors, primaryId, stackSettled, footprints, settings, shadows, reducedMotion, onBuilt }: DetailedFloorContentProps) {
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const narrow = useThree((state) => state.size.width < NARROW_CANVAS_PX)
  const mode = useCampusMapStore((s) => s.detailMode)
  const explode = useCampusMapStore((s) => s.explode)
  const hiddenFloors = useCampusMapStore((s) => s.hiddenFloors)
  const isolated = useCampusMapStore((s) => s.isolatedRoomId)
  const showPlaceholders = useCampusMapStore((s) => s.showFloorPlaceholders)

  const library = useDisposable(
    () => createMaterialLibrary(settings, gl.capabilities.getMaxAnisotropy(), () => invalidate()),
    [settings, gl, invalidate],
  )
  useEffect(() => () => resetCameraDirector(), [])

  const dollhouse = mode === 'cutaway' && isolated === null
  const statuses = useMemo(() => BUILDING_FLOOR_STATUS[placeId] ?? [], [placeId])
  const rank = (floorId: string) => Math.max(statuses.findIndex((entry) => entry.floorId === floorId), 0)
  const offsetOf = (floorId: string) => (dollhouse ? explode * rank(floorId) : 0)

  // Lantai terpilih selalu tampil; lantai lain hanya di dollhouse & bila tidak disembunyikan.
  const visible = floors.filter(({ spec }) => spec.floorId === primaryId || (dollhouse && !hiddenFloors.includes(spec.floorId)))
  const placeholders = dollhouse && showPlaceholders ? statuses.filter((entry) => entry.status === 'no-plan' && sceneElevationOf(entry) !== null && !hiddenFloors.includes(entry.floorId)) : []

  const visibleKey = visible.map(({ spec }) => spec.floorId).join(',')
  const placeholderKey = placeholders.map((entry) => entry.floorId).join(',')
  const span = useMemo<readonly [number, number] | null>(() => {
    if (!dollhouse) return null
    const levels: number[] = []
    for (const { spec } of floors) {
      if (!visibleKey.split(',').includes(spec.floorId)) continue
      const base = spec.sceneElevation.value + explode * Math.max(statuses.findIndex((entry) => entry.floorId === spec.floorId), 0)
      levels.push(base, base + spec.assumptions.ceilingHeight.value)
    }
    for (const entry of statuses) {
      if (!placeholderKey.split(',').includes(entry.floorId)) continue
      const elevation = sceneElevationOf(entry)
      if (elevation !== null) levels.push(elevation + explode * Math.max(statuses.indexOf(entry), 0))
    }
    return levels.length ? [Math.min(...levels), Math.max(...levels)] : null
  }, [dollhouse, floors, visibleKey, placeholderKey, explode, statuses])

  // Label lantai di timur laut semua pelat (bingkai denah sama untuk semua lantai) → tersusun tegak di sisi kanan.
  const labelAnchor = useMemo<PlanPoint>(() => {
    let maxX = -Infinity
    let minY = Infinity
    for (const { data } of floors) {
      for (const [x, y] of data.slab.outline) {
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
      }
    }
    return [maxX + 1.5, minY + 2]
  }, [floors])
  const primarySpec = floors.find(({ spec }) => spec.floorId === primaryId)?.spec ?? floors[0]?.spec
  const placeholderLabelAt = useMemo<readonly [number, number]>(() => {
    if (!primarySpec) return [0, 0]
    const [x, , z] = planToScene(primarySpec, labelAnchor, 0)
    return [x, z]
  }, [primarySpec, labelAnchor])

  const labelFor = (spec: DetailedFloorSpec, data: FloorPlanData): FloorLabelInfo => ({
    title: spec.label,
    level: formatLevel(data.levelM),
    detail: 'denah resmi',
    active: spec.floorId === primaryId,
    compact: narrow,
  })
  // Lantai di atas lantai terpilih: tembus pandang (lihat BuildingDetail `ghost`).
  const primaryRank = rank(primaryId)

  return (
    <>
      {visible.map(({ spec, data }) => (
        <BuildingDetail
          key={spec.floorId}
          spec={spec}
          data={data}
          library={library}
          settings={settings}
          shadows={shadows}
          primary={spec.floorId === primaryId}
          ghost={dollhouse && rank(spec.floorId) > primaryRank}
          offsetY={offsetOf(spec.floorId)}
          stackSpan={span}
          stackSettled={stackSettled}
          label={dollhouse ? labelFor(spec, data) : null}
          labelAnchor={labelAnchor}
          reducedMotion={reducedMotion}
          onBuilt={onBuilt}
        />
      ))}
      {placeholders.map((entry) => (
        <FloorPlaceholder
          key={entry.floorId}
          entry={entry}
          footprints={footprints}
          elevation={sceneElevationOf(entry) ?? 0}
          offsetY={offsetOf(entry.floorId)}
          labelAt={placeholderLabelAt}
          labelCompact={narrow}
          reducedMotion={reducedMotion}
        />
      ))}
      {dollhouse && <FloorLabelDeclutter />}
      <EnvironmentBinder library={library} />
      <DetailEffects settings={settings} />
    </>
  )
}
