import { apiClient } from '@/services/api'
import type { Paginated } from '@/integrasi/types'

export type Params = Record<string, string | number | boolean | undefined | null>

function clean(params?: Params): Record<string, string | number | boolean> | undefined {
  if (!params) return undefined

  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Record<string, string | number | boolean>
}

const url = (path: string) => `/integration/${path.replace(/^\//, '')}`

/** Klien `/integration/*` di atas apiClient staf (token, X-University-ID, normalisasi galat). */
export const integration = {
  async get<T>(path: string, params?: Params): Promise<T> {
    return (await apiClient.get<{ data: T }>(url(path), { params: clean(params) })).data.data
  },
  async list<T>(path: string, params?: Params): Promise<Paginated<T>> {
    const { data } = await apiClient.get<{ data: T[]; meta: Paginated<T>['meta'] }>(url(path), { params: clean(params) })

    return { data: data.data, meta: data.meta }
  },
  async post<T = unknown>(path: string, body?: unknown): Promise<{ data: T; message: string }> {
    const response = await apiClient.post<{ data: T; message: string }>(url(path), body)

    return { data: response.data.data, message: response.data.message }
  },
  async put<T = unknown>(path: string, body?: unknown): Promise<{ data: T; message: string }> {
    const response = await apiClient.put<{ data: T; message: string }>(url(path), body)

    return { data: response.data.data, message: response.data.message }
  },
}
