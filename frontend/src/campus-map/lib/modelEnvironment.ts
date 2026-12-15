import { PMREMGenerator, type Texture, type WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Peta lingkungan (IBL) untuk material PBR model GLB asli: tanpa ini logam
 * & kaca tampak hitam/datar. Dibuat sekali per renderer dari RoomEnvironment
 * (prosedural, tanpa unduhan HDR) dan HANYA dipasang ke material GLB —
 * placeholder & tanah tetap memakai pencahayaan biasa.
 */
let cached: { renderer: WebGLRenderer; texture: Texture } | null = null

export function getModelEnvironment(renderer: WebGLRenderer): Texture {
  if (cached?.renderer === renderer) return cached.texture
  disposeModelEnvironment()
  const generator = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const texture = generator.fromScene(room, 0.04).texture
  room.dispose()
  generator.dispose()
  cached = { renderer, texture }
  return texture
}

export function disposeModelEnvironment() {
  cached?.texture.dispose()
  cached = null
}
