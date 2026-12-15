import type { WebGLRenderer } from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { ModelManifest } from '../types'

/*
 * Decoder GLB/glTF — semuanya dari origin aplikasi sendiri, tidak ada CDN:
 * - Meshopt: ter-bundle (tanpa worker).
 * - Draco & KTX2/Basis: three r187 menunjuk berkas decoder di paketnya lewat
 *   `new URL(..., import.meta.url)`, sehingga Vite menyalinnya ke `assets/`
 *   (±2,4 MB di disk, hanya diunduh bila ada model yang benar-benar memakai
 *   kompresi itu). `decoders.draco` / `decoders.ktx2` di manifest bersifat
 *   opsional untuk menimpa lokasi decoder.
 * Worker decoder baru dibuat saat dekode pertama.
 */

let dracoLoader: DRACOLoader | null = null
let ktx2Loader: KTX2Loader | null = null

const withSlash = (path: string) => (path.endsWith('/') ? path : `${path}/`)

export function configureGltfLoader(loader: GLTFLoader, decoders: ModelManifest['decoders'], gl: WebGLRenderer) {
  loader.setMeshoptDecoder(MeshoptDecoder)
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader()
    if (decoders?.draco) dracoLoader.setDecoderPath(withSlash(decoders.draco))
  }
  loader.setDRACOLoader(dracoLoader)
  if (!ktx2Loader) {
    ktx2Loader = new KTX2Loader().detectSupport(gl)
    if (decoders?.ktx2) ktx2Loader.setTranscoderPath(withSlash(decoders.ktx2))
  }
  loader.setKTX2Loader(ktx2Loader)
}

/** Lepas loader decoder (worker) saat halaman peta ditutup. */
export function disposeGltfDecoders() {
  dracoLoader?.dispose()
  ktx2Loader?.dispose()
  dracoLoader = null
  ktx2Loader = null
}
