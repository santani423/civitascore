/**
 * Pustaka material PBR lantai berdenah. Tekstur CC0 lokal di
 * public/campus-map/textures (sumber & lisensi: docs/campus-map/ASET-CC0-LANTAI-4.md).
 *
 * UV dari pembangun geometri bersatuan METER, jadi `repeat` = 1 / ukuran fisik
 * satu ulangan tekstur. Tampilan material = lapisan visual saja; status bukti
 * tiap material dicatat di MATERIAL_BASIS (ditampilkan inspektur ruang).
 */
import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  type Material,
  type Texture,
} from 'three'
import type { SurfaceKey } from '../building/archGeometry'
import { publicAsset } from '../building/registry'
import type { QualitySettings } from './qualityPresets'

type TextureSet = 'tiles139' | 'tiles110' | 'concrete034' | 'paintedplaster017' | 'bricks051' | 'clay005' | 'wood049'

/** Ukuran fisik satu ulangan tekstur (m): [u, v]. */
const TEXTURE_SIZE: Record<TextureSet, [number, number]> = {
  tiles139: [3.6, 3.6], // 6 × 6 keramik ±60 cm
  tiles110: [3.6, 3.6],
  concrete034: [3, 1.5],
  paintedplaster017: [2.4, 1.2],
  bricks051: [1.6, 1.6],
  clay005: [2, 2],
  wood049: [1, 1],
}

/** Tint linear lantai (rata-rata tekstur Tiles139 = 0,457/0,353/0,255; Tiles110 = 0,394/0,320/0,231). */
const FLOOR_CREAM_TINT = [1.225, 1.418, 1.57] as const
const FLOOR_NEUTRAL_TINT = [1.32, 1.56, 1.99] as const
const PLASTER_TINT = [1.52, 1.5, 1.58] as const
const COLUMN_TINT = [1.47, 1.45, 1.52] as const

export interface MaterialLibrary {
  materials: Record<SurfaceKey, Material>
  /** Rumah boneka: lantai di atas lantai terpilih (tembus pandang, tanpa tekstur) supaya lantai terpilih terlihat. */
  ghost: Material
  /** 0 = siang, 1 = malam — dipanggil setiap frame transisi. */
  setNight: (t: number) => void
  setEnvironment: (texture: Texture | null, intensity: number) => void
  dispose: () => void
}

export function createMaterialLibrary(settings: QualitySettings, maxAnisotropy: number, onTextureLoaded: () => void): MaterialLibrary {
  const loader = new TextureLoader()
  const textures: Texture[] = []
  const anisotropy = Math.max(1, Math.min(settings.anisotropy, maxAnisotropy))

  const shared = new Map<string, Texture>()
  // Satu tekstur per (set, jenis) — dipakai bersama oleh material bertekstur sama (satu unggahan GPU).
  const load = (set: TextureSet, kind: 'color' | 'normal' | 'roughness') => {
    const key = `${set}/${kind}`
    const existing = shared.get(key)
    if (existing) return existing
    const texture = loader.load(publicAsset(`campus-map/textures/${set}/${kind}.webp`), onTextureLoaded)
    texture.wrapS = RepeatWrapping
    texture.wrapT = RepeatWrapping
    const [u, v] = TEXTURE_SIZE[set]
    texture.repeat.set(1 / u, 1 / v)
    texture.anisotropy = anisotropy
    if (kind === 'color') texture.colorSpace = SRGBColorSpace
    textures.push(texture)
    shared.set(key, texture)
    return texture
  }

  const textured = (
    set: TextureSet,
    params: { color?: string; tint?: readonly [number, number, number]; roughness?: number; normalScale?: number; metalness?: number } = {},
  ) => {
    const material = new MeshStandardMaterial({
      map: load(set, 'color'),
      color: params.color ?? '#ffffff',
      roughness: params.roughness ?? 1,
      metalness: params.metalness ?? 0,
    })
    // Pengali warna linear (boleh > 1): menetralkan rona tekstur CC0 ke warna sasaran.
    if (params.tint) material.color.setRGB(params.tint[0], params.tint[1], params.tint[2])
    if (settings.detailMaps) {
      material.normalMap = load(set, 'normal')
      material.normalScale = new Vector2(params.normalScale ?? 1, params.normalScale ?? 1)
      material.roughnessMap = load(set, 'roughness')
    }
    return material
  }

  const plain = (color: string, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness })

  const lightMaterial = () =>
    new MeshStandardMaterial({ color: '#f6f4ef', emissive: new Color('#fff2de'), emissiveIntensity: 0.9, roughness: 0.4 })

  const glass = new MeshPhysicalMaterial({
    color: '#1f2b33',
    roughness: 0.06,
    metalness: 0.1,
    transparent: true,
    opacity: 0.5,
    side: DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.6,
    emissive: new Color('#ffcf8a'),
    emissiveIntensity: 0,
  })

  const unknownZone = new MeshStandardMaterial({
    map: hatchTexture(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    roughness: 1,
  })
  if (unknownZone.map) textures.push(unknownZone.map)

  const materials: Record<SurfaceKey, Material> = {
    // Plester: rata-rata linear tekstur ±0,51 → cat putih S13 ±0,78.
    plaster: textured('paintedplaster017', { tint: PLASTER_TINT, normalScale: 0.35 }),
    column: textured('paintedplaster017', { tint: COLUMN_TINT, normalScale: 0.35 }),
    brick: textured('bricks051', { color: '#f1d7c8', normalScale: 0.8 }),
    facade: textured('clay005', { color: '#e9b394', normalScale: 0.6 }),
    wallTop: plain('#3a3e44', 0.9),
    parapet: textured('concrete034', { color: '#f4f2ec', normalScale: 0.3 }),
    slabEdge: textured('concrete034', { color: '#f4f2ec', normalScale: 0.3 }),
    slabTop: textured('concrete034', { color: '#d8d4cc', normalScale: 0.4 }),
    slabBottom: textured('concrete034', { color: '#c9c6c0', normalScale: 0.4 }),
    slabSoffit: textured('concrete034', { color: '#c9c6c0', normalScale: 0.4 }),
    unknownWall: plain('#9aa1a8', 0.8),
    // Rata-rata linear tekstur → sasaran: krem (S13) 0,56/0,50/0,40; netral 0,52/0,50/0,46.
    // Tanpa ini rona merah muda tekstur menjadi oranye pekat di bawah lampu malam.
    floorCream: textured('tiles139', { tint: FLOOR_CREAM_TINT, roughness: 0.9, normalScale: 0.6 }),
    floorNeutral: textured('tiles110', { tint: FLOOR_NEUTRAL_TINT, roughness: 0.9, normalScale: 0.6 }),
    floorStair: textured('concrete034', { color: '#bdb9b1', normalScale: 0.5 }),
    floorLift: plain('#3b3f45', 0.45, 0.6),
    stair: textured('concrete034', { color: '#d6d2ca', normalScale: 0.5 }),
    glass,
    frame: plain('#1c1d20', 0.45, 0.6),
    railing: plain('#17181a', 0.5, 0.6),
    door: textured('wood049', { color: '#d9b48f', roughness: 0.8, normalScale: 0.5 }),
    furniture: plain('#e4e0d8', 0.6),
    chair: new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }),
    ceilingExposed: textured('concrete034', { color: '#b9b7b2', normalScale: 0.6 }),
    ceilingPlain: plain('#f1f0ec', 0.95),
    sprinkler: plain('#b3261e', 0.45, 0.2),
    lightLinear: lightMaterial(),
    lightPanel: lightMaterial(),
    unknownZone,
  }

  const ghost = new MeshStandardMaterial({ color: '#dde3ea', roughness: 1, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false })

  const envTargets = [...Object.values(materials), ghost].filter((material): material is MeshStandardMaterial => material instanceof MeshStandardMaterial)

  return {
    materials,
    ghost,
    setNight: (t) => {
      // Lampu plafon menyala siang (redup) maupun malam (terang, memicu bloom).
      for (const key of ['lightLinear', 'lightPanel'] as const) {
        ;(materials[key] as MeshStandardMaterial).emissiveIntensity = 0.9 + t * 5.5
      }
      // Malam: kaca sedikit berpendar hangat (interior menyala).
      glass.emissiveIntensity = t * 0.18
      glass.opacity = 0.5 - t * 0.12
    },
    setEnvironment: (texture, intensity) => {
      for (const material of envTargets) {
        if (material.envMap !== texture) {
          material.envMap = texture
          material.needsUpdate = true
        }
        material.envMapIntensity = material === glass ? intensity * 1.6 : intensity
      }
    },
    dispose: () => {
      for (const material of Object.values(materials)) material.dispose()
      ghost.dispose()
      for (const texture of textures) texture.dispose()
    },
  }
}

/** Arsir diagonal netral untuk area yang maknanya UNKNOWN (void/zona arsir). */
function hatchTexture(): Texture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = 'rgba(120,128,138,0.25)'
    context.fillRect(0, 0, size, size)
    context.strokeStyle = 'rgba(70,76,86,0.9)'
    context.lineWidth = 5
    for (let offset = -size; offset <= size; offset += 16) {
      context.beginPath()
      context.moveTo(offset, size)
      context.lineTo(offset + size, 0)
      context.stroke()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.repeat.set(1 / 0.8, 1 / 0.8)
  texture.colorSpace = SRGBColorSpace
  return texture
}
