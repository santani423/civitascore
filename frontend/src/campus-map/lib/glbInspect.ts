/**
 * Pemeriksa berkas GLB (glTF 2.0 biner) tanpa three.js: membaca header &
 * chunk JSON saja, untuk alat kelola peta. Tidak memvalidasi seluruh
 * spesifikasi — gunakan glTF-Validator resmi untuk pemeriksaan lengkap.
 */

export interface GlbReport {
  byteLength: number
  version: number
  generator: string | null
  copyright: string | null
  meshes: number
  primitives: number
  materials: number
  textures: number
  images: number
  /** Total byte gambar yang tertanam di buffer biner. */
  imageBytes: number
  /** Perkiraan jumlah segitiga (indeks/3, atau posisi/3 bila tanpa indeks). */
  triangles: number
  nodes: number
  extensionsUsed: string[]
  extensionsRequired: string[]
  compression: { draco: boolean; meshopt: boolean; ktx2: boolean; quantized: boolean }
  /** Batas POSITION dari accessor (ruang mesh, tanpa transformasi node) — perkiraan kasar. */
  accessorBounds: { min: [number, number, number]; max: [number, number, number] } | null
  warnings: string[]
}

interface GltfJson {
  asset?: { version?: string; generator?: string; copyright?: string }
  meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number>; indices?: number; mode?: number }> }>
  materials?: unknown[]
  textures?: unknown[]
  images?: Array<{ bufferView?: number; mimeType?: string; uri?: string }>
  accessors?: Array<{ count?: number; min?: number[]; max?: number[] }>
  bufferViews?: Array<{ byteLength?: number }>
  nodes?: unknown[]
  extensionsUsed?: string[]
  extensionsRequired?: string[]
}

const MAGIC = 0x46546c67
const CHUNK_JSON = 0x4e4f534a

/** Batas saran untuk peta web (lihat docs/campus-map/INVENTARIS-ASET-3D.md §Anggaran). */
export const GLB_BUDGET = { overviewBytes: 5 * 1024 * 1024, detailBytes: 15 * 1024 * 1024, triangles: 300_000 }

export function inspectGlb(buffer: ArrayBuffer): GlbReport {
  const view = new DataView(buffer)
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== MAGIC) throw new Error('Bukan berkas GLB (header "glTF" tidak ditemukan).')
  const version = view.getUint32(4, true)
  if (version !== 2) throw new Error(`Versi glTF ${version} tidak didukung (harus 2).`)
  const jsonLength = view.getUint32(12, true)
  if (view.getUint32(16, true) !== CHUNK_JSON) throw new Error('Chunk pertama GLB bukan JSON.')
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength))) as GltfJson

  const extensionsUsed = json.extensionsUsed ?? []
  const extensionsRequired = json.extensionsRequired ?? []
  const accessors = json.accessors ?? []
  let primitives = 0
  let triangles = 0
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      primitives += 1
      const mode = primitive.mode ?? 4
      const position = primitive.attributes?.POSITION !== undefined ? accessors[primitive.attributes.POSITION] : undefined
      const indices = primitive.indices !== undefined ? accessors[primitive.indices] : undefined
      const count = indices?.count ?? position?.count ?? 0
      if (mode === 4) triangles += Math.floor(count / 3)
      else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2)
      if (position?.min?.length === 3 && position.max?.length === 3) {
        for (let axis = 0; axis < 3; axis++) {
          min[axis] = Math.min(min[axis], position.min[axis])
          max[axis] = Math.max(max[axis], position.max[axis])
        }
      }
    }
  }

  const images = json.images ?? []
  const imageBytes = images.reduce((total, image) => total + (image.bufferView !== undefined ? (json.bufferViews?.[image.bufferView]?.byteLength ?? 0) : 0), 0)
  const compression = {
    draco: extensionsUsed.includes('KHR_draco_mesh_compression'),
    meshopt: extensionsUsed.includes('EXT_meshopt_compression'),
    ktx2: extensionsUsed.includes('KHR_texture_basisu'),
    quantized: extensionsUsed.includes('KHR_mesh_quantization'),
  }

  const warnings: string[] = []
  if (!compression.draco && !compression.meshopt) warnings.push('Geometri belum dikompresi (Draco/Meshopt).')
  if (images.length > 0 && !compression.ktx2) warnings.push('Tekstur belum KTX2/Basis — memori GPU lebih besar dari perlu.')
  if (buffer.byteLength > GLB_BUDGET.detailBytes) warnings.push(`Ukuran ${formatBytes(buffer.byteLength)} melebihi anggaran model detail (${formatBytes(GLB_BUDGET.detailBytes)}).`)
  else if (buffer.byteLength > GLB_BUDGET.overviewBytes) warnings.push(`Ukuran ${formatBytes(buffer.byteLength)} melebihi anggaran model ringan (${formatBytes(GLB_BUDGET.overviewBytes)}) — cocok sebagai detailUrl/LOD0 saja.`)
  if (triangles > GLB_BUDGET.triangles) warnings.push(`${triangles.toLocaleString('id-ID')} segitiga — di atas anggaran ${GLB_BUDGET.triangles.toLocaleString('id-ID')}; siapkan LOD.`)
  if (images.some((image) => image.uri && !image.uri.startsWith('data:'))) warnings.push('Ada gambar eksternal (uri) — GLB sebaiknya mandiri.')
  if (!json.asset?.copyright) warnings.push('asset.copyright kosong — cantumkan pembuat/lisensi model.')

  return {
    byteLength: buffer.byteLength,
    version,
    generator: json.asset?.generator ?? null,
    copyright: json.asset?.copyright ?? null,
    meshes: json.meshes?.length ?? 0,
    primitives,
    materials: json.materials?.length ?? 0,
    textures: json.textures?.length ?? 0,
    images: images.length,
    imageBytes,
    triangles,
    nodes: json.nodes?.length ?? 0,
    extensionsUsed,
    extensionsRequired,
    compression,
    accessorBounds: Number.isFinite(min[0]) ? { min, max } : null,
    warnings,
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`
}
