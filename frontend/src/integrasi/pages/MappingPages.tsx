import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { DataTable } from '@/components/ui/DataTable'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { usePermission } from '@/hooks/usePermission'
import { integration } from '@/integrasi/api'
import { Can, ErrorList, IntList, IntPage, KeyValues, StatusBadge } from '@/integrasi/components'
import { entityLabel, filterPayload } from '@/integrasi/lib'
import { EntityFilters } from '@/integrasi/pages/filters'
import { IP } from '@/integrasi/permissions'
import { INTEGRASI, to } from '@/integrasi/routes'
import type { CodeSetDetail, CodeSetSummary, DictionaryResult, EntityCatalog, MappingDetail, MappingRule, MappingSummary, Option, PreviewResult, Provider, ProviderDetail } from '@/integrasi/types'
import { Feedback, describeError, useAction } from '@/pmb/components/useAction'
import { useLoad } from '@/pmb/components/useLoad'
import { dateTime } from '@/pmb/lib/format'

const STATUS_OPTIONS: Option[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Aktif' },
  { value: 'retired', label: 'Pensiun (versi lama)' },
]

/** Daftar mapping berversi semua provider. */
export function MappingsPage() {
  const providers = useLoad(() => integration.get<Provider[]>('providers'))
  const providerOptions = (providers.data ?? []).filter((p) => p.has_adapter).map((p) => ({ value: p.code, label: p.name }))
  const [creating, setCreating] = useState(false)

  return (
    <IntPage
      title="Data Mapping Center"
      description="Aturan pemetaan kolom One Atma → kolom provider, berversi. Mapping bawaan berstatus DRAFT: tinjau tiap kolom terhadap dokumentasi resmi lalu aktifkan. Kode referensi nasional disimpan sebagai value map, bukan di kode program."
      trail={[{ label: 'Mapping' }]}
      actions={<Can permission={IP.MAPPINGS_CREATE}><Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Mapping baru</Button></Can>}
    >
      <IntList<MappingSummary>
        path="mappings"
        rowKey={(m) => m.id}
        itemLabel="mapping"
        filters={[
          { name: 'provider_code', label: 'Provider', options: providerOptions },
          { name: 'status', label: 'Status', options: STATUS_OPTIONS },
        ]}
        columns={[
          { header: 'Provider', cell: (m) => <span className="font-mono text-xs">{m.provider_code}</span> },
          { header: 'Entitas One Atma', cell: (m) => <Link className="text-primary" to={to(INTEGRASI.mapping, { id: m.id })}>{entityLabel(m.internal_entity)}</Link> },
          { header: 'Operasi provider', cell: (m) => <><span className="font-mono text-xs">{m.external_entity}</span><span className="block text-xs text-ink-tertiary">{m.operation_type}</span></> },
          { header: 'Versi', cell: (m) => `v${m.version}` },
          { header: 'Status', cell: (m) => <StatusBadge status={m.status} label={m.status_label} /> },
          { header: 'Verifikasi', cell: (m) => m.verification ? <StatusBadge status={m.verification} /> : '—' },
          { header: 'Kolom', cell: (m) => m.field_count },
          { header: 'Diubah', cell: (m) => <span className="text-xs">{dateTime(m.updated_at)}</span> },
        ]}
      />
      <CreateMappingModal open={creating} onClose={() => setCreating(false)} providers={providerOptions} />
    </IntPage>
  )
}

function CreateMappingModal({ open, onClose, providers }: { open: boolean; onClose: () => void; providers: Option[] }) {
  const navigate = useNavigate()
  const action = useAction()
  const [code, setCode] = useState('')
  const [capability, setCapability] = useState('')
  const [detail, setDetail] = useState<ProviderDetail | null>(null)

  useEffect(() => {
    setDetail(null)
    setCapability('')
    if (code) void integration.get<ProviderDetail>(`providers/${code}`).then(setDetail).catch(() => setDetail(null))
  }, [code])

  const capabilities = (detail?.catalog.capabilities ?? []).filter((c) => c.verification !== 'RESEARCH_REQUIRED')
  const chosen = capabilities.find((c) => `${c.internal_entity}|${c.external_entity}` === capability)

  const create = () => chosen && void action.run(async () => {
    const result = await integration.post<MappingDetail>('mappings', {
      provider_code: code,
      internal_entity: chosen.internal_entity,
      external_entity: chosen.external_entity,
      key_fields: chosen.key_fields,
      fields: [{ internal_field: null, external_field: chosen.key_fields[0] ?? chosen.external_id_field ?? 'kolom_baru', required: false }],
    })
    onClose()
    navigate(to(INTEGRASI.mapping, { id: result.data.id }))

    return result
  })

  return (
    <Modal open={open} onClose={onClose} title="Mapping baru">
      <div className="space-y-3">
        <p className="text-sm text-ink-secondary">Hanya operasi yang tercantum di katalog provider (bukan RESEARCH_REQUIRED). Mapping dibuat sebagai draft lalu dilengkapi di halaman detail.</p>
        <Feedback state={action} />
        <Select label="Provider" options={providers} placeholder="Pilih provider" value={code} onChange={(e) => setCode(e.target.value)} />
        <Select label="Operasi" options={capabilities.map((c) => ({ value: `${c.internal_entity}|${c.external_entity}`, label: `${entityLabel(c.internal_entity)} → ${c.external_entity} (${c.operation_type})` }))} placeholder={code ? 'Pilih operasi' : 'Pilih provider dulu'} value={capability} onChange={(e) => setCapability(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button disabled={!chosen || action.busy} onClick={create}>Buat draft</Button>
        </div>
      </div>
    </Modal>
  )
}

const EMPTY_RULE: MappingRule = { internal_field: null, external_field: '', data_type: 'string', required: false, transform: null, reference_code: null, validation: null, source_of_truth: null, privacy: 'internal', description: null }

/** Detail mapping: editor aturan kolom, versi, aktivasi, pratinjau, dan perbandingan kamus provider. */
export function MappingDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data, loading, error, reload } = useLoad(() => integration.get<MappingDetail>(`mappings/${id}`), [id])
  const catalog = useLoad(() => integration.get<EntityCatalog>('entities'))
  const action = useAction()
  const canEdit = usePermission(IP.MAPPINGS_UPDATE)
  const [rules, setRules] = useState<MappingRule[]>([])
  const [meta, setMeta] = useState({ key_fields: '', api_version: '', notes: '', source_reference: '' })

  useEffect(() => {
    if (!data) return
    setRules(data.fields.map((f) => ({ ...EMPTY_RULE, ...f })))
    setMeta({ key_fields: data.key_fields.join(', '), api_version: data.api_version ?? '', notes: data.notes ?? '', source_reference: data.source_reference ?? '' })
  }, [data])

  if (loading && !data) return <p className="text-sm text-ink-secondary">Memuat...</p>
  if (error || !data) return <Alert variant="danger">{describeError(error ?? undefined)}</Alert>

  const editable = canEdit && data.status !== 'retired'
  const internalOptions = Object.entries(data.internal_fields).map(([name, f]) => ({ value: name, label: `${f.label} (${name})` }))
  const setRule = (index: number, patch: Partial<MappingRule>) => setRules(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  const save = () => void action.run(async () => {
    const result = await integration.put<MappingDetail>(`mappings/${data.id}`, {
      fields: rules.map((r) => ({ ...r, internal_field: r.internal_field || null, transform: r.transform || null, reference_code: r.reference_code || null, validation: r.validation || null, source_of_truth: r.source_of_truth || null, description: r.description || null })),
      key_fields: meta.key_fields.split(',').map((s) => s.trim()).filter(Boolean),
      api_version: meta.api_version || null,
      notes: meta.notes || null,
      source_reference: meta.source_reference || null,
    })
    if (result.data.id !== data.id) navigate(to(INTEGRASI.mapping, { id: result.data.id }))
    else reload()

    return result
  }, (r) => r.message)

  const activate = () => void action.run(async () => {
    const result = await integration.post(`mappings/${data.id}/activate`)
    reload()

    return result
  }, (r) => r.message)

  return (
    <IntPage
      title={`${entityLabel(data.internal_entity)} → ${data.external_entity}`}
      description={data.capability_label ?? undefined}
      trail={[{ label: 'Mapping', path: INTEGRASI.mappings }, { label: `v${data.version}` }]}
      actions={data.status === 'draft' ? <Can permission={IP.MAPPINGS_APPROVE}><Button disabled={action.busy} onClick={activate}>Aktifkan versi ini</Button></Can> : undefined}
    >
      <Feedback state={action} />
      {data.verification === 'NEEDS_VERIFICATION' && <Alert variant="warning">Operasi ini belum diverifikasi pada instalasi provider kampus. Uji di sandbox dan bandingkan dengan kamus provider sebelum dipakai di production.</Alert>}
      {data.status === 'active' && editable && <Alert variant="info">Menyimpan perubahan pada mapping aktif membuat versi draft baru; versi aktif tetap dipakai sampai versi baru diaktifkan.</Alert>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Ringkasan" className="xl:col-span-1">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-ink-secondary">Provider</dt><dd className="font-mono text-xs">{data.provider_code}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Operasi</dt><dd>{data.operation_type}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Status</dt><dd><StatusBadge status={data.status} label={data.status_label} /></dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">ID eksternal</dt><dd className="font-mono text-xs">{data.external_id_field ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-secondary">Diaktifkan</dt><dd>{dateTime(data.activated_at)}</dd></div>
          </dl>
          <h3 className="mb-1 mt-4 text-sm font-medium">Versi</h3>
          <ul className="space-y-1 text-sm">
            {data.versions.map((v) => (
              <li key={v.id} className="flex items-center justify-between">
                {v.id === data.id ? <b>v{v.version}</b> : <Link className="text-primary" to={to(INTEGRASI.mapping, { id: v.id })}>v{v.version}</Link>}
                <StatusBadge status={v.status} label={v.status_label} />
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Metadata" className="xl:col-span-2">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Input label="Kolom kunci (dipisah koma)" disabled={!editable} value={meta.key_fields} onChange={(e) => setMeta({ ...meta, key_fields: e.target.value })} hint="Kolom yang mengidentifikasi record di provider (update/link)." />
            <Input label="Versi API" disabled={!editable} value={meta.api_version} onChange={(e) => setMeta({ ...meta, api_version: e.target.value })} hint="Harus sama dengan versi API provider saat batch dibuat." />
            <Input label="Sumber verifikasi" disabled={!editable} value={meta.source_reference} onChange={(e) => setMeta({ ...meta, source_reference: e.target.value })} className="md:col-span-2" />
            <Textarea label="Catatan" disabled={!editable} value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} className="md:col-span-2" />
          </div>
        </Card>
      </div>

      <Card title="Aturan kolom" description="Kolom kosong (null) tidak dikirim. Transform dan validasi dibatasi daftar aman (lihat panduan di bawah)." noPadding
        actions={editable ? <Button size="sm" variant="outline" onClick={() => setRules([...rules, { ...EMPTY_RULE }])}><Plus className="mr-1 h-4 w-4" />Kolom</Button> : undefined}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-surface-hover text-left text-xs text-ink-secondary">
              <tr>{['Kolom One Atma', 'Kolom provider', 'Tipe', 'Wajib', 'Transform', 'Code set', 'Validasi', 'Sumber kebenaran', 'Privasi', ''].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rules.map((rule, index) => (
                <tr key={index} className="border-t border-border align-top">
                  <td className="px-2 py-1"><Select aria-label="Kolom One Atma" disabled={!editable} options={internalOptions} placeholder="(tanpa — konstanta/pengaturan)" value={rule.internal_field ?? ''} onChange={(e) => setRule(index, { internal_field: e.target.value || null })} /></td>
                  <td className="px-2 py-1"><Input aria-label="Kolom provider" disabled={!editable} className="font-mono" value={rule.external_field} onChange={(e) => setRule(index, { external_field: e.target.value })} /></td>
                  <td className="px-2 py-1"><Select aria-label="Tipe" disabled={!editable} options={(catalog.data?.data_types ?? ['string']).map((t) => ({ value: t, label: t }))} value={rule.data_type ?? 'string'} onChange={(e) => setRule(index, { data_type: e.target.value })} /></td>
                  <td className="px-2 py-3"><Checkbox aria-label="Wajib" disabled={!editable} checked={Boolean(rule.required)} onChange={(e) => setRule(index, { required: e.target.checked })} /></td>
                  <td className="px-2 py-1"><Input aria-label="Transform" disabled={!editable} list="int-transforms" className="font-mono" value={rule.transform ?? ''} onChange={(e) => setRule(index, { transform: e.target.value })} /></td>
                  <td className="px-2 py-1"><Input aria-label="Code set" disabled={!editable} className="font-mono" value={rule.reference_code ?? ''} onChange={(e) => setRule(index, { reference_code: e.target.value })} /></td>
                  <td className="px-2 py-1"><Input aria-label="Validasi" disabled={!editable} className="font-mono" value={rule.validation ?? ''} onChange={(e) => setRule(index, { validation: e.target.value })} /></td>
                  <td className="px-2 py-1"><Input aria-label="Sumber kebenaran" disabled={!editable} value={rule.source_of_truth ?? ''} onChange={(e) => setRule(index, { source_of_truth: e.target.value })} /></td>
                  <td className="px-2 py-1"><Select aria-label="Privasi" disabled={!editable} options={catalog.data?.privacy_classes ?? []} value={rule.privacy ?? 'internal'} onChange={(e) => setRule(index, { privacy: e.target.value })} /></td>
                  <td className="px-2 py-2">{editable && <button type="button" aria-label="Hapus kolom" className="text-ink-tertiary hover:text-danger" onClick={() => setRules(rules.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="int-transforms">{Object.keys(catalog.data?.transforms ?? {}).map((t) => <option key={t} value={t} />)}</datalist>
        </div>
        {editable && (
          <div className="flex justify-end border-t border-border p-3">
            <Button disabled={action.busy || rules.length === 0} onClick={save}>{data.status === 'active' ? 'Simpan sebagai versi baru' : 'Simpan draft'}</Button>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title="Panduan transform">
          <dl className="space-y-1 text-sm">
            {Object.entries(catalog.data?.transforms ?? {}).map(([name, desc]) => <div key={name} className="flex gap-3"><dt className="w-56 shrink-0 font-mono text-xs">{name}</dt><dd className="text-ink-secondary">{desc}</dd></div>)}
          </dl>
          <p className="mt-3 text-xs text-ink-tertiary">Aturan validasi yang diizinkan: {(catalog.data?.validation_rules ?? []).join(', ')}. Gabungkan dengan “|”, mis. <span className="font-mono">string|max:100</span>.</p>
        </Card>
        {canEdit && <DictionaryCard mapping={data} rules={rules} />}
      </div>

      <Can permission={[IP.SYNC_CREATE, IP.MAPPINGS_UPDATE]}>
        <PreviewCard mapping={data} filterOptions={catalog.data?.filter_options ?? {}} />
      </Can>
    </IntPage>
  )
}

function DictionaryCard({ mapping, rules }: { mapping: MappingDetail; rules: MappingRule[] }) {
  const action = useAction()
  const [result, setResult] = useState<DictionaryResult | null>(null)

  const load = () => void action.run(async () => {
    const data = await integration.get<DictionaryResult>(`providers/${mapping.provider_code}/dictionary/${encodeURIComponent(mapping.external_entity)}`)
    setResult(data)

    return data
  })
  const unsaved = useMemo(() => rules.map((r) => r.external_field).join(), [rules])

  return (
    <Card title="Bandingkan dengan kamus provider" description="Mengambil daftar kolom resmi dari provider (Neo Feeder: GetDictionary) lewat backend. Memerlukan koneksi terverifikasi.">
      <Feedback state={action} />
      <Button variant="outline" disabled={action.busy} onClick={load}>Ambil kamus</Button>
      {result && (
        <div className="mt-3 space-y-2 text-sm" data-rules={unsaved}>
          {!result.available ? <p className="text-ink-secondary">{result.note}</p> : (
            <>
              <p>{result.columns.length} kolom di provider.</p>
              {result.mapped_not_in_provider.length > 0 && <Alert variant="danger" title="Dipetakan tetapi tidak ada di provider">{result.mapped_not_in_provider.join(', ')}</Alert>}
              {result.provider_not_mapped.length > 0 && <Alert variant="info" title="Kolom provider yang belum dipetakan">{result.provider_not_mapped.join(', ')}</Alert>}
              {result.mapped_not_in_provider.length === 0 && <Badge variant="success">Semua kolom tersimpan dikenal provider</Badge>}
            </>
          )}
        </div>
      )}
    </Card>
  )
}

function PreviewCard({ mapping, filterOptions }: { mapping: MappingDetail; filterOptions: Record<string, Option[]> }) {
  const action = useAction()
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [result, setResult] = useState<PreviewResult | null>(null)

  const run = () => void action.run(async () => {
    const response = await integration.post<PreviewResult>(`mappings/${mapping.id}/preview`, { filters: filterPayload(filters), limit: 20 })
    setResult(response.data)

    return response
  })

  return (
    <Card title="Pratinjau payload" description="Menjalankan mapping atas data kampus tanpa mengirim apa pun ke provider. Kolom sensitif/pribadi disamarkan.">
      <EntityFilters filters={mapping.filters} options={filterOptions} value={filters} onChange={setFilters} />
      <div className="mt-3"><Button variant="outline" disabled={action.busy} onClick={run}>Pratinjau 20 record</Button></div>
      <Feedback state={action} />
      {result && (
        <div className="mt-4 space-y-3">
          <p className="text-sm">{result.total_matching} record cocok · contoh {result.sampled}: <b>{result.valid_in_sample}</b> valid, <b>{result.invalid_in_sample}</b> tidak valid · environment {result.environment}</p>
          <DataTable
            data={result.rows}
            rowKey={(r) => r.internal_id}
            columns={[
              { header: 'Record', cell: (r) => r.label },
              { header: 'Hasil', cell: (r) => r.valid ? <StatusBadge status={r.state === 'new' ? 'VALIDATED' : r.state.toUpperCase()} label={r.state_message ?? r.state} /> : <ErrorList errors={r.errors} /> },
              { header: 'Payload (tersamar)', cell: (r) => <KeyValues data={r.payload} /> },
            ]}
          />
        </div>
      )}
    </Card>
  )
}

/** Data referensi provider & value map (kode nasional dikelola di sini, bukan di kode program). */
export function ReferenceDataPage() {
  const { code = '' } = useParams()
  const sets = useLoad(() => integration.get<CodeSetSummary[]>(`providers/${code}/code-sets`), [code])
  const [selected, setSelected] = useState<string | null>(null)
  const action = useAction()

  const pull = (name: string) => void action.run(async () => {
    const result = await integration.post<{ rows: number }>(`providers/${code}/code-sets/${name}/pull`)
    sets.reload()

    return result
  }, (r) => r.message)

  return (
    <IntPage title="Data referensi & value map" description="Kode referensi resmi ditarik dari provider (bukan ditulis tangan), lalu nilai internal One Atma dipetakan ke kode tersebut." trail={[{ label: code, path: to(INTEGRASI.provider, { code }) }, { label: 'Referensi' }]}>
      <Feedback state={action} />
      {sets.error && <Alert variant="danger">{describeError(sets.error)}</Alert>}
      <Card noPadding>
        <DataTable<CodeSetSummary>
          data={sets.data ?? []}
          rowKey={(s) => s.code_set}
          emptyMessage={sets.loading ? 'Memuat...' : 'Provider ini belum memiliki code set.'}
          columns={[
            { header: 'Code set', cell: (s) => <button type="button" className="font-mono text-primary" onClick={() => setSelected(s.code_set)}>{s.code_set}</button> },
            { header: 'Operasi sumber', cell: (s) => <span className="font-mono text-xs">{s.operation ?? 'statis (dokumentasi)'}</span> },
            { header: 'Nilai referensi', cell: (s) => s.reference_count },
            { header: 'Terpetakan', cell: (s) => s.mapped_count },
            { header: 'Sumber', cell: (s) => <span className="text-xs text-ink-secondary">{s.source}</span> },
            { header: '', cell: (s) => s.pullable ? <Can permission={IP.MAPPINGS_UPDATE}><Button size="sm" variant="outline" disabled={action.busy} onClick={() => pull(s.code_set)}>Tarik dari provider</Button></Can> : null },
          ]}
        />
      </Card>
      {selected && <ValueMapEditor code={code} codeSet={selected} onSaved={sets.reload} />}
    </IntPage>
  )
}

function ValueMapEditor({ code, codeSet, onSaved }: { code: string; codeSet: string; onSaved: () => void }) {
  const { data, loading, error, reload } = useLoad(() => integration.get<CodeSetDetail>(`providers/${code}/code-sets/${codeSet}`), [code, codeSet])
  const action = useAction()
  const canEdit = usePermission(IP.MAPPINGS_UPDATE)
  const [draft, setDraft] = useState<Record<string, string>>({})

  useEffect(() => {
    if (data) setDraft(Object.fromEntries(data.maps.map((m) => [m.internal_value, m.external_value])))
  }, [data])

  if (loading && !data) return <p className="text-sm text-ink-secondary">Memuat...</p>
  if (error || !data) return <Alert variant="danger">{describeError(error ?? undefined)}</Alert>

  const externalOptions = data.external_values.map((v) => ({ value: v.value, label: `${v.value} — ${v.label ?? ''}` }))
  const internal = data.internal_values.length > 0 ? data.internal_values : data.maps.map((m) => ({ value: m.internal_value, label: m.internal_value }))

  const save = () => void action.run(async () => {
    const maps = internal.map((i) => ({ internal_value: i.value, external_value: draft[i.value] ?? '', external_label: data.external_values.find((v) => v.value === draft[i.value])?.label ?? null }))
    const result = await integration.put(`providers/${code}/code-sets/${codeSet}/value-maps`, { maps })
    reload()
    onSaved()

    return result
  }, (r) => r.message)

  return (
    <Card title={`Value map: ${codeSet}`} description={data.source ?? undefined}>
      <Feedback state={action} />
      {data.external_values.length === 0 && <Alert variant="warning">Belum ada nilai referensi dari provider. Tarik dari provider setelah koneksi terverifikasi; jangan mengetik kode nasional secara manual.</Alert>}
      {internal.length === 0 ? <p className="text-sm text-ink-tertiary">Tidak ada daftar nilai internal untuk code set ini.</p> : (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {internal.map((i) => (
            <Select key={i.value} label={i.label} disabled={!canEdit || externalOptions.length === 0} options={externalOptions} placeholder="(belum dipetakan)" value={draft[i.value] ?? ''} onChange={(e) => setDraft({ ...draft, [i.value]: e.target.value })} />
          ))}
        </div>
      )}
      {canEdit && internal.length > 0 && externalOptions.length > 0 && <div className="mt-3"><Button disabled={action.busy} onClick={save}>Simpan value map</Button></div>}
    </Card>
  )
}
