/**
 * Rute Integration Center (integrasi sistem pendidikan nasional —
 * app/Modules/Integration, docs/integrasi). Semua panggilan ke PDDikti/SISTER
 * dilakukan backend; halaman ini tidak pernah menerima rahasia/token.
 */
export const INTEGRASI = {
  dashboard: '/integrasi',
  provider: '/integrasi/provider/:code',
  references: '/integrasi/provider/:code/referensi',
  mappings: '/integrasi/mapping',
  mapping: '/integrasi/mapping/:id',
  batches: '/integrasi/sinkronisasi',
  batch: '/integrasi/sinkronisasi/:id',
  record: '/integrasi/record/:id',
  approvals: '/integrasi/persetujuan',
  errors: '/integrasi/galat',
  reconciliation: '/integrasi/rekonsiliasi',
  logs: '/integrasi/log',
  audit: '/integrasi/audit',
} as const

export function to(path: string, params: Record<string, string>): string {
  return Object.entries(params).reduce((acc, [key, value]) => acc.replace(`:${key}`, encodeURIComponent(value)), path)
}
