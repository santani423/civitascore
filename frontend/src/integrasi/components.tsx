import { useEffect, useState, type ReactNode } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Badge, type BadgeVariant } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable'
import { Input } from '@/components/ui/Input'
import { ListPagination } from '@/components/ui/ListPagination'
import { PageHeader } from '@/components/ui/PageHeader'
import { Select } from '@/components/ui/Select'
import { ROUTES } from '@/constants/routes'
import { integration, type Params } from '@/integrasi/api'
import { INTEGRASI } from '@/integrasi/routes'
import type { Option, Paginated } from '@/integrasi/types'
import { describeError } from '@/pmb/components/useAction'
import type { NormalizedApiError } from '@/services/api'

export { Can } from '@/keu/components'

/** Kerangka halaman Integration Center (breadcrumb Dashboard › Integrasi Nasional › ...). */
export function IntPage({ title, description, actions, children, trail = [] }: { title: string; description?: string; actions?: ReactNode; children: ReactNode; trail?: Array<{ label: string; path?: string }> }) {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={title} description={description} actions={actions} breadcrumb={[{ label: 'Dashboard', path: ROUTES.dashboard }, { label: 'Integrasi Nasional', path: INTEGRASI.dashboard }, ...trail]} />
      {children}
    </div>
  )
}

const VARIANTS: Record<string, BadgeVariant> = {
  // Sinkronisasi
  SYNCED: 'success', ACCEPTED: 'info', VALIDATED: 'info', APPROVED: 'info', QUEUED: 'info', SENT: 'info', LOCAL_DRAFT: 'neutral',
  PENDING_APPROVAL: 'warning', RETRY_WAIT: 'warning', CONFLICT: 'warning', NEEDS_MANUAL_REVIEW: 'warning',
  REJECTED: 'danger', FAILED_AUTH: 'danger', FAILED_VALIDATION: 'danger', CANCELLED: 'neutral',
  // Koneksi
  SANDBOX_CONNECTED: 'success', PRODUCTION_CONNECTED: 'success', CONFIGURED: 'info', NOT_CONFIGURED: 'neutral', ACCESS_PENDING: 'warning',
  AUTH_FAILED: 'danger', NETWORK_ERROR: 'danger', SYNC_ERROR: 'danger', HEALTH_UNKNOWN: 'warning',
  // Akses
  ACCESS_GRANTED: 'success', RESEARCH_REQUIRED: 'warning', PORTAL_ONLY: 'neutral', NOT_SUPPORTED: 'neutral',
  // Kapabilitas & lainnya
  DOCUMENTED: 'success', NEEDS_VERIFICATION: 'warning',
  active: 'success', draft: 'warning', retired: 'neutral', rotated: 'neutral', revoked: 'danger', stale: 'warning', conflict: 'danger',
  success: 'success', failure: 'danger', provider_error: 'danger',
}

export function StatusBadge({ status, label }: { status: string | null | undefined; label?: string | null }) {
  return <Badge variant={(status && VARIANTS[status]) || 'neutral'}>{label ?? status?.replace(/_/g, ' ') ?? '—'}</Badge>
}

/** Penanda environment; mock & sandbox ditandai jelas agar tidak disangka koneksi resmi. */
export function EnvBadge({ environment, mock = false }: { environment: string; mock?: boolean }) {
  if (mock) return <Badge variant="info">MOCK</Badge>

  return <Badge variant={environment === 'production' ? 'danger' : 'primary'}>{environment === 'production' ? 'PRODUCTION' : 'SANDBOX'}</Badge>
}

/** Tampilan kunci–nilai ringkas (payload tersamar, ringkasan respons). */
export function KeyValues({ data, empty = '—' }: { data: Record<string, unknown> | null | undefined; empty?: string }) {
  const entries = Object.entries(data ?? {})
  if (entries.length === 0) return <p className="text-sm text-ink-tertiary">{empty}</p>

  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[minmax(0,220px)_1fr]">
      {entries.map(([key, value]) => (
        <div key={key} className="contents">
          <dt className="font-mono text-xs text-ink-secondary">{key}</dt>
          <dd className="break-all text-ink-primary">{typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '—')}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ErrorList({ errors }: { errors: Record<string, string[]> | null | undefined }) {
  const entries = Object.entries(errors ?? {})
  if (entries.length === 0) return null

  return (
    <ul className="list-disc space-y-0.5 pl-5 text-sm text-danger">
      {entries.map(([field, messages]) => <li key={field}><span className="font-mono text-xs">{field}</span>: {messages.join(' ')}</li>)}
    </ul>
  )
}

export interface IntFilter {
  name: string
  label: string
  options?: Option[]
}

/** Daftar berpaginasi `/integration/*` dengan filter datar (pola KeuList). */
export function IntList<T>({ path, columns, rowKey, filters = [], search = false, baseParams, emptyMessage = 'Belum ada data.', itemLabel = 'data', reloadKey = 0 }: {
  path: string
  columns: DataTableColumn<T>[]
  rowKey: (row: T) => string
  filters?: IntFilter[]
  search?: boolean
  baseParams?: Params
  emptyMessage?: string
  itemLabel?: string
  reloadKey?: number
}) {
  const [page, setPage] = useState(1)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [applied, setApplied] = useState<Record<string, string>>({})
  const [result, setResult] = useState<Paginated<T> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const baseKey = JSON.stringify(baseParams ?? {})

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    integration.list<T>(path, { ...(baseParams ?? {}), ...applied, page })
      .then((r) => !cancelled && setResult(r))
      .catch((err: NormalizedApiError) => !cancelled && setError(describeError(err)))
      .finally(() => !cancelled && setLoading(false))

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, page, applied, reloadKey, baseKey])

  const apply = () => {
    setPage(1)
    setApplied(Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== '')))
  }

  return (
    <Card noPadding>
      {(filters.length > 0 || search) && (
        <div className="flex flex-wrap items-end gap-3 border-b border-border p-3">
          {search && <Input label="Cari" value={draft.search ?? ''} onChange={(e) => setDraft({ ...draft, search: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && apply()} />}
          {filters.map((filter) => filter.options ? (
            <Select key={filter.name} label={filter.label} options={filter.options} placeholder="Semua" value={draft[filter.name] ?? ''} onChange={(e) => setDraft({ ...draft, [filter.name]: e.target.value })} />
          ) : (
            <Input key={filter.name} label={filter.label} value={draft[filter.name] ?? ''} onChange={(e) => setDraft({ ...draft, [filter.name]: e.target.value })} />
          ))}
          <Button variant="outline" onClick={apply}>Terapkan</Button>
        </div>
      )}
      {error ? <Alert variant="danger" className="m-4">{error}</Alert> : <DataTable columns={columns} data={result?.data ?? []} rowKey={rowKey} emptyMessage={loading ? 'Memuat...' : emptyMessage} />}
      <ListPagination meta={result?.meta ?? null} page={page} onPageChange={setPage} itemLabel={itemLabel} />
    </Card>
  )
}
