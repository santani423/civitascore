import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { DataTable } from '@/components/ui/DataTable'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { usePermission } from '@/hooks/usePermission'
import { integration } from '@/integrasi/api'
import { Can, EnvBadge, ErrorList, IntList, IntPage, KeyValues, StatusBadge } from '@/integrasi/components'
import { entityLabel, filterPayload, logColumns } from '@/integrasi/lib'
import { EntityFilters } from '@/integrasi/pages/filters'
import { IP } from '@/integrasi/permissions'
import { INTEGRASI, to } from '@/integrasi/routes'
import type { Batch, CallLog, EntityCatalog, MappingSummary, Option, Overview, Paginated, SyncRecord } from '@/integrasi/types'
import { Feedback, describeError, useAction } from '@/pmb/components/useAction'
import { useLoad } from '@/pmb/components/useLoad'
import { dateTime } from '@/pmb/lib/format'

const FAILURE_OPTIONS: Option[] = ['RETRY_WAIT', 'NEEDS_MANUAL_REVIEW', 'CONFLICT', 'REJECTED', 'FAILED_AUTH', 'FAILED_VALIDATION'].map((v) => ({ value: v, label: v.replace(/_/g, ' ') }))

function useSyncStatusOptions(): Option[] {
  const { data } = useLoad(() => integration.get<Overview>('overview'))

  return data?.enums.sync_status ?? []
}

function batchColumns() {
  return [
    { header: 'Batch', cell: (b: Batch) => <Link className="text-primary" to={to(INTEGRASI.batch, { id: b.id })}>{entityLabel(b.internal_entity)} → <span className="font-mono text-xs">{b.external_entity}</span><span className="block text-xs text-ink-tertiary">{b.provider_name} · mapping v{b.mapping_version}</span></Link> },
    { header: 'Env', cell: (b: Batch) => <EnvBadge environment={b.environment} mock={b.provider_code === 'mock'} /> },
    { header: 'Status', cell: (b: Batch) => <StatusBadge status={b.status} label={b.status_label} /> },
    { header: 'Record', cell: (b: Batch) => <span className="text-xs">{b.total_records} total · {b.valid_records} valid · {b.invalid_records} tidak valid · {b.skipped_records} dilewati</span> },
    { header: 'Hasil', cell: (b: Batch) => <span className="text-xs">{b.synced_records} sinkron · {b.failed_records} gagal</span> },
    { header: 'Dibuat', cell: (b: Batch) => <span className="text-xs">{b.created_by ?? 'sistem'}<span className="block text-ink-tertiary">{dateTime(b.created_at)}</span></span> },
  ]
}

/** Daftar batch sinkronisasi + pembuatan batch dari mapping aktif. */
export function BatchesPage() {
  const statuses = useSyncStatusOptions()
  const [creating, setCreating] = useState(false)

  return (
    <IntPage
      title="Sinkronisasi"
      description="Setiap pengiriman ke provider berjalan sebagai batch: validasi → persetujuan (untuk operasi tulis) → antrean → adapter → verifikasi ID eksternal. Tidak ada tombol sinkron langsung di halaman modul."
      trail={[{ label: 'Sinkronisasi' }]}
      actions={<Can permission={IP.SYNC_CREATE}><Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Batch baru</Button></Can>}
    >
      <IntList<Batch> path="batches" rowKey={(b) => b.id} itemLabel="batch" filters={[{ name: 'status', label: 'Status', options: statuses }]} columns={batchColumns()} emptyMessage="Belum ada batch." />
      <CreateBatchModal open={creating} onClose={() => setCreating(false)} />
    </IntPage>
  )
}

function CreateBatchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const action = useAction()
  const mappings = useLoad(() => (open ? integration.list<MappingSummary>('mappings', { status: 'active', per_page: 100 }) : Promise.resolve(null as Paginated<MappingSummary> | null)), [open])
  const catalog = useLoad(() => (open ? integration.get<EntityCatalog>('entities') : Promise.resolve(null)), [open])
  const [mappingId, setMappingId] = useState('')
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [submit, setSubmit] = useState(true)

  const mapping = mappings.data?.data.find((m) => m.id === mappingId)
  const entity = catalog.data?.entities.find((e) => e.entity === mapping?.internal_entity)

  const create = () => void action.run(async () => {
    const result = await integration.post<Batch>('batches', { mapping_id: mappingId, filters: filterPayload(filters), submit })
    onClose()
    navigate(to(INTEGRASI.batch, { id: result.data.id }))

    return result
  })

  return (
    <Modal open={open} onClose={onClose} title="Batch sinkronisasi baru" className="max-w-3xl">
      <div className="space-y-3">
        <Feedback state={action} />
        {mappings.data && mappings.data.data.length === 0 && <Alert variant="warning">Belum ada mapping aktif. Tinjau dan aktifkan mapping di Data Mapping Center terlebih dahulu.</Alert>}
        <Select label="Mapping aktif" placeholder="Pilih mapping" value={mappingId} onChange={(e) => { setMappingId(e.target.value); setFilters({}) }}
          options={(mappings.data?.data ?? []).map((m) => ({ value: m.id, label: `${m.provider_code} · ${entityLabel(m.internal_entity)} → ${m.external_entity} (v${m.version}, ${m.operation_type})` }))} />
        {entity && <EntityFilters filters={entity.filters} options={catalog.data?.filter_options ?? {}} value={filters} onChange={setFilters} />}
        {mapping && ['insert', 'update'].includes(mapping.operation_type) && (
          <Checkbox label="Langsung ajukan untuk persetujuan bila semua record valid" checked={submit} onChange={(e) => setSubmit(e.target.checked)} />
        )}
        <p className="text-xs text-ink-tertiary">Batch hanya memvalidasi & menyiapkan payload. Operasi tulis menunggu persetujuan pejabat lain (maker-checker); operasi baca/tautan langsung diantrekan.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button disabled={!mappingId || action.busy} onClick={create}>Buat & validasi</Button>
        </div>
      </div>
    </Modal>
  )
}

/** Detail batch: status per record, persetujuan, pembatalan. */
export function BatchDetailPage() {
  const { id = '' } = useParams()
  const { data, loading, error, reload } = useLoad(() => integration.get<Batch>(`batches/${id}`), [id])
  const statuses = useSyncStatusOptions()
  const action = useAction()
  const canApprove = usePermission(IP.SYNC_APPROVE)
  const [decision, setDecision] = useState<'approve' | 'reject' | 'cancel' | null>(null)
  const [note, setNote] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  if (loading && !data) return <p className="text-sm text-ink-secondary">Memuat...</p>
  if (error || !data) return <Alert variant="danger">{describeError(error ?? undefined)}</Alert>

  const post = (path: string, body?: unknown) => void action.run(async () => {
    const result = await integration.post(`batches/${data.id}/${path}`, body)
    setDecision(null)
    setNote('')
    reload()
    setReloadKey((k) => k + 1)

    return result
  }, (r) => r.message)

  const cancellable = !['SYNCED', 'CANCELLED', 'REJECTED'].includes(data.status)

  return (
    <IntPage
      title={`${entityLabel(data.internal_entity)} → ${data.external_entity}`}
      description={`${data.provider_name} · mapping v${data.mapping_version} · API ${data.api_version ?? '—'} · correlation ${data.correlation_id}`}
      trail={[{ label: 'Sinkronisasi', path: INTEGRASI.batches }, { label: 'Batch' }]}
      actions={(
        <>
          {data.status === 'VALIDATED' && <Can permission={IP.SYNC_CREATE}><Button disabled={action.busy} onClick={() => post('submit')}>{data.writes ? 'Ajukan persetujuan' : 'Antrekan'}</Button></Can>}
          {data.status === 'PENDING_APPROVAL' && canApprove && (
            <>
              <Button disabled={action.busy} onClick={() => setDecision('approve')}>Setujui</Button>
              <Button variant="outline" disabled={action.busy} onClick={() => setDecision('reject')}>Tolak</Button>
            </>
          )}
          {cancellable && <Can permission={[IP.SYNC_UPDATE, IP.SYNC_CREATE]}><Button variant="ghost" disabled={action.busy} onClick={() => setDecision('cancel')}>Batalkan</Button></Can>}
        </>
      )}
    >
      <Feedback state={action} />
      {data.environment === 'production' && data.writes && <Alert variant="danger">Batch PRODUCTION: setelah disetujui, data nyata dikirim ke {data.provider_name}.</Alert>}
      {data.provider_code === 'mock' && <Alert variant="info">Batch Mock Provider — hasil berlabel MOCK TESTED, tidak ada data yang dikirim ke lembaga.</Alert>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Ringkasan">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-ink-secondary">Status</dt><dd><StatusBadge status={data.status} label={data.status_label} /></dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Environment</dt><dd><EnvBadge environment={data.environment} mock={data.provider_code === 'mock'} /></dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Operasi</dt><dd>{data.operation_type}{data.writes ? ' (tulis)' : ''}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Pembuat</dt><dd>{data.created_by ?? 'sistem'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Penyetuju</dt><dd>{data.approved_by ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Diajukan</dt><dd>{dateTime(data.submitted_at)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Selesai</dt><dd>{dateTime(data.completed_at)}</dd></div>
          </dl>
        </Card>
        <Card title="Status record">
          <KeyValues data={data.status_counts ?? {}} />
          <h3 className="mb-1 mt-4 text-sm font-medium">Filter</h3>
          <KeyValues data={data.selection} empty="Semua data" />
        </Card>
        <Card title="Riwayat persetujuan">
          {(data.approvals ?? []).length === 0 ? <p className="text-sm text-ink-tertiary">Belum ada.</p> : (
            <ul className="space-y-2 text-sm">
              {(data.approvals ?? []).map((a, i) => <li key={i}><b>{a.action}</b> oleh {a.actor ?? 'sistem'} · <span className="text-xs">{dateTime(a.created_at)}</span>{a.note && <span className="block text-ink-secondary">{a.note}</span>}</li>)}
            </ul>
          )}
        </Card>
      </div>

      <IntList<SyncRecord>
        path={`batches/${data.id}/records`}
        rowKey={(r) => r.id}
        itemLabel="record"
        search
        reloadKey={reloadKey}
        filters={[{ name: 'status', label: 'Status', options: statuses }]}
        columns={recordColumns()}
      />

      <Modal open={decision !== null} onClose={() => setDecision(null)} title={decision === 'approve' ? 'Setujui batch' : decision === 'reject' ? 'Tolak batch' : 'Batalkan record yang belum terkirim'}>
        <div className="space-y-3">
          {decision === 'approve' && <p className="text-sm">Anda menyetujui pengiriman {data.valid_records} record ke {data.provider_name} ({data.environment}). Penyetuju harus berbeda dari pembuat batch.</p>}
          <Textarea label={decision === 'reject' ? 'Alasan penolakan (wajib)' : 'Catatan (opsional)'} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDecision(null)}>Kembali</Button>
            <Button variant={decision === 'approve' ? 'primary' : 'danger'} disabled={action.busy || (decision === 'reject' && note.trim().length < 5)} onClick={() => decision && post(decision, { note: note || null })}>Konfirmasi</Button>
          </div>
        </div>
      </Modal>
    </IntPage>
  )
}

function recordColumns() {
  return [
    { header: 'Record', cell: (r: SyncRecord) => <Link className="text-primary" to={to(INTEGRASI.record, { id: r.id })}>{r.internal_label ?? r.internal_id}</Link> },
    { header: 'Status', cell: (r: SyncRecord) => <StatusBadge status={r.status} label={r.status_label} /> },
    { header: 'Percobaan', cell: (r: SyncRecord) => r.attempts },
    { header: 'ID eksternal', cell: (r: SyncRecord) => <span className="font-mono text-xs">{r.external_id ?? '—'}</span> },
    { header: 'Galat', cell: (r: SyncRecord) => r.last_error_message ? <span className="text-xs text-danger">{r.last_error_code}: {r.last_error_message}</span> : <ErrorList errors={r.validation_errors} /> },
    { header: 'Diperbarui', cell: (r: SyncRecord) => <span className="text-xs">{dateTime(r.updated_at)}</span> },
  ]
}

/** Detail record: payload tersamar, ringkasan respons, log panggilan, retry. */
export function RecordDetailPage() {
  const { id = '' } = useParams()
  const { data, loading, error, reload } = useLoad(() => integration.get<SyncRecord>(`records/${id}`), [id])
  const action = useAction()
  const [retrying, setRetrying] = useState(false)
  const [note, setNote] = useState('')

  if (loading && !data) return <p className="text-sm text-ink-secondary">Memuat...</p>
  if (error || !data) return <Alert variant="danger">{describeError(error ?? undefined)}</Alert>

  const retry = () => void action.run(async () => {
    const result = await integration.post(`records/${data.id}/retry`, { note })
    setRetrying(false)
    setNote('')
    reload()

    return result
  }, (r) => r.message)

  return (
    <IntPage
      title={data.internal_label ?? data.internal_id}
      description={`${entityLabel(data.internal_entity)} → ${data.external_entity} · ${data.provider_code}`}
      trail={[{ label: 'Sinkronisasi', path: INTEGRASI.batches }, ...(data.batch_id ? [{ label: 'Batch', path: to(INTEGRASI.batch, { id: data.batch_id }) }] : []), { label: 'Record' }]}
      actions={data.retryable ? <Can permission={IP.SYNC_UPDATE}><Button onClick={() => setRetrying(true)}>Kirim ulang</Button></Can> : undefined}
    >
      <Feedback state={action} />
      {data.status === 'ACCEPTED' && <Alert variant="warning">Provider menerima permintaan tetapi tidak mengembalikan ID — record belum dianggap SYNCED sampai terverifikasi.</Alert>}
      {data.status === 'CONFLICT' && <Alert variant="warning">Data kampus berubah setelah dikirim. Operasi insert tidak menimpa data provider; tinjau lalu gunakan mapping update atau koreksi manual sesuai kebijakan sumber kebenaran.</Alert>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title="Status">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-ink-secondary">Status</dt><dd><StatusBadge status={data.status} label={data.status_label} /></dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Percobaan</dt><dd>{data.attempts}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Percobaan berikut</dt><dd>{dateTime(data.next_attempt_at)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">ID eksternal</dt><dd className="font-mono text-xs">{data.external_id ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Dikirim</dt><dd>{dateTime(data.sent_at)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Diterima</dt><dd>{dateTime(data.accepted_at)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Tersinkron</dt><dd>{dateTime(data.synced_at)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Correlation ID</dt><dd className="font-mono text-xs">{data.correlation_id ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Hash payload</dt><dd className="font-mono text-xs">{data.payload_hash?.slice(0, 16) ?? '—'}</dd></div>
          </dl>
          {data.last_error_message && <Alert variant="danger" className="mt-3" title={data.last_error_code ?? 'Galat'}>{data.last_error_message}</Alert>}
          <ErrorList errors={data.validation_errors} />
        </Card>
        <Card title="Payload (tersamar)">
          <KeyValues data={data.payload} empty="Tidak ada payload." />
          {data.key && Object.keys(data.key).length > 0 && <><h3 className="mb-1 mt-4 text-sm font-medium">Kunci</h3><KeyValues data={data.key} /></>}
          <h3 className="mb-1 mt-4 text-sm font-medium">Ringkasan respons</h3>
          <KeyValues data={data.response_summary} empty="Belum ada respons." />
        </Card>
      </div>

      <Card title="Log panggilan provider" noPadding>
        <DataTable<CallLog> data={data.logs ?? []} rowKey={(l) => l.id} emptyMessage="Belum ada panggilan." columns={logColumns()} />
      </Card>

      <Modal open={retrying} onClose={() => setRetrying(false)} title="Kirim ulang record">
        <div className="space-y-3">
          <p className="text-sm">Record dimasukkan kembali ke antrean dengan payload yang dihitung ulang dari data kampus terkini. Alasan tercatat di audit.</p>
          <Textarea label="Alasan (wajib)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRetrying(false)}>Batal</Button>
            <Button disabled={note.trim().length < 5 || action.busy} onClick={retry}>Kirim ulang</Button>
          </div>
        </div>
      </Modal>
    </IntPage>
  )
}

/** Antrean persetujuan (maker-checker) untuk batch operasi tulis. */
export function ApprovalsPage() {
  return (
    <IntPage title="Persetujuan sinkronisasi" description="Batch operasi tulis menunggu persetujuan pejabat yang berbeda dari pembuatnya. Periksa jumlah record valid, environment, dan pratinjau payload sebelum menyetujui." trail={[{ label: 'Persetujuan' }]}>
      <IntList<Batch>
        path="approvals"
        rowKey={(b) => b.id}
        itemLabel="batch"
        emptyMessage="Tidak ada batch yang menunggu persetujuan."
        columns={[...batchColumns(), { header: '', cell: (b: Batch) => b.can_approve ? <Link className="text-sm text-primary" to={to(INTEGRASI.batch, { id: b.id })}>Tinjau →</Link> : <span className="text-xs text-ink-tertiary">Batch Anda sendiri</span> }]}
      />
    </IntPage>
  )
}

/** Error log: record gagal/menunggu retry/konflik/tinjauan manual (dead letter). */
export function ErrorsPage() {
  const { data } = useLoad(() => integration.get<Overview>('overview'))
  const providers = (data?.providers ?? []).filter((p) => p.has_adapter).map((p) => ({ value: p.code, label: p.name }))

  return (
    <IntPage title="Galat & dead letter" description="Record yang ditolak provider, gagal autentikasi, menunggu retry, konflik, atau melewati batas percobaan (NEEDS_MANUAL_REVIEW). Pesan sudah disanitasi; tidak ada token atau rahasia yang dicatat." trail={[{ label: 'Galat' }]}>
      <IntList<SyncRecord>
        path="errors"
        rowKey={(r) => r.id}
        itemLabel="record"
        filters={[{ name: 'provider_code', label: 'Provider', options: providers }, { name: 'status', label: 'Status', options: FAILURE_OPTIONS }, { name: 'error_code', label: 'Kode galat' }]}
        columns={[{ header: 'Provider', cell: (r: SyncRecord) => <span className="font-mono text-xs">{r.provider_code}</span> }, ...recordColumns()]}
        emptyMessage="Tidak ada galat terbuka."
      />
    </IntPage>
  )
}
