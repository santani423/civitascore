import { useCallback, useEffect, useState } from 'react'
import type { NormalizedApiError } from '@/services/api'
import { selectIsAuthenticated, useAuthStore } from '@/stores/authStore'
import { useTenantStore } from '@/stores/tenantStore'
import { campusMapService, type ManifestResult } from '../services/campusMapService'
import type { ActiveUniversity, CampusDescriptor, CampusMapData } from '../types'

export interface CampusMapBundle {
  university: ActiveUniversity
  campus: CampusDescriptor
  data: CampusMapData
  models: ManifestResult
}

export type CampusMapLoad =
  | { status: 'loading' }
  /** Universitas aktif tidak dapat ditentukan / pengguna bukan anggota / gagal memuat profil tenant. */
  | { status: 'tenant-error'; error: NormalizedApiError; access: ActiveUniversity['access'] }
  /** Universitas aktif belum punya peta kampus. */
  | { status: 'no-campus'; university: ActiveUniversity }
  | { status: 'error'; university: ActiveUniversity; campuses: CampusDescriptor[]; error: NormalizedApiError }
  | { status: 'ready'; university: ActiveUniversity; campuses: CampusDescriptor[]; bundle: CampusMapBundle }

function asError(error: unknown, fallback: string): NormalizedApiError {
  if (error && typeof error === 'object' && 'message' in error) {
    const { message, status } = error as { message: unknown; status?: unknown }
    return { status: typeof status === 'number' ? status : null, message: typeof message === 'string' && message ? message : fallback }
  }
  return { status: null, message: fallback }
}

/**
 * Universitas aktif → kampus yang tersedia → data + manifest kampus terpilih.
 * Universitas aktif = tenant sesi bila login, konteks publik bila tidak
 * (campusMapService.getActiveUniversity / getPublicUniversity) — halaman peta
 * tidak pernah mewajibkan login. `requestedCampusId` (dari URL) yang bukan
 * milik universitas aktif diabaikan; tidak pernah ada fallback ke kampus
 * universitas lain. Dimuat ulang saat Super Admin berganti tenant dan saat
 * status login berubah (mis. sesi kedaluwarsa → 401 → dibersihkan apiClient).
 */
export function useCampusMapData(requestedCampusId: string | null) {
  const authenticated = useAuthStore(selectIsAuthenticated)
  const tenantKey = useTenantStore((s) => (authenticated ? (s.selectedUniversity?.id ?? null) : null))
  const [state, setState] = useState<CampusMapLoad>({ status: 'loading' })
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false
    const commit = (next: CampusMapLoad) => {
      if (!cancelled) setState(next)
    }
    setState((current) => (current.status === 'loading' ? current : { status: 'loading' }))

    void (async () => {
      let university: ActiveUniversity
      try {
        university = authenticated ? await campusMapService.getActiveUniversity() : await campusMapService.getPublicUniversity()
      } catch (error) {
        commit({ status: 'tenant-error', error: asError(error, 'Universitas aktif tidak dapat ditentukan.'), access: authenticated ? 'session' : 'public' })
        return
      }

      let campuses: CampusDescriptor[]
      try {
        campuses = await campusMapService.listCampuses(university)
      } catch (error) {
        commit({ status: 'error', university, campuses: [], error: asError(error, 'Daftar peta kampus gagal dimuat.') })
        return
      }
      if (campuses.length === 0) {
        commit({ status: 'no-campus', university })
        return
      }

      const campus = campuses.find((item) => item.id === requestedCampusId) ?? campuses[0]
      try {
        const [data, models] = await Promise.all([campusMapService.getCampus(university, campus), campusMapService.getModelManifest(campus)])
        commit({ status: 'ready', university, campuses, bundle: { university, campus, data, models } })
      } catch (error) {
        commit({ status: 'error', university, campuses, error: asError(error, 'Data peta kampus gagal dimuat. Periksa koneksi lalu coba lagi.') })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [requestedCampusId, authenticated, tenantKey, reloadToken])

  const refetch = useCallback(() => setReloadToken((token) => token + 1), [])
  return { state, refetch }
}
