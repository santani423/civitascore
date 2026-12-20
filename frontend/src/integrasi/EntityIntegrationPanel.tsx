import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { DataTable } from '@/components/ui/DataTable'
import { usePermission } from '@/hooks/usePermission'
import { integration } from '@/integrasi/api'
import { StatusBadge } from '@/integrasi/components'
import { IP } from '@/integrasi/permissions'
import { INTEGRASI, to } from '@/integrasi/routes'
import type { ExternalRef } from '@/integrasi/types'
import { useLoad } from '@/pmb/components/useLoad'
import { dateTime } from '@/pmb/lib/format'

interface EntityStatus {
  references: ExternalRef[]
  recent_records: Array<{ id: string; provider_code: string; environment: string; external_entity: string; status: string; status_label: string; last_error_message: string | null; updated_at: string | null }>
}

/**
 * Status integrasi nasional sebuah data (baca saja). Sengaja tanpa tombol
 * sinkronisasi: pengiriman hanya lewat batch di Integration Center (validasi,
 * persetujuan, audit). Tidak tampil tanpa izin integration_sync.read.
 */
export function EntityIntegrationPanel({ entity, id }: { entity: string; id: string }) {
  const allowed = usePermission(IP.SYNC_READ)

  return allowed ? <Panel entity={entity} id={id} /> : null
}

function Panel({ entity, id }: { entity: string; id: string }) {
  const { data, error } = useLoad(() => integration.get<EntityStatus>('entity-status', { entity, id }), [entity, id])

  if (error || !data) return null

  return (
    <Card title="Integrasi Nasional" description="Status pelaporan ke sistem nasional (PDDikti/SISTER). Pengiriman dikelola di Integration Center." noPadding
      actions={<Link className="text-sm text-primary" to={INTEGRASI.dashboard}>Integration Center →</Link>}>
      <DataTable
        data={data.references}
        rowKey={(r) => r.id}
        emptyMessage="Belum tertaut ke provider nasional."
        columns={[
          { header: 'Provider', cell: (r) => <span className="font-mono text-xs">{r.provider_code} · {r.environment}</span> },
          { header: 'ID eksternal', cell: (r) => <><span className="font-mono text-xs">{r.external_id}</span><span className="block text-xs text-ink-tertiary">{r.external_entity}</span></> },
          { header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
          { header: 'Sinkron terakhir', cell: (r) => <span className="text-xs">{dateTime(r.last_synced_at)}</span> },
        ]}
      />
      {data.recent_records.length > 0 && (
        <ul className="space-y-1 border-t border-border p-4 text-sm">
          {data.recent_records.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <StatusBadge status={r.status} label={r.status_label} />
              <Link className="text-primary" to={to(INTEGRASI.record, { id: r.id })}>{r.provider_code} · {r.external_entity}</Link>
              <span className="text-xs text-ink-tertiary">{dateTime(r.updated_at)}</span>
              {r.last_error_message && <span className="text-xs text-danger">{r.last_error_message}</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
