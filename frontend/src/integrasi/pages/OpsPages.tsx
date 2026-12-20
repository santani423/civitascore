import { useState } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { integration } from '@/integrasi/api'
import { Can, IntList, IntPage, KeyValues, StatusBadge } from '@/integrasi/components'
import { ENTITY_LABELS, entityLabel, logColumns } from '@/integrasi/lib'
import { IP } from '@/integrasi/permissions'
import type { AuditEvent, CallLog, ExternalRef, Option, Overview, Reconciliation } from '@/integrasi/types'
import { Feedback, useAction } from '@/pmb/components/useAction'
import { useLoad } from '@/pmb/components/useLoad'
import { dateTime } from '@/pmb/lib/format'

const ENTITY_OPTIONS: Option[] = Object.entries(ENTITY_LABELS).map(([value, label]) => ({ value, label }))
const REF_STATUS: Option[] = [
  { value: 'active', label: 'Aktif (cocok)' },
  { value: 'stale', label: 'Usang (data kampus berubah)' },
]

function useProviderOptions(): Option[] {
  const { data } = useLoad(() => integration.get<Overview>('overview'))

  return (data?.providers ?? []).filter((p) => p.has_adapter).map((p) => ({ value: p.code, label: p.name }))
}

/** Rekonsiliasi: bandingkan data kampus dengan payload terakhir yang tersinkron, tanpa menimpa data. */
export function ReconciliationPage() {
  const providers = useProviderOptions()
  const action = useAction()
  const [provider, setProvider] = useState('')
  const [entity, setEntity] = useState('')
  const [result, setResult] = useState<Reconciliation | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const run = () => void action.run(async () => {
    const response = await integration.post<Reconciliation>(`providers/${provider}/reconcile`, { internal_entity: entity || null })
    setResult(response.data)
    setReloadKey((k) => k + 1)

    return response
  }, (r) => r.message)

  return (
    <IntPage title="Rekonsiliasi" description="Menghitung ulang payload dari data kampus dan membandingkannya dengan payload yang terakhir tersinkron. Perbedaan ditandai “stale” untuk ditinjau — tidak ada data kampus maupun data provider yang ditimpa otomatis." trail={[{ label: 'Rekonsiliasi' }]}>
      <Can permission={IP.SYNC_UPDATE}>
        <Card title="Jalankan rekonsiliasi">
          <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-3">
            <Select label="Provider" options={providers} placeholder="Pilih provider" value={provider} onChange={(e) => setProvider(e.target.value)} />
            <Select label="Entitas (opsional)" options={ENTITY_OPTIONS} placeholder="Semua entitas" value={entity} onChange={(e) => setEntity(e.target.value)} />
            <div><Button disabled={!provider || action.busy} onClick={run}>Jalankan</Button></div>
          </div>
          <div className="mt-3"><Feedback state={action} /></div>
          {result && (
            <div className="mt-4 space-y-3">
              {result.remote_verification === 'not_performed' && <Alert variant="info">Verifikasi data di sisi provider belum dilakukan (memerlukan operasi baca terverifikasi). Hasil ini membandingkan data kampus dengan catatan sinkronisasi lokal.</Alert>}
              <KeyValues data={{
                'Diperiksa': result.checked,
                'Cocok': result.in_sync,
                'Usang (perlu ditinjau)': result.stale,
                'Data kampus sudah tidak ada': result.orphan,
                'Kembali cocok': result.restored,
                'Tanpa mapping aktif': result.skipped_no_mapping,
                'Diterima tanpa ID (belum terverifikasi)': result.accepted_unverified,
                'Perlu tinjauan manual': result.needs_review,
                'Gagal': result.failed,
                'Menunggu retry': result.retry_wait,
                'Environment': result.environment,
                'Waktu': dateTime(result.ran_at),
              }} />
            </div>
          )}
        </Card>
      </Can>

      <IntList<ExternalRef>
        path="external-references"
        rowKey={(r) => r.id}
        itemLabel="referensi"
        reloadKey={reloadKey}
        filters={[{ name: 'provider_code', label: 'Provider', options: providers }, { name: 'internal_entity', label: 'Entitas', options: ENTITY_OPTIONS }, { name: 'status', label: 'Status', options: REF_STATUS }]}
        emptyMessage="Belum ada referensi eksternal (record yang terverifikasi tersinkron)."
        columns={[
          { header: 'Provider', cell: (r) => <span className="font-mono text-xs">{r.provider_code} · {r.environment}</span> },
          { header: 'Entitas', cell: (r) => <>{entityLabel(r.internal_entity)}<span className="block font-mono text-xs text-ink-tertiary">{r.internal_id}</span></> },
          { header: 'ID eksternal', cell: (r) => <><span className="font-mono text-xs">{r.external_id}</span><span className="block text-xs text-ink-tertiary">{r.external_entity}</span></> },
          { header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
          { header: 'Catatan', cell: (r) => <span className="text-xs text-ink-secondary">{r.note ?? '—'}</span> },
          { header: 'Sinkron terakhir', cell: (r) => <span className="text-xs">{dateTime(r.last_synced_at)}</span> },
        ]}
      />
    </IntPage>
  )
}

/** Log panggilan API provider (tersanitasi). */
export function LogsPage() {
  const providers = useProviderOptions()

  return (
    <IntPage title="Log API" description="Setiap panggilan ke provider dicatat dengan correlation ID, durasi, dan hasil. Ringkasan request/response disanitasi: token, password, dan data pribadi tidak pernah disimpan." trail={[{ label: 'Log API' }]}>
      <IntList<CallLog>
        path="logs"
        rowKey={(l) => l.id}
        itemLabel="log"
        filters={[{ name: 'provider_code', label: 'Provider', options: providers }, { name: 'outcome', label: 'Hasil', options: [{ value: 'success', label: 'Sukses' }, { value: 'failure', label: 'Gagal' }] }, { name: 'correlation_id', label: 'Correlation ID' }]}
        columns={[{ header: 'Provider', cell: (l: CallLog) => <span className="font-mono text-xs">{l.provider_code} · {l.environment}</span> }, ...logColumns()]}
        emptyMessage="Belum ada panggilan API."
      />
    </IntPage>
  )
}

/** Jejak audit Integration Center (konfigurasi, kredensial, mapping, persetujuan, retry). */
export function AuditPage() {
  const providers = useProviderOptions()

  return (
    <IntPage title="Audit integrasi" description="Siapa mengubah konfigurasi, menyimpan/mencabut kredensial, mengaktifkan mapping, menyetujui batch, atau mengirim ulang record. Konteks audit tidak memuat rahasia." trail={[{ label: 'Audit' }]}>
      <IntList<AuditEvent>
        path="audit"
        rowKey={(e) => e.id}
        itemLabel="kejadian"
        filters={[{ name: 'provider_code', label: 'Provider', options: providers }, { name: 'event', label: 'Kejadian (awalan)' }]}
        columns={[
          { header: 'Waktu', cell: (e) => <span className="text-xs">{dateTime(e.created_at)}</span> },
          { header: 'Kejadian', cell: (e) => <span className="font-mono text-xs">{e.event}</span> },
          { header: 'Provider', cell: (e) => <span className="font-mono text-xs">{e.provider_code ?? '—'}</span> },
          { header: 'Pelaku', cell: (e) => <>{e.actor ?? 'sistem'}<span className="block text-xs text-ink-tertiary">{e.ip_address ?? ''}</span></> },
          { header: 'Konteks', cell: (e) => <KeyValues data={e.context} /> },
        ]}
        emptyMessage="Belum ada kejadian."
      />
    </IntPage>
  )
}
