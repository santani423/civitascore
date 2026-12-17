import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useThemeStore } from '@/stores/themeStore'
import { cn } from '@/utils/cn'
import type { CampusMapBundle } from '../hooks/useCampusMapData'
import { useFullscreen, useMediaQuery } from '../hooks/useViewport'
import { detectRenderQuality, detectWebGL } from '../lib/device'
import { createLabelRegistry } from '../lib/labelRegistry'
import { MAP_FRAME_HEIGHT } from '../lib/layout'
import { createRouter } from '../lib/routing'
import { useCampusMapStore } from '../store/campusMapStore'
import { CampusFallback } from './CampusFallback'
import { CampusMapContext, type CampusMapContextValue } from './CampusMapContext'
import { CampusOverview } from './CampusOverview'
import { CampusSearch } from './CampusSearch'
import { ErrorBoundary } from './ErrorBoundary'
import { ControlsHelp, DataSourcesPanel, MapDialog } from './MapDialogs'
import { CompassIndicator, MiniMap } from './MapNavigator'
import { HoverTooltip, MapLegend, MapStatusOverlay } from './MapOverlays'
import { MapToolbar } from './MapToolbar'
import { MobileSheet } from './MobileSheet'
import { PlaceLabelLayer } from './PlaceLabelLayer'
import { PlaceDetail } from './PlaceDetail'
import { CategoryFilter, PlaceDirectory } from './PlaceDirectory'
import { useSelectedDetail } from '../building/hooks'
import { startWalk, stopWalk, walkDirectionOf } from './walkInput'
import { DetailControls } from './DetailFloor'
import { PlanDialogContent } from './plan/PlanDialogContent'

// three.js + R3F + drei hanya diunduh saat peta benar-benar dibuka.
const CampusScene = lazy(() => import('./scene/CampusScene'))

const HELP_SEEN_KEY = 'civitasone-campus-map-help-seen'
const PAN_STEP = 30

/**
 * Kerangka 3D Campus Map: panel (desktop: kolom kiri, mobile: panel bawah),
 * kanvas 3D, kontrol, dan dialog. Seluruh elemen berada di dalam satu
 * elemen supaya mode layar penuh tetap membawa panel & kontrol.
 */
export function CampusMapShell({ bundle }: { bundle: CampusMapBundle }) {
  const { data, models } = bundle
  const rootRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLElement>(null)
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const showMiniMap = useMediaQuery('(min-width: 640px)')
  const { mode, isFullscreen, toggle } = useFullscreen(rootRef)
  const theme = useThemeStore((s) => s.theme)
  const [quality] = useState(detectRenderQuality)
  const [webgl] = useState(detectWebGL)
  const [labels] = useState(createLabelRegistry)
  const [sceneKey, setSceneKey] = useState(0)
  const [crash, setCrash] = useState<string | null>(null)
  const [sheetExpanded, setSheetExpanded] = useState(false)

  const selectedId = useCampusMapStore((s) => s.selectedId)
  const dialog = useCampusMapStore((s) => s.dialog)
  const openDialog = useCampusMapStore((s) => s.openDialog)
  const select = useCampusMapStore((s) => s.select)
  const selectedPlace = data.places.find((place) => place.id === selectedId) ?? null
  const detailSpec = useSelectedDetail()

  // Memilih tempat (dari peta/pencarian) membuka panel bawah di mobile.
  const [lastSelectedId, setLastSelectedId] = useState(selectedId)
  if (selectedId !== lastSelectedId) {
    setLastSelectedId(selectedId)
    if (selectedId) setSheetExpanded(true)
  }

  // Petunjuk kontrol otomatis tampil pada kunjungan pertama.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(HELP_SEEN_KEY)) return
      window.localStorage.setItem(HELP_SEEN_KEY, '1')
    } catch {
      return
    }
    useCampusMapStore.getState().openDialog('help')
  }, [])

  // Esc di mana pun dalam halaman = kembali ke seluruh kampus.
  useEffect(() => {
    if (!selectedId || dialog) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select')) return
      select(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selectedId, dialog, select])

  const router = useMemo(() => createRouter(data), [data])
  const contextValue = useMemo<CampusMapContextValue>(
    () => ({
      university: bundle.university,
      campus: bundle.campus,
      data,
      manifest: models.manifest,
      manifestProblem: models.problem,
      router,
      openSources: () => openDialog('sources'),
    }),
    [bundle.university, bundle.campus, data, models, router, openDialog],
  )

  const onMapKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return
    const state = useCampusMapStore.getState()
    const camera = state.cameraApi
    if (!camera) return
    // Mode interior: panah / W A S D = berjalan (dengan tabrakan dinding, lihat walkInput.ts); Shift + panah = menoleh.
    const interior = state.detailMode === 'interior' && detailSpec !== null
    if (interior && !event.shiftKey) {
      const direction = walkDirectionOf(event.key)
      if (direction) {
        if (!event.repeat) startWalk(direction)
        event.preventDefault()
        return
      }
    }
    const step = PAN_STEP
    switch (event.key) {
      case 'ArrowLeft':
        if (event.shiftKey) camera.rotate(15)
        else camera.pan(-step, 0)
        break
      case 'ArrowRight':
        if (event.shiftKey) camera.rotate(-15)
        else camera.pan(step, 0)
        break
      case 'ArrowUp':
        camera.pan(0, step)
        break
      case 'ArrowDown':
        camera.pan(0, -step)
        break
      case '+':
      case '=':
        camera.zoom(1)
        break
      case '-':
      case '_':
        camera.zoom(-1)
        break
      case '0':
        camera.reset()
        break
      default:
        return
    }
    event.preventDefault()
  }

  const retryScene = () => {
    setCrash(null)
    useCampusMapStore.getState().setSceneStatus('idle')
    setSceneKey((key) => key + 1)
  }

  const canRender3D = webgl !== 'none' && crash === null
  const panel = selectedPlace ? (
    <PlaceDetail place={selectedPlace} />
  ) : (
    <div className="flex flex-col gap-4">
      <CampusOverview />
      <PlaceDirectory />
    </div>
  )

  return (
    <CampusMapContext.Provider value={contextValue}>
      <div
        ref={rootRef}
        data-fullscreen={mode === 'pseudo' ? 'pseudo' : undefined}
        className={cn('cm-root relative flex overflow-hidden rounded-xl border border-border bg-surface shadow-card', MAP_FRAME_HEIGHT)}
      >
        {isDesktop && (
          <aside aria-label="Panel peta kampus" className="flex w-[360px] shrink-0 flex-col border-r border-border bg-surface">
            <div className="flex flex-col gap-3 border-b border-border p-4">
              <CampusSearch />
              <CategoryFilter />
            </div>
            <div className="cm-scroll min-h-0 flex-1 overflow-y-auto p-4">{panel}</div>
          </aside>
        )}

        <section
          ref={mapRef}
          tabIndex={0}
          aria-label="Peta 3D kampus. Tombol panah untuk menggeser, Shift + panah untuk memutar, plus atau minus untuk zoom, 0 untuk reset."
          onKeyDown={onMapKeyDown}
          onKeyUp={(event) => {
            const direction = walkDirectionOf(event.key)
            if (direction) stopWalk(direction)
          }}
          onBlur={() => stopWalk()}
          className="relative min-w-0 flex-1 overflow-hidden bg-surface-hover outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cm-accent"
        >
          {canRender3D ? (
            <ErrorBoundary
              key={sceneKey}
              fallback={null}
              onError={(error) => {
                useCampusMapStore.getState().setSceneStatus('error')
                setCrash(error.message)
              }}
            >
              <Suspense fallback={null}>
                <CampusScene
                  data={data}
                  manifest={models.manifest}
                  router={router}
                  theme={theme}
                  quality={quality}
                  labels={labels}
                  onContextLost={() => {
                    useCampusMapStore.getState().setSceneStatus('error')
                    setCrash('Konteks WebGL hilang.')
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <CampusFallback reason={webgl === 'none' ? 'no-webgl' : 'crashed'} detail={crash} onRetry={webgl === 'none' ? undefined : retryScene} />
          )}

          {canRender3D && (
            <>
              <PlaceLabelLayer registry={labels} />
              <MapStatusOverlay />
              <HoverTooltip containerRef={mapRef} />

              {detailSpec && !(sheetExpanded && !isDesktop) && (
                <DetailControls key={isDesktop ? 'desktop' : 'compact'} quality={quality} compact={!isDesktop} className={cn('absolute left-3 z-20', isDesktop ? 'top-3' : 'top-16')} />
              )}

              {isDesktop ? (
                <CompassIndicator className="absolute right-3 top-3 z-20" />
              ) : (
                <div className="absolute inset-x-3 top-3 z-30 flex items-start gap-2">
                  <CampusSearch className="min-w-0 flex-1" />
                  <CompassIndicator className="shrink-0" />
                </div>
              )}

              <MapToolbar
                className={cn('absolute right-3 top-[4.25rem] z-20', !isDesktop && sheetExpanded && 'hidden')}
                isFullscreen={isFullscreen}
                onToggleFullscreen={() => void toggle()}
                onHelp={() => openDialog('help')}
              />

              <div className={cn('pointer-events-none absolute left-3 right-16 z-20 flex flex-col items-start gap-2', isDesktop ? 'bottom-3' : 'bottom-[4.25rem]')}>
                {showMiniMap && !(sheetExpanded && !isDesktop) && <MiniMap className="pointer-events-auto w-36" />}
                {!(sheetExpanded && !isDesktop) && <MapLegend onAbout={() => openDialog('sources')} />}
              </div>
            </>
          )}

          {!isDesktop && (
            <MobileSheet
              expanded={sheetExpanded}
              onToggle={() => setSheetExpanded((value) => !value)}
              title={selectedPlace ? selectedPlace.name : `Daftar lokasi (${data.places.length})`}
            >
              {!selectedPlace && <CategoryFilter />}
              <div className={cn(!selectedPlace && 'mt-3')}>{panel}</div>
            </MobileSheet>
          )}
        </section>

        {dialog && (
          <MapDialog
            title={dialog === 'help' ? 'Petunjuk kontrol 3D' : dialog === 'plan' ? `Denah ${detailSpec?.label ?? ''} — asli & overlay rekonstruksi` : 'Sumber & akurasi data'}
            wide={dialog === 'plan'}
            onClose={() => openDialog(null)}
          >
            {dialog === 'help' ? <ControlsHelp /> : dialog === 'plan' ? <PlanDialogContent spec={detailSpec} /> : <DataSourcesPanel />}
          </MapDialog>
        )}
      </div>
    </CampusMapContext.Provider>
  )
}
