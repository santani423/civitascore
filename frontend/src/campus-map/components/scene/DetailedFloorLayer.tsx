import { lazy, Suspense, useEffect, useMemo } from 'react'
import { useQualitySettings, useSelectedDetail } from '../../building/hooks'
import { detailedFloorsOf, useFloorPlans, type DetailedFloorSpec } from '../../building/registry'
import type { FloorPlanData } from '../../building/types'
import type { RenderQuality } from '../../lib/device'
import { useCampusMapStore } from '../../store/campusMapStore'
import type { CampusPlace } from '../../types'
import { ErrorBoundary } from '../ErrorBoundary'

// Pembangun geometri, materi PBR, HDRI & postprocessing ada di chunk terpisah:
// hanya diunduh saat lantai berdenah benar-benar dipilih.
const DetailedFloorContent = lazy(() => import('./DetailedFloorContent'))

/**
 * Lantai berdenah gedung terpilih (Gedung A: Dasar, 1, 2, 4, 5). Data denah
 * dimuat lazy per lantai; mode Potongan (dollhouse) memuat semua lantai
 * berdenah gedung itu. Selama dimuat / bila gagal, massa placeholder tetap
 * tampil seperti sebelumnya.
 */
export function DetailedFloorLayer({ quality, places, onBuilt }: { quality: RenderQuality; places: CampusPlace[]; onBuilt: () => void }) {
  const spec = useSelectedDetail()
  const mode = useCampusMapStore((s) => s.detailMode)
  const settings = useQualitySettings(quality)
  const reportModelError = useCampusMapStore((s) => s.reportModelError)

  const stack = useMemo<DetailedFloorSpec[]>(() => (spec ? (mode === 'cutaway' ? detailedFloorsOf(spec.placeId) : [spec]) : []), [spec, mode])
  const states = useFloorPlans(stack)
  const primaryIndex = spec ? stack.indexOf(spec) : -1
  const primaryState = primaryIndex >= 0 ? states[primaryIndex] : null
  // Semua lantai tumpukan selesai dimuat (siap atau gagal) — rumah boneka baru dibingkai setelahnya.
  const stackSettled = states.every((state) => state.status !== 'loading')

  const errors = states.map((state, index) => (state.status === 'error' ? `${stack[index].floorId}:${state.message}` : '')).join('|')
  useEffect(() => {
    states.forEach((state, index) => {
      if (state.status === 'error') reportModelError(`detail:${stack[index].placeId}/${stack[index].floorId}`, state.message)
    })
    // `errors` mewakili isi `states` yang relevan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errors, reportModelError])

  const footprints = useMemo(() => places.find((place) => place.id === spec?.placeId)?.parts.map((part) => part.footprint) ?? [], [places, spec])

  if (!spec || primaryState?.status !== 'ready') return null
  const floors: Array<{ spec: DetailedFloorSpec; data: FloorPlanData }> = []
  stack.forEach((item, index) => {
    const state = states[index]
    if (state.status === 'ready') floors.push({ spec: item, data: state.data })
  })
  return (
    <ErrorBoundary fallback={null} onError={(error) => reportModelError(`detail:${spec.placeId}/${spec.floorId}`, error.message)}>
      <Suspense fallback={null}>
        <DetailedFloorContent
          placeId={spec.placeId}
          floors={floors}
          primaryId={spec.floorId}
          stackSettled={stackSettled}
          footprints={footprints}
          settings={settings}
          shadows={quality.shadows}
          reducedMotion={quality.reducedMotion}
          onBuilt={onBuilt}
        />
      </Suspense>
    </ErrorBoundary>
  )
}
