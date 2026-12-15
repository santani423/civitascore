import { z } from 'zod'
import type { SiteInfo } from '@/pmb/api/public'
import { resolveCampusCode } from '@/pmb/lib/tenant'
import { apiClient, type NormalizedApiError } from '@/services/api'
import { API_BASE_URL } from '@/services/apiBase'
import type { ApiSuccessResponse } from '@/types/api'
import type { University } from '@/types/tenancy'
import { localCampusesFor, normalizeUniversityCode } from '../data/registry'
import type { ActiveUniversity, CampusDescriptor, CampusMapData, ModelAsset, ModelManifest } from '../types'

/**
 * Satu-satunya pintu data 3D Campus Map.
 *
 * Alur: universitas aktif → daftar kampus milik universitas itu → data
 * kampus + manifest model. Tidak ada kampus bawaan: universitas tanpa
 * konfigurasi peta mendapat daftar kosong.
 *
 * Universitas aktif:
 * - pengguna login: GET /tenant/profile (ResolveUniversityMiddleware +
 *   EnsureUniversityAccessMiddleware, termasuk Tenant Switcher Super Admin);
 * - pengunjung tanpa login: konteks publik yang sudah ada — GET
 *   /pmb/public/site dengan X-University-Code dari resolveCampusCode()
 *   (`?kampus=KODE` → kode tersimpan → VITE_PMB_UNIVERSITY_CODE → domain,
 *   lihat ResolvePublicTenant). Tanpa token; 400 = universitas tidak dikenal.
 *
 * Sumber data peta:
 * - `local` (default): data kurasi di src/campus-map/data/ (registry.ts) —
 *   seluruhnya bersumber publik (OSM dan sumber resmi yang dicantumkan).
 * - `api`: pengguna login → GET /campus-maps dan /campus-maps/{id};
 *   pengunjung → GET /public/campus-maps dan /public/campus-maps/{id}
 *   (read-only, hanya entri berstatus publik). Backend wajib memfilter per
 *   tenant (lihat docs/campus-map/RANCANGAN-BACKEND.md). Aktifkan dengan
 *   VITE_CAMPUS_MAP_SOURCE=api.
 *
 * Apa pun sumbernya, data yang kembali dicocokkan lagi dengan universitas
 * aktif sebelum ditampilkan (pertahanan berlapis).
 */

export const CAMPUS_MAP_SOURCE: 'local' | 'api' = import.meta.env.VITE_CAMPUS_MAP_SOURCE === 'api' ? 'api' : 'local'

const confidenceSchema = z.enum(['VERIFIED', 'OBSERVED', 'ESTIMATED', 'UNKNOWN'])
const vec3Schema = z.tuple([z.number(), z.number(), z.number()])

const modelAssetSchema = z.object({
  url: z.string().min(1),
  lods: z
    .array(z.object({ url: z.string().min(1), maxDistance: z.number().positive().optional() }))
    .min(1)
    .optional(),
  detailUrl: z.string().min(1).optional(),
  name: z.string().optional(),
  category: z.string().optional(),
  version: z.string().min(1).optional(),
  position: vec3Schema.optional(),
  rotation: vec3Schema.optional(),
  rotationDeg: z.number().optional(),
  scale: z.union([z.number().positive(), z.tuple([z.number().positive(), z.number().positive(), z.number().positive()])]).optional(),
  bounds: z.object({ min: vec3Schema, max: vec3Schema }).optional(),
  confidence: confidenceSchema.optional(),
  sources: z
    .array(
      z.object({
        title: z.string().min(1),
        url: z.string().optional(),
        author: z.string().optional(),
        license: z.string().optional(),
        capturedAt: z.string().optional(),
      }),
    )
    .optional(),
  note: z.string().optional(),
})

const manifestSchema = z.object({
  version: z.literal(1),
  campusId: z.string(),
  universityCode: z.string().optional(),
  decoders: z.object({ draco: z.string().min(1).optional(), ktx2: z.string().min(1).optional() }).optional(),
  places: z.record(z.string(), modelAssetSchema).default({}),
  site: z
    .array(
      z.object({
        id: z.string(),
        url: z.string().min(1),
        replaces: z.array(z.enum(['ground', 'paths', 'vegetation', 'context-buildings'])).optional(),
      }),
    )
    .default([]),
})

const campusDescriptorSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  universityCode: z.string().min(1),
  manifestPath: z.string().min(1),
})

export interface ManifestResult {
  manifest: ModelManifest
  /** Pesan untuk ditampilkan bila manifest ada tetapi tidak valid. */
  problem: string | null
}

function emptyManifest(campusId: string): ModelManifest {
  return { version: 1, campusId, places: {}, site: [] }
}

/** URL relatif di manifest dihitung dari lokasi manifest; `version` ditambahkan sebagai `?v=` (cache busting). */
function resolveUrl(url: string, base: string, version?: string): string {
  const resolved = new URL(url, base)
  if (version) resolved.searchParams.set('v', version)
  return resolved.href
}

function normalizeError(error: unknown, fallback: string): NormalizedApiError {
  if (error && typeof error === 'object' && 'message' in error && 'status' in error) return error as NormalizedApiError
  return { status: null, message: fallback }
}

function sameUniversity(a: string, b: string): boolean {
  return normalizeUniversityCode(a) === normalizeUniversityCode(b)
}

function resolveAsset(asset: z.infer<typeof modelAssetSchema>, base: string): ModelAsset {
  const { version } = asset
  return {
    ...asset,
    url: resolveUrl(asset.url, base, version),
    detailUrl: asset.detailUrl && resolveUrl(asset.detailUrl, base, version),
    lods: asset.lods?.map((lod) => ({ ...lod, url: resolveUrl(lod.url, base, version) })),
  }
}

const mismatch = (): NormalizedApiError => ({ status: 403, message: 'Data peta tidak sesuai dengan universitas yang sedang aktif.' })

const PUBLIC_TIMEOUT_MS = 15_000

/**
 * GET publik tanpa token (fetch biasa, bukan apiClient: tidak ada header
 * Authorization / X-University-ID sesi). Tenant dari X-University-Code, sama
 * seperti website PMB dan berita landing (lib/pmbNews.ts).
 */
async function publicGet<T>(path: string): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const code = resolveCampusCode()
  if (code) headers['X-University-Code'] = code

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), PUBLIC_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { headers, signal: controller.signal, credentials: 'omit' })
  } catch {
    throw { status: null, message: 'Server tidak dapat dihubungi. Periksa koneksi lalu coba lagi.' } satisfies NormalizedApiError
  } finally {
    window.clearTimeout(timer)
  }
  const body = (await response.json().catch(() => null)) as { data?: T; message?: string } | null
  if (!response.ok) {
    throw { status: response.status, message: body?.message || 'Terjadi kesalahan. Silakan coba lagi.' } satisfies NormalizedApiError
  }
  return body?.data as T
}

export const campusMapService = {
  /** Universitas aktif. 400 = belum ada universitas (mis. Super Admin tanpa Tenant Switcher), 403 = bukan anggota. */
  async getActiveUniversity(): Promise<ActiveUniversity> {
    const response = await apiClient.get<ApiSuccessResponse<University>>('/tenant/profile')
    const university = response.data.data
    if (!university?.id || !university.code) {
      throw { status: null, message: 'Profil universitas tidak lengkap.' } satisfies NormalizedApiError
    }
    return { id: university.id, code: university.code, name: university.name, shortName: university.short_name, access: 'session' }
  },

  /**
   * Universitas untuk pengunjung tanpa login, dari konteks publik yang sudah ada
   * (endpoint identitas website PMB). Hanya identitas publik yang dipakai.
   * 400 = universitas tidak dapat ditentukan / tidak aktif — tidak ada fallback.
   */
  async getPublicUniversity(): Promise<ActiveUniversity> {
    const site = await publicGet<Pick<SiteInfo, 'university'> | undefined>('/pmb/public/site')
    const university = site?.university
    if (!university?.id || !university.code || !university.name) {
      throw { status: null, message: 'Identitas universitas tidak lengkap.' } satisfies NormalizedApiError
    }
    return { id: university.id, code: university.code, name: university.name, shortName: university.short_name, access: 'public' }
  },

  /** Kampus yang punya peta untuk universitas ini (bisa kosong). */
  async listCampuses(university: ActiveUniversity): Promise<CampusDescriptor[]> {
    if (CAMPUS_MAP_SOURCE === 'api') {
      const raw =
        university.access === 'public'
          ? await publicGet<unknown>('/public/campus-maps')
          : (await apiClient.get<ApiSuccessResponse<unknown>>('/campus-maps')).data.data
      const parsed = z.array(campusDescriptorSchema).safeParse(raw)
      if (!parsed.success) throw { status: null, message: 'Daftar peta kampus dari server tidak valid.' } satisfies NormalizedApiError
      // Backend sudah memfilter per tenant; entri universitas lain tetap dibuang di sini.
      return parsed.data.filter((campus) => sameUniversity(campus.universityCode, university.code))
    }
    return localCampusesFor(university.code).map(({ id, name, universityCode, manifestPath }) => ({ id, name, universityCode, manifestPath }))
  },

  async getCampus(university: ActiveUniversity, campus: CampusDescriptor): Promise<CampusMapData> {
    if (!sameUniversity(campus.universityCode, university.code)) throw mismatch()

    let data: CampusMapData
    if (CAMPUS_MAP_SOURCE === 'api') {
      const path = `/campus-maps/${encodeURIComponent(campus.id)}`
      data =
        university.access === 'public'
          ? await publicGet<CampusMapData>(`/public${path}`)
          : (await apiClient.get<ApiSuccessResponse<CampusMapData>>(path)).data.data
      if (!data?.campus || !Array.isArray(data.places) || !data.site) {
        throw { status: null, message: 'Data peta kampus dari server tidak lengkap.' } satisfies NormalizedApiError
      }
    } else {
      const entry = localCampusesFor(university.code).find((item) => item.id === campus.id)
      if (!entry) throw { status: 404, message: 'Peta 3D untuk kampus ini belum tersedia.' } satisfies NormalizedApiError
      try {
        data = await entry.load()
      } catch (error) {
        throw normalizeError(error, 'Data peta kampus gagal dimuat. Periksa koneksi lalu coba lagi.')
      }
    }

    if (data.campus.id !== campus.id || !sameUniversity(data.campus.universityCode, university.code)) throw mismatch()
    return data
  },

  async getModelManifest(campus: CampusDescriptor): Promise<ManifestResult> {
    const manifestUrl = new URL(campus.manifestPath, new URL(import.meta.env.BASE_URL, window.location.origin)).href

    let raw: unknown
    try {
      const response = await fetch(manifestUrl, { cache: 'no-cache' })
      // Tidak ada manifest = belum ada model GLB; seluruh gedung memakai placeholder.
      if (!response.ok) return { manifest: emptyManifest(campus.id), problem: null }
      raw = await response.json()
    } catch {
      return { manifest: emptyManifest(campus.id), problem: null }
    }

    const parsed = manifestSchema.safeParse(raw)
    if (!parsed.success) {
      console.warn('[campus-map] manifest.json tidak valid:', parsed.error.issues)
      return { manifest: emptyManifest(campus.id), problem: 'Manifest model 3D tidak valid — seluruh gedung ditampilkan sebagai placeholder.' }
    }

    const { decoders, places, site, campusId, universityCode } = parsed.data
    if (campusId !== campus.id || (universityCode && !sameUniversity(universityCode, campus.universityCode))) {
      console.warn('[campus-map] manifest.json untuk kampus lain:', { campusId, universityCode })
      return { manifest: emptyManifest(campus.id), problem: 'Manifest model 3D bukan untuk kampus ini — model tidak dimuat.' }
    }

    return {
      manifest: {
        version: 1,
        campusId,
        universityCode,
        decoders: decoders && {
          draco: decoders.draco && resolveUrl(decoders.draco, manifestUrl),
          ktx2: decoders.ktx2 && resolveUrl(decoders.ktx2, manifestUrl),
        },
        places: Object.fromEntries(Object.entries(places).map(([placeId, asset]) => [placeId, resolveAsset(asset, manifestUrl)])),
        site: site.map((layer) => ({ ...layer, url: resolveUrl(layer.url, manifestUrl) })),
      },
      problem: null,
    }
  },
}
