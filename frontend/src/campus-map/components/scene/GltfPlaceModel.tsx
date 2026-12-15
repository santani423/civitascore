import { use, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useThree } from '@react-three/fiber'
import { Color, type Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { loadGltf, materialsOf, type GltfResult } from '../../lib/gltfCache'
import { getModelEnvironment } from '../../lib/modelEnvironment'
import { assetTransform } from '../../lib/modelTransform'
import type { SceneTheme } from '../../lib/sceneTheme'
import type { ModelAsset, ModelManifest } from '../../types'
import type { PlaceVisualState } from './types'
import { usePickHandlers } from './usePickHandlers'

/** Tangguhkan (Suspense) sampai file selesai diunduh; hasilnya berhasil ATAU gagal, tidak pernah throw. */
function useCampusGltf(url: string, decoders: ModelManifest['decoders']): GltfResult {
  const gl = useThree((state) => state.gl)
  return use(loadGltf(url, decoders, gl))
}

/** Laporkan kegagalan muat sekali per hasil. */
function useFailureSignal(result: GltfResult, onError: ((message: string) => void) | undefined) {
  const callback = useRef(onError)
  useLayoutEffect(() => {
    callback.current = onError
  })
  useEffect(() => {
    if (!result.ok) callback.current?.(result.error.message || 'File model tidak dapat dimuat.')
  }, [result])
}

/** Panggil `onLoaded` sekali per hasil muat, walau callback-nya dibuat ulang tiap render. */
function useLoadedSignal(result: unknown, onLoaded: (() => void) | undefined) {
  const callback = useRef(onLoaded)
  useLayoutEffect(() => {
    callback.current = onLoaded
  })
  useEffect(() => {
    callback.current?.()
  }, [result])
}

interface HighlightSlot {
  material: MeshStandardMaterial
  emissive: Color
  emissiveIntensity: number
  opacity: number
  transparent: boolean
}

const prepared = new WeakMap<Object3D, HighlightSlot[]>()

const ENV_INTENSITY = 0.7

/** Sekali per scene: material di-clone (aman diubah untuk highlight), bayangan diatur, IBL dipasang ke material PBR. */
function prepareScene(root: Object3D, castShadow: boolean, environment: Texture): HighlightSlot[] {
  const existing = prepared.get(root)
  if (existing) return existing
  const slots: HighlightSlot[] = []
  root.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    const cloned = materialsOf(mesh).map((material) => material.clone())
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
    for (const material of cloned) {
      const standard = material as MeshStandardMaterial
      if ('envMap' in standard && !standard.envMap) {
        standard.envMap = environment
        standard.envMapIntensity = ENV_INTENSITY
      }
      if (!standard.emissive) continue
      slots.push({
        material: standard,
        emissive: standard.emissive.clone(),
        emissiveIntensity: standard.emissiveIntensity,
        opacity: standard.opacity,
        transparent: standard.transparent,
      })
    }
  })
  prepared.set(root, slots)
  return slots
}

export interface GltfModelProps {
  placeId: string
  pickable: boolean
  url: string
  asset: ModelAsset
  decoders: ModelManifest['decoders']
  theme: SceneTheme
  state: PlaceVisualState
  castShadow: boolean
  /** Ditampilkan bila file gagal dimuat (placeholder, atau model ringan untuk file detail). */
  fallback: ReactNode
  onLoaded?: () => void
  onError?: (message: string) => void
}

/** Satu file GLB untuk satu tempat. Ditangguhkan (Suspense) selama memuat; gagal → `fallback`. */
export function GltfModel({ url, decoders, fallback, onLoaded, onError, ...rest }: GltfModelProps) {
  const result = useCampusGltf(url, decoders)
  useFailureSignal(result, onError)
  if (!result.ok) return <>{fallback}</>
  return <LoadedGltfModel gltf={result.gltf} onLoaded={onLoaded} {...rest} />
}

function LoadedGltfModel({
  placeId,
  pickable,
  gltf,
  asset,
  theme,
  state,
  castShadow,
  onLoaded,
}: Omit<GltfModelProps, 'url' | 'decoders' | 'fallback' | 'onError'> & { gltf: GLTF }) {
  const handlers = usePickHandlers(placeId, pickable)
  const invalidate = useThree((s) => s.invalidate)
  const gl = useThree((s) => s.gl)
  const slots = useMemo(() => prepareScene(gltf.scene, castShadow, getModelEnvironment(gl)), [gltf.scene, castShadow, gl])

  useLayoutEffect(() => {
    const highlight = state.selected ? theme.accent : state.hovered ? theme.hover : null
    for (const slot of slots) {
      if (highlight) slot.material.emissive.set(highlight)
      else slot.material.emissive.copy(slot.emissive)
      slot.material.emissiveIntensity = highlight ? (state.selected ? 0.35 : 0.22) : slot.emissiveIntensity
      slot.material.transparent = state.dimmed || slot.transparent
      slot.material.opacity = state.dimmed ? 0.2 : slot.opacity
      slot.material.needsUpdate = true
    }
    invalidate()
  }, [slots, state.selected, state.hovered, state.dimmed, theme.accent, theme.hover, invalidate])

  useLoadedSignal(gltf, onLoaded)

  const transform = useMemo(() => assetTransform(asset), [asset])
  return (
    <group position={transform.position} rotation={transform.rotation} scale={transform.scale} {...handlers}>
      <primitive object={gltf.scene} />
    </group>
  )
}

export interface SiteLayerModelProps {
  url: string
  decoders: ModelManifest['decoders']
  receiveShadow: boolean
  onLoaded?: () => void
  onError?: (message: string) => void
}

/** Lapisan statis (terrain, landscape, parkir) dari manifest `site`. Gagal → lapisan prosedural tetap dipakai. */
export function SiteLayerModel({ url, decoders, receiveShadow, onLoaded, onError }: SiteLayerModelProps) {
  const result = useCampusGltf(url, decoders)
  useFailureSignal(result, onError)
  return result.ok ? <LoadedSiteLayer gltf={result.gltf} receiveShadow={receiveShadow} onLoaded={onLoaded} /> : null
}

function LoadedSiteLayer({ gltf, receiveShadow, onLoaded }: { gltf: GLTF; receiveShadow: boolean; onLoaded?: () => void }) {
  useMemo(() => {
    gltf.scene.traverse((object) => {
      const mesh = object as Mesh
      if (mesh.isMesh) mesh.receiveShadow = receiveShadow
    })
  }, [gltf.scene, receiveShadow])
  useLoadedSignal(gltf, onLoaded)
  return <primitive object={gltf.scene} />
}
