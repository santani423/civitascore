import type { Material, Mesh, Object3D, Texture, WebGLRenderer } from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { ModelManifest } from '../types'
import { configureGltfLoader } from './gltfDecoders'

export type GltfResult = { ok: true; gltf: GLTF } | { ok: false; error: Error }

interface Entry {
  promise: Promise<GltfResult>
  settled: GltfResult | null
}

const entries = new Map<string, Entry>()

/**
 * Promise stabil per URL untuk React `use()`. Tidak pernah reject: kegagalan
 * (404, file rusak, decoder tidak tersedia) dikembalikan sebagai nilai,
 * sehingga gedung itu cukup kembali ke placeholder tanpa melempar error ke
 * React — root R3F melaporkan setiap error yang tertangkap ErrorBoundary
 * sebagai error global (`reportError`).
 */
export function loadGltf(url: string, decoders: ModelManifest['decoders'], gl: WebGLRenderer): Promise<GltfResult> {
  const existing = entries.get(url)
  if (existing) return existing.promise
  const loader = new GLTFLoader()
  configureGltfLoader(loader, decoders, gl)
  const entry: Entry = {
    settled: null,
    promise: loader.loadAsync(url).then(
      (gltf): GltfResult => (entry.settled = { ok: true, gltf }),
      (error: unknown): GltfResult => (entry.settled = { ok: false, error: error instanceof Error ? error : new Error(String(error)) }),
    ),
  }
  entries.set(url, entry)
  return entry.promise
}

export function materialsOf(mesh: Mesh): Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material]
}

/** Buang geometry, material, dan texture sebuah scene GLB. */
export function disposeObject(root: Object3D) {
  root.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    mesh.geometry?.dispose()
    for (const material of materialsOf(mesh)) {
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as Texture).isTexture) (value as Texture).dispose()
      }
      material.dispose()
    }
  })
}

/**
 * Dipanggil saat adegan peta dibongkar: model yang sudah selesai dibuang dari
 * memori (dan kegagalan dilupakan supaya kunjungan berikutnya mencoba lagi).
 * Unduhan yang masih berjalan dibiarkan — hasilnya dipakai ulang bila peta
 * dibuka kembali.
 */
export function releaseGltfCache() {
  for (const [url, entry] of entries) {
    if (!entry.settled) continue
    if (entry.settled.ok) disposeObject(entry.settled.gltf.scene)
    entries.delete(url)
  }
}
