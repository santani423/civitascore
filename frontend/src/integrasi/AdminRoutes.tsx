import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { INTEGRASI } from '@/integrasi/routes'

const named = <T extends Record<string, unknown>>(loader: () => Promise<T>, name: keyof T) =>
  lazy(() => loader().then((m) => ({ default: m[name] as ComponentType })))

const providers = () => import('@/integrasi/pages/ProviderPages')
const mappings = () => import('@/integrasi/pages/MappingPages')
const sync = () => import('@/integrasi/pages/SyncPages')
const ops = () => import('@/integrasi/pages/OpsPages')

const pages = {
  DashboardPage: named(providers, 'IntegrationDashboardPage'),
  ProviderPage: named(providers, 'ProviderDetailPage'),
  ReferencesPage: named(mappings, 'ReferenceDataPage'),
  MappingsPage: named(mappings, 'MappingsPage'),
  MappingPage: named(mappings, 'MappingDetailPage'),
  BatchesPage: named(sync, 'BatchesPage'),
  BatchPage: named(sync, 'BatchDetailPage'),
  RecordPage: named(sync, 'RecordDetailPage'),
  ApprovalsPage: named(sync, 'ApprovalsPage'),
  ErrorsPage: named(sync, 'ErrorsPage'),
  ReconciliationPage: named(ops, 'ReconciliationPage'),
  LogsPage: named(ops, 'LogsPage'),
  AuditPage: named(ops, 'AuditPage'),
}

function S({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className="text-sm text-ink-secondary">Memuat...</p>}>{children}</Suspense>
}

const el = (Page: ComponentType) => <S><Page /></S>

/** Rute Integration Center di dalam DashboardLayout (izin per rute dari adminNav.ts & nav.ts). */
export const INTEGRASI_ROUTES: Array<{ path: string; element: ReactNode }> = [
  { path: INTEGRASI.dashboard, element: el(pages.DashboardPage) },
  { path: INTEGRASI.provider, element: el(pages.ProviderPage) },
  { path: INTEGRASI.references, element: el(pages.ReferencesPage) },
  { path: INTEGRASI.mappings, element: el(pages.MappingsPage) },
  { path: INTEGRASI.mapping, element: el(pages.MappingPage) },
  { path: INTEGRASI.batches, element: el(pages.BatchesPage) },
  { path: INTEGRASI.batch, element: el(pages.BatchPage) },
  { path: INTEGRASI.record, element: el(pages.RecordPage) },
  { path: INTEGRASI.approvals, element: el(pages.ApprovalsPage) },
  { path: INTEGRASI.errors, element: el(pages.ErrorsPage) },
  { path: INTEGRASI.reconciliation, element: el(pages.ReconciliationPage) },
  { path: INTEGRASI.logs, element: el(pages.LogsPage) },
  { path: INTEGRASI.audit, element: el(pages.AuditPage) },
]
