import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { RenderQuality } from '../../lib/device'
import type { LabelRegistry } from '../../lib/labelRegistry'
import type { Router } from '../../lib/routing'
import { trackLoadingProgress } from '../../lib/loadingProgress'
import { boundsCenter, boundsOf } from '../../lib/geometry'
import { extrudeFootprint, placeBounds, placeBoundsFromBox, type PlaceBounds } from '../../lib/sceneGeometry'
import { SCENE_THEMES, type SceneTheme } from '../../lib/sceneTheme'
import { useDisposable } from '../../hooks/useDisposable'
import { isCategoryActive, useCampusMapStore } from '../../store/campusMapStore'
import type { CampusMapData, ModelManifest, SiteGeometry, SiteLayerAsset } from '../../types'
import { ErrorBoundary } from '../ErrorBoundary'
import { CameraRig } from './CameraRig'
import { releaseGltfCache } from '../../lib/gltfCache'
import { disposeGltfDecoders } from '../../lib/gltfDecoders'
import { disposeModelEnvironment } from '../../lib/modelEnvironment'
import { SiteLayerModel } from './GltfPlaceModel'
import { LabelProjector } from './LabelProjector'
import { PlaceObject } from './PlaceObject'
import { RoomMarker } from './RoomMarker'
import { RouteLayer } from './RouteLayer'
import { SiteGround } from './SiteGround'
import { usePickHandlers } from './usePickHandlers'
import { Vegetation } from './Vegetation'
import { DayNightDriver } from '../../render/dayNight'
import { useQualitySettings, useSelectedDetail } from '../../building/hooks'
import { DetailedFloorLayer } from './DetailedFloorLayer'
import { SceneLights } from './SceneLights'
import { IllustrativeLamps } from './IllustrativeLamps'

export interface CampusSceneProps {
  data: CampusMapData
  manifest: ModelManifest
  router: Router
  theme: 'light' | 'dark'
  quality: RenderQuality
  /** Label DOM di atas kanvas yang posisinya diproyeksikan dari kamera. */
  labels: LabelRegistry
  onContextLost: () => void
}

/**
 * Kanvas WebGL 3D Campus Map. Dimuat lazy (chunk terpisah berisi three.js),
 * dirender hanya saat ada perubahan (`frameloop="demand"`).
 */
export default function CampusScene({ data, manifest, router, theme, quality, labels, onContextLost }: CampusSceneProps) {
  const palette = SCENE_THEMES[theme]
  const illustrativeLights = useCampusMapStore((s) => s.illustrativeLights)
  const settings = useQualitySettings(quality)
  const lampLimit = Math.min(settings.outdoorLamps, quality.tier === 'low' ? 80 : quality.tier === 'medium' ? 160 : 400)
  const [modelVersion, setModelVersion] = useState(0)
  const [loadedLayers, setLoadedLayers] = useState<string[]>([])
  const bumpModels = useCallback(() => setModelVersion((version) => version + 1), [])

  const bounds = useMemo(() => {
    const map = new Map<string, PlaceBounds>()
    for (const place of data.places) {
      const modelBox = manifest.places[place.id]?.bounds
      const box = modelBox
        ? placeBoundsFromBox(modelBox.min, modelBox.max)
        : placeBounds(
            place.parts.map((part) => part.footprint),
            place.massing?.height ?? 0,
          )
      if (box) map.set(place.id, box)
    }
    return map
  }, [data.places, manifest.places])

  const overview = useMemo(() => {
    const box = boundsOf(data.site.boundary)
    const [x, y] = boundsCenter(box)
    return { center: new Vector3(x, 0, -y), radius: Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 }
  }, [data.site.boundary])

  const hidden = useMemo(
    () => manifest.site.filter((layer) => loadedLayers.includes(layer.id)).flatMap((layer) => layer.replaces ?? []),
    [manifest.site, loadedLayers],
  )

  // Model GLB & worker decoder (Draco/KTX2) dilepas saat halaman peta ditutup.
  useEffect(() => {
    useCampusMapStore.getState().setSceneStatus('loading')
    return () => {
      releaseGltfCache()
      disposeGltfDecoders()
      disposeModelEnvironment()
    }
  }, [])

  return (
    <Canvas
      frameloop="demand"
      dpr={quality.dpr}
      shadows={quality.shadows ? 'percentage' : false}
      camera={{ fov: 32, near: 3, far: 7000, position: [700, 650, 700] }}
      gl={{ antialias: quality.antialias, powerPreference: 'high-performance', alpha: false }}
      className="!absolute inset-0"
      style={{ touchAction: 'none' }}
      onCreated={(state) => {
        const { gl } = state
        // Hanya dev: akses adegan untuk uji e2e/QA visual (renderer.info, objek per nama). Dibuang saat build.
        if (import.meta.env.DEV) (window as unknown as { __campusMapScene?: typeof state }).__campusMapScene = state
        gl.domElement.addEventListener('webglcontextlost', (event) => {
          event.preventDefault()
          onContextLost()
        })
      }}
      onPointerMissed={() => useCampusMapStore.getState().hover(null, null)}
    >
      <color attach="background" args={[palette.background]} />
      <fog attach="fog" args={[palette.background, 1700, 3800]} />
      <DayNightDriver theme={theme} reducedMotion={quality.reducedMotion} />
      <SceneLights palette={palette} quality={quality} />

      <SiteGround site={data.site} theme={palette} hide={hidden} />
      {!hidden.includes('vegetation') && (
        <Vegetation
          points={data.site.vegetation.points}
          limit={quality.vegetation}
          color={palette.shrub}
          trunkColor={palette.trunk}
          castShadow={quality.shadows}
        />
      )}
      {!hidden.includes('context-buildings') && <ContextBuildings site={data.site} theme={palette} shadows={quality.shadows} />}
      {illustrativeLights && <IllustrativeLamps data={data} limit={lampLimit} />}

      <SiteLayers
        layers={manifest.site}
        decoders={manifest.decoders}
        shadows={quality.shadows}
        onLoaded={(id) => {
          setLoadedLayers((current) => (current.includes(id) ? current : [...current, id]))
          bumpModels()
        }}
      />

      <Places data={data} manifest={manifest} bounds={bounds} theme={palette} shadows={quality.shadows} onModelLoaded={bumpModels} />
      <DetailedFloorLayer quality={quality} places={data.places} onBuilt={bumpModels} />

      <RouteLayer router={router} theme={palette} />
      <RoomMarker places={data.places} theme={palette} />

      <LabelProjector registry={labels} bounds={bounds} />
      <CameraRig bounds={bounds} overview={overview} reducedMotion={quality.reducedMotion} />
      {quality.shadows && <ShadowBaker version={modelVersion} />}
      <ProgressReporter />
      <AdaptivePixelRatio range={quality.dpr} />
      <ReadySignal />
    </Canvas>
  )
}

function Places({
  data,
  manifest,
  bounds,
  theme,
  shadows,
  onModelLoaded,
}: {
  data: CampusMapData
  manifest: ModelManifest
  bounds: Map<string, PlaceBounds>
  theme: SceneTheme
  shadows: boolean
  onModelLoaded: () => void
}) {
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const hoveredId = useCampusMapStore((s) => s.hoveredId)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const categories = useCampusMapStore((s) => s.categories)
  const detailMode = useCampusMapStore((s) => s.detailMode)
  const isolatedRoomId = useCampusMapStore((s) => s.isolatedRoomId)
  const detailSpec = useSelectedDetail()

  return (
    <>
      {data.places.map((place) => {
        const box = bounds.get(place.id)
        if (!box) return null
        const selected = place.id === selectedId
        const floor = selected && selectedFloorId ? (place.levels.find((level) => level.id === selectedFloorId) ?? null) : null
        return (
          <PlaceObject
            key={place.id}
            place={place}
            origin={box.ground}
            center={box.center}
            asset={manifest.places[place.id]}
            decoders={manifest.decoders}
            theme={theme}
            state={{ selected, hovered: place.id === hoveredId, dimmed: !selected && !isCategoryActive(categories, place.category) }}
            floor={floor}
            detail={
              detailSpec && detailSpec.placeId === place.id
                ? {
                    // Dollhouse (Potongan): massa disembunyikan seluruhnya — semua lantai tampil bertumpuk.
                    base: detailMode === 'cutaway' ? 0 : detailSpec.sceneElevation.value - 0.25,
                    top: detailSpec.sceneElevation.value + detailSpec.assumptions.ceilingHeight.value,
                    hideAbove: detailMode !== 'overview' || isolatedRoomId !== null,
                  }
                : null
            }
            shadows={shadows}
            onModelLoaded={onModelLoaded}
          />
        )
      })}
    </>
  )
}

function ContextBuildings({ site, theme, shadows }: { site: SiteGeometry; theme: SceneTheme; shadows: boolean }) {
  return (
    <>
      {site.contextBuildings.map((building) => (
        <ContextBuilding key={building.id} id={building.id} footprint={building.footprint} height={building.height} theme={theme} shadows={shadows} />
      ))}
    </>
  )
}

function ContextBuilding({
  id,
  footprint,
  height,
  theme,
  shadows,
}: {
  id: string
  footprint: SiteGeometry['contextBuildings'][number]['footprint']
  height: number
  theme: SceneTheme
  shadows: boolean
}) {
  // Tidak bisa dipilih (bukan bagian direktori), tetapi tooltip menjelaskan apa itu.
  const handlers = usePickHandlers(`context:${id}`, false)
  const geometry = useDisposable(() => extrudeFootprint(footprint, height), [footprint, height])
  return (
    <mesh geometry={geometry} castShadow={shadows} receiveShadow {...handlers}>
      <meshStandardMaterial color={theme.context} roughness={0.95} />
    </mesh>
  )
}

function SiteLayers({
  layers,
  decoders,
  shadows,
  onLoaded,
}: {
  layers: SiteLayerAsset[]
  decoders: ModelManifest['decoders']
  shadows: boolean
  onLoaded: (id: string) => void
}) {
  const reportModelError = useCampusMapStore((s) => s.reportModelError)
  return (
    <>
      {layers.map((layer) => (
        <ErrorBoundary key={layer.id} fallback={null} onError={(error) => reportModelError(`site:${layer.id}`, error.message)}>
          <Suspense fallback={null}>
            <SiteLayerModel
              url={layer.url}
              decoders={decoders}
              receiveShadow={shadows}
              onLoaded={() => onLoaded(layer.id)}
              onError={(message) => reportModelError(`site:${layer.id}`, message)}
            />
          </Suspense>
        </ErrorBoundary>
      ))}
    </>
  )
}

/**
 * Adegan statis → peta bayangan cukup dirender sekali, lalu hanya saat
 * isi adegan berubah (model selesai dimuat, isolasi lantai).
 */
function ShadowBaker({ version }: { version: number }) {
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const categories = useCampusMapStore((s) => s.categories)
  const detailMode = useCampusMapStore((s) => s.detailMode)
  const qualityPreset = useCampusMapStore((s) => s.qualityPreset)
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    invalidate()
  }, [gl, invalidate, version, selectedFloorId, selectedId, categories, detailMode, qualityPreset])
  return null
}

/**
 * DPR adaptif. Hanya rangkaian frame beruntun (kamera bergerak/animasi) yang
 * diukur — dengan frameloop "demand" jeda antar-frame saat diam bukan tanda
 * GPU lambat (karena itu PerformanceMonitor drei tidak dipakai). Rata-rata
 * > 28 ms/frame → DPR turun 0,25; < 18 ms → naik, dalam rentang tier perangkat.
 */
function AdaptivePixelRatio({ range }: { range: [number, number] }) {
  const setDpr = useThree((state) => state.setDpr)
  const sample = useRef({ last: 0, total: 0, count: 0, dpr: Math.min(window.devicePixelRatio || 1, range[1]) })
  useFrame(() => {
    const now = performance.now()
    const current = sample.current
    const delta = now - current.last
    current.last = now
    if (delta > 100) {
      current.total = 0
      current.count = 0
      return
    }
    current.total += delta
    current.count += 1
    if (current.count < 40) return
    const average = current.total / current.count
    current.total = 0
    current.count = 0
    const ceiling = Math.min(window.devicePixelRatio || 1, range[1])
    const next = average > 28 ? Math.max(range[0], current.dpr - 0.25) : average < 18 ? Math.min(ceiling, current.dpr + 0.25) : current.dpr
    if (next === current.dpr) return
    current.dpr = next
    setDpr(next)
  })
  return null
}

function ReadySignal() {
  const done = useRef(false)
  useFrame(() => {
    if (done.current) return
    done.current = true
    useCampusMapStore.getState().setSceneStatus('ready')
  })
  return null
}

/** Progres unduhan GLB → store, supaya overlay DOM tidak perlu meng-import three.js. */
function ProgressReporter() {
  useEffect(() => trackLoadingProgress((loading) => useCampusMapStore.getState().setLoading(loading)), [])
  return null
}
