import { Network } from 'lucide-react'
import type { NavItem } from '@/types/navigation'
import { INTEGRASI } from '@/integrasi/routes'
import { INTEGRATION_READ, IP } from '@/integrasi/permissions'

/** Menu Integrasi Nasional — izin tiap item = gate baca endpoint utama halamannya (Routes/api.php). */
export const INTEGRASI_NAV_ITEM: NavItem = {
  label: 'Integrasi Nasional',
  path: INTEGRASI.dashboard,
  icon: Network,
  children: [
    { label: 'Integration Center', path: INTEGRASI.dashboard, permission: INTEGRATION_READ },
    { label: 'Data Mapping Center', path: INTEGRASI.mappings, permission: IP.MAPPINGS_READ },
    { label: 'Sinkronisasi', path: INTEGRASI.batches, permission: IP.SYNC_READ },
    { label: 'Antrean Persetujuan', path: INTEGRASI.approvals, permission: IP.SYNC_APPROVE },
    { label: 'Galat & Retry', path: INTEGRASI.errors, permission: IP.SYNC_READ },
    { label: 'Rekonsiliasi', path: INTEGRASI.reconciliation, permission: IP.SYNC_READ },
    { label: 'Log Teknis', path: INTEGRASI.logs, permission: IP.SYNC_READ },
    { label: 'Audit Integrasi', path: INTEGRASI.audit, permission: IP.AUDIT_READ },
  ],
}

/** Rute detail mewarisi izin baca halaman induknya. */
export const INTEGRASI_DETAIL_ROUTE_PERMISSIONS: Record<string, string | string[]> = {
  [INTEGRASI.provider]: IP.PROVIDERS_READ,
  [INTEGRASI.references]: IP.MAPPINGS_READ,
  [INTEGRASI.mapping]: IP.MAPPINGS_READ,
  [INTEGRASI.batch]: IP.SYNC_READ,
  [INTEGRASI.record]: IP.SYNC_READ,
}
