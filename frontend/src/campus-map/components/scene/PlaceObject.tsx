import { Suspense, useCallback, useRef, useState, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Vector3 } from 'three'
import { pickLodLevel } from '../../lib/modelTransform'
import type { SceneTheme } from '../../lib/sceneTheme'
import { useCampusMapStore } from '../../store/campusMapStore'
import type { CampusPlace, FloorInfo, ModelAsset, ModelLod, ModelManifest } from '../../types'
import { ErrorBoundary } from '../ErrorBoundary'
import { AreaPlace } from './AreaPlace'
import { GltfModel, type GltfModelProps } from './GltfPlaceModel'
import { PlaceholderBuilding, type DetailIsolation } from './PlaceholderBuilding'
import type { PlaceVisualState } from './types'

export interface PlaceObjectProps {
  place: CampusPlace
  origin: readonly [number, number]
  /** Titik tengah tempat di ruang adegan — acuan jarak kamera untuk LOD. */
  center: Vector3
  asset: ModelAsset | undefined
  decoders: ModelManifest['decoders']
  theme: SceneTheme
  state: PlaceVisualState
  floor: FloorInfo | null
  /** Lantai berdenah sedang tampil di tempat ini → isolasi memakai elevasi denah. */
  detail?: DetailIsolation | null
  shadows: boolean
  onModelLoaded: () => void
}

/**
 * Satu tempat di adegan. Urutan pilihan render:
 * 1. Model GLB dari manifest — `url` dimuat lebih dulu (progresif), lalu
 *    `lods` menurut jarak kamera, atau `detailUrl` saat gedung dipilih;
 *    selama level baru diunduh, model yang sudah ada tetap tampil,
 * 2. selama memuat / bila gagal → placeholder geometris dari footprint OSM
 *    (file level yang gagal → kembali ke model `url`),
 * 3. area datar untuk `kind: 'area'`.
 * Komponen interaksi (hover, klik, highlight) sama untuk ketiganya, jadi
 * mengganti placeholder dengan GLB tidak mengubah apa pun di luar file ini.
 */
export function PlaceObject({ place, origin, center, asset, decoders, theme, state, floor, detail = null, shadows, onModelLoaded }: PlaceObjectProps) {
  const reportModelError = useCampusMapStore((s) => s.reportModelError)
  const handleError = useCallback(
    (message: string) => reportModelError(place.id, message || 'File model tidak dapat dimuat.'),
    [place.id, reportModelError],
  )

  if (place.kind === 'area' && !asset) {
    return <AreaPlace place={place} theme={theme} state={state} receiveShadow={shadows} />
  }

  const placeholder = place.massing ? (
    <PlaceholderBuilding place={place} origin={origin} theme={theme} state={state} floor={floor} detail={detail} castShadow={shadows} />
  ) : null

  if (!asset) return placeholder

  const pending = place.massing ? (
    <PlaceholderBuilding place={place} origin={origin} theme={theme} state={state} floor={floor} castShadow={false} pending />
  ) : null

  const common: Omit<GltfModelProps, 'url' | 'fallback'> = {
    placeId: place.id,
    pickable: place.pickable,
    asset,
    decoders,
    theme,
    state,
    castShadow: shadows,
    onLoaded: onModelLoaded,
    onError: handleError,
  }
  const base = <GltfModel {...common} url={asset.url} fallback={placeholder} />
  // Level lain: selama diunduh / bila gagal, model dasar (`url`) yang tampil.
  const level = (url: string) =>
    url === asset.url ? (
      base
    ) : (
      <Suspense fallback={base}>
        <GltfModel {...common} url={url} fallback={base} />
      </Suspense>
    )

  let content: ReactNode = base
  if (state.selected && asset.detailUrl) content = level(asset.detailUrl)
  else if (asset.lods?.length) content = <LodSwitch lods={asset.lods} center={center} render={level} fallback={base} />

  return (
    // ErrorBoundary hanya jaring pengaman untuk error tak terduga; file yang gagal dimuat ditangani GltfModel.
    <ErrorBoundary fallback={placeholder} onError={(error) => handleError(error.message)}>
      <Suspense fallback={pending}>{content}</Suspense>
    </ErrorBoundary>
  )
}

/**
 * Pilih level LOD dari jarak kamera ke tempat. Dihitung di `useFrame`, jadi
 * hanya saat adegan memang dirender ulang (frameloop "demand"); state React
 * hanya berubah ketika levelnya berganti. Sebelum frame pertama → model dasar.
 */
function LodSwitch({
  lods,
  center,
  render,
  fallback,
}: {
  lods: readonly ModelLod[]
  center: Vector3
  render: (url: string) => ReactNode
  fallback: ReactNode
}) {
  const [level, setLevel] = useState<number | null>(null)
  const current = useRef<number | null>(null)
  useFrame(({ camera }) => {
    const next = pickLodLevel(lods, camera.position.distanceTo(center), current.current)
    if (next === current.current) return
    current.current = next
    setLevel(next)
  })
  const lod = level === null ? undefined : lods[Math.min(level, lods.length - 1)]
  return <>{lod ? render(lod.url) : fallback}</>
}
