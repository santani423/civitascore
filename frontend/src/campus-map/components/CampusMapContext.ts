import { createContext, useContext } from 'react'
import type { Router } from '../lib/routing'
import type { ActiveUniversity, CampusDescriptor, CampusMapData, ModelManifest } from '../types'

export interface CampusMapContextValue {
  /** Universitas aktif (hasil resolusi tenant backend) pemilik peta ini. */
  university: ActiveUniversity
  campus: CampusDescriptor
  data: CampusMapData
  manifest: ModelManifest
  manifestProblem: string | null
  /** Rute jalan kaki di jaringan jalur kampus (dibuat sekali per data kampus). */
  router: Router
  /** Buka dialog Sumber & akurasi data (di dalam elemen peta, ikut fullscreen). */
  openSources: () => void
}

export const CampusMapContext = createContext<CampusMapContextValue | null>(null)

export function useCampusMap(): CampusMapContextValue {
  const value = useContext(CampusMapContext)
  if (!value) throw new Error('useCampusMap harus dipakai di dalam CampusMapContext.Provider')
  return value
}
