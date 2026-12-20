import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Activity, AlertTriangle, CheckCircle2, ClipboardList, ShieldCheck } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { DataTable } from '@/components/ui/DataTable'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { Select } from '@/components/ui/Select'
import { StatCard } from '@/components/ui/StatCard'
import { Textarea } from '@/components/ui/Textarea'
import { usePermission } from '@/hooks/usePermission'
import { integration } from '@/integrasi/api'
import { Can, EnvBadge, IntPage, StatusBadge } from '@/integrasi/components'
import { entityLabel } from '@/integrasi/lib'
import { IP } from '@/integrasi/permissions'
import { INTEGRASI, to } from '@/integrasi/routes'
import type { MaskedCredential, Overview, Provider, ProviderDetail } from '@/integrasi/types'
import { Feedback, describeError, useAction } from '@/pmb/components/useAction'
import { useLoad } from '@/pmb/components/useLoad'
import { dateTime } from '@/pmb/lib/format'

const ACCESS_OPTIONS = [
  { value: 'ACCESS_PENDING', label: 'Akses diajukan/menunggu' },
  { value: 'ACCESS_GRANTED', label: 'Akses resmi diberikan' },
]

/** Integration Center: ringkasan provider nasional, antrean, dan galat. */
export function IntegrationDashboardPage() {
  const { data, loading, error } = useLoad(() => integration.get<Overview>('overview'))

  return (
    <IntPage title="Integration Center" description="Integrasi One Atma dengan sistem pendidikan nasional (PDDikti/Neo Feeder, SISTER, dan registri lembaga lain). Semua koneksi lewat backend; kredensial tidak pernah dikirim ke browser.">
      <Alert variant="info" title="Status verifikasi">
        Koneksi hanya dianggap aktif setelah uji koneksi berhasil. Hasil dengan provider <b>Mock</b> berlabel <b>MOCK TESTED</b> — bukan bukti integrasi resmi. PDDikti & SISTER menunggu kredensial resmi (ACCESS_PENDING).
      </Alert>
      {error && <Alert variant="danger">{describeError(error)}</Alert>}
      {loading && <p className="text-sm text-ink-secondary">Memuat...</p>}
      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Menunggu persetujuan" value={String(data.pending_approvals)} icon={ClipboardList} caption="Batch tulis (maker-checker)" />
            <StatCard label="Galat terbuka" value={String(data.open_errors)} icon={AlertTriangle} caption="Retry, konflik, tinjauan manual" />
            <StatCard label="Mapping aktif" value={String(data.active_mappings)} icon={CheckCircle2} caption={`${data.draft_mappings} draft menunggu tinjauan`} />
            <StatCard label="Record tersinkron" value={String(data.record_status_counts.SYNCED ?? 0)} icon={Activity} caption="Terverifikasi ID eksternal" />
          </div>

          <Card title="Provider" description="Registri provider nasional beserta status akses resmi dan konektivitas." noPadding>
            <DataTable<Provider>
              data={data.providers}
              rowKey={(p) => p.id}
              columns={[
                { header: 'Provider', cell: (p) => <Link className="text-primary" to={to(INTEGRASI.provider, { code: p.code })}>{p.name}<span className="block text-xs text-ink-tertiary">{p.agency}</span></Link> },
                { header: 'Akses resmi', cell: (p) => <StatusBadge status={p.access_status} label={p.access_status_label} /> },
                { header: 'Koneksi', cell: (p) => <StatusBadge status={p.connection_status} label={p.connection_status_label} /> },
                { header: 'Environment', cell: (p) => p.has_adapter ? <EnvBadge environment={p.environment} mock={p.is_mock} /> : <span className="text-xs text-ink-tertiary">Tanpa adapter</span> },
                { header: 'Aktif', cell: (p) => p.is_enabled ? <Badge variant="success">Aktif</Badge> : <Badge variant="neutral">Nonaktif</Badge> },
                { header: 'Uji terakhir', cell: (p) => <span className="text-xs">{dateTime(p.last_health_check_at)}</span> },
              ]}
            />
          </Card>

          <Card title="Batch terbaru" noPadding>
            <DataTable
              data={data.recent_batches}
              rowKey={(b) => b.id}
              emptyMessage="Belum ada batch sinkronisasi."
              columns={[
                { header: 'Batch', cell: (b) => <Link className="text-primary" to={to(INTEGRASI.batch, { id: b.id })}>{entityLabel(b.internal_entity)} → {b.external_entity}<span className="block text-xs text-ink-tertiary">{b.provider_name}</span></Link> },
                { header: 'Status', cell: (b) => <StatusBadge status={b.status} label={b.status_label} /> },
                { header: 'Record', cell: (b) => `${b.synced_records}/${b.valid_records} sinkron` },
                { header: 'Dibuat', cell: (b) => <span className="text-xs">{dateTime(b.created_at)}</span> },
              ]}
            />
          </Card>
        </>
      )}
    </IntPage>
  )
}

/** Detail provider: konfigurasi, kredensial tersamar, uji koneksi, kapabilitas, dokumentasi, checklist. */
export function ProviderDetailPage() {
  const { code = '' } = useParams()
  const { data, loading, error, reload } = useLoad(() => integration.get<ProviderDetail>(`providers/${code}`), [code])
  const action = useAction()
  const canUpdate = usePermission(IP.PROVIDERS_UPDATE)
  const [test, setTest] = useState<{ ok: boolean; message: string; latency_ms: number | null } | null>(null)

  if (loading && !data) return <p className="text-sm text-ink-secondary">Memuat...</p>
  if (error || !data) return <Alert variant="danger">{describeError(error ?? undefined)}</Alert>

  const toggle = (path: 'enable' | 'disable') => action.run(async () => {
    const result = await integration.post(`providers/${code}/${path}`)
    reload()

    return result
  }, (r) => r.message)

  const testConnection = () => {
    setTest(null)
    void action.run(async () => {
      const result = await integration.post<{ ok: boolean; message: string; latency_ms: number | null }>(`providers/${code}/test-connection`)
      setTest(result.data)
      reload()

      return result
    })
  }

  return (
    <IntPage
      title={data.name}
      description={data.description ?? undefined}
      trail={[{ label: data.name }]}
      actions={data.has_adapter && canUpdate ? (
        <>
          <Button variant="outline" isLoading={action.busy} disabled={action.busy} onClick={testConnection}>Uji koneksi</Button>
          {data.is_enabled
            ? <Button variant="ghost" disabled={action.busy} onClick={() => toggle('disable')}>Nonaktifkan</Button>
            : <Button disabled={action.busy || !['ACCESS_GRANTED', 'ACCESS_PENDING'].includes(data.access_status)} onClick={() => toggle('enable')}>Aktifkan</Button>}
        </>
      ) : undefined}
    >
      <Feedback state={action} />
      {test && (
        <Alert variant={test.ok ? 'success' : 'danger'} title={test.ok ? 'Uji koneksi berhasil' : 'Uji koneksi gagal'} onDismiss={() => setTest(null)}>
          {test.message}{test.latency_ms !== null ? ` (${test.latency_ms} ms)` : ''}
        </Alert>
      )}
      {data.is_mock && <Alert variant="info">Provider simulasi untuk pelatihan & UAT. Tidak pernah mengirim data ke luar server; hasilnya berlabel MOCK TESTED.</Alert>}
      {!data.has_adapter && (
        <Alert variant="warning" title={data.access_status_label}>
          Belum ada API resmi yang terverifikasi untuk provider ini, sehingga tidak ada adapter yang diaktifkan. Lihat persyaratan akses & checklist di bawah.
        </Alert>
      )}
      {data.environment === 'production' && <Alert variant="danger">Environment PRODUCTION aktif — data nyata akan dikirim setelah batch disetujui.</Alert>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Status" className="xl:col-span-1">
          <dl className="space-y-2 text-sm">
            <Row label="Akses resmi"><StatusBadge status={data.access_status} label={data.access_status_label} /></Row>
            <Row label="Koneksi"><StatusBadge status={data.connection_status} label={data.connection_status_label} /></Row>
            <Row label="Environment">{data.has_adapter ? <EnvBadge environment={data.environment} mock={data.is_mock} /> : '—'}</Row>
            <Row label="Versi API">{data.api_version ?? '—'}</Row>
            <Row label="Uji terakhir">{dateTime(data.last_health_check_at)}</Row>
            <Row label="Hasil uji">{data.last_health_message ?? '—'}</Row>
            <Row label="Sinkron sukses terakhir">{dateTime(data.last_successful_sync_at)}</Row>
            <Row label="Kredensial aktif">{Object.entries(data.active_credentials).map(([env, ok]) => `${env}: ${ok ? 'ada' : 'belum'}`).join(' · ')}</Row>
            <Row label="Riset diverifikasi">{data.last_verified}</Row>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            {data.catalog.reference_sets.length > 0 && <Link className="text-sm text-primary" to={to(INTEGRASI.references, { code })}>Data referensi & value map →</Link>}
          </div>
        </Card>

        {data.has_adapter && canUpdate && <ConfigCard provider={data} onSaved={reload} />}
      </div>

      {data.has_adapter && (
        <Can permission={IP.CREDENTIALS_READ}>
          <CredentialsCard provider={data} onChanged={reload} />
        </Can>
      )}

      {data.catalog.capabilities.length > 0 && (
        <Card title="Kapabilitas" description="Operasi yang namanya tercantum di dokumentasi. RESEARCH_REQUIRED diblokir; NEEDS_VERIFICATION hanya boleh di production setelah diuji di sandbox dan ditandai terverifikasi." noPadding>
          <DataTable
            data={data.catalog.capabilities}
            rowKey={(c) => `${c.internal_entity}-${c.external_entity}`}
            columns={[
              { header: 'Entitas One Atma', cell: (c) => entityLabel(c.internal_entity) },
              { header: 'Operasi provider', cell: (c) => <span className="font-mono text-xs">{c.external_entity}</span> },
              { header: 'Jenis', cell: (c) => c.operation_type },
              { header: 'Verifikasi', cell: (c) => <><StatusBadge status={c.verification} label={c.verification_label} />{c.verified_for_production && <Badge variant="success" className="ml-1">Prod OK</Badge>}</> },
              { header: 'Sumber', cell: (c) => <span className="text-xs text-ink-secondary">{c.source}</span> },
            ]}
          />
        </Card>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Dokumentasi & sumber">
          {data.catalog.docs.length === 0 ? <p className="text-sm text-ink-tertiary">Tidak ada.</p> : (
            <ul className="space-y-2 text-sm">
              {data.catalog.docs.map((doc) => (
                <li key={doc.url}>
                  <a className="text-primary" href={doc.url} target="_blank" rel="noopener noreferrer">{doc.title}</a>{' '}
                  <Badge variant={doc.official ? 'success' : 'warning'}>{doc.official ? 'Resmi' : 'Pihak ketiga'}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Persyaratan akses & checklist aktivasi">
          <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">{data.catalog.access_requirements.map((item) => <li key={item}>{item}</li>)}</ul>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-secondary">{data.catalog.checklist.map((item) => <li key={item}>{item}</li>)}</ol>
        </Card>
      </div>

      {data.mappings.length > 0 && (
        <Card title="Mapping provider ini" noPadding>
          <DataTable
            data={data.mappings}
            rowKey={(m) => m.id}
            columns={[
              { header: 'Mapping', cell: (m) => <Link className="text-primary" to={to(INTEGRASI.mapping, { id: m.id })}>{entityLabel(m.internal_entity)} → <span className="font-mono text-xs">{m.external_entity}</span></Link> },
              { header: 'Versi', cell: (m) => `v${m.version}` },
              { header: 'Status', cell: (m) => <StatusBadge status={m.status} label={m.status_label} /> },
              { header: 'Kolom', cell: (m) => m.field_count },
            ]}
          />
        </Card>
      )}
    </IntPage>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}

function ConfigCard({ provider, onSaved }: { provider: ProviderDetail; onSaved: () => void }) {
  const action = useAction()
  const settings = provider.settings as Record<string, unknown>
  const [form, setForm] = useState({
    environment: provider.environment,
    confirm_production: false,
    sandbox_base_url: provider.sandbox_base_url ?? '',
    production_base_url: provider.production_base_url ?? '',
    api_version: provider.api_version ?? '',
    access_status: provider.access_status,
    access_note: provider.access_note ?? '',
    provider_owner: provider.provider_owner ?? '',
    timeout_seconds: String(provider.timeout_seconds),
    retry_max_attempts: String(provider.retry_max_attempts),
    retry_backoff_seconds: (provider.retry_backoff_seconds ?? []).join(', '),
    rate_limit_per_minute: String(provider.rate_limit_per_minute),
    id_perguruan_tinggi: String(settings.id_perguruan_tinggi ?? ''),
    id_sp: String(settings.id_sp ?? ''),
    auth_token_path: String(settings.auth_token_path ?? ''),
    health_check_nidn: String(settings.health_check_nidn ?? ''),
    private_hosts: ((settings.private_hosts as string[] | undefined) ?? []).join(', '),
    verified: (settings.verified_capabilities as string[] | undefined) ?? [],
    simulate_mode: String((settings.simulate as Record<string, unknown> | undefined)?.mode ?? 'ok'),
  })
  const set = (key: keyof typeof form, value: unknown) => setForm({ ...form, [key]: value })
  const needsVerification = provider.catalog.capabilities.filter((c) => c.verification === 'NEEDS_VERIFICATION')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const newSettings: Record<string, unknown> = { verified_capabilities: form.verified }
    if (provider.code === 'pddikti_neo_feeder') Object.assign(newSettings, { id_perguruan_tinggi: form.id_perguruan_tinggi || null, private_hosts: form.private_hosts.split(',').map((s) => s.trim()).filter(Boolean) })
    if (provider.code === 'sister') Object.assign(newSettings, { id_sp: form.id_sp || null, auth_token_path: form.auth_token_path || null, health_check_nidn: form.health_check_nidn || null })
    if (provider.is_mock) Object.assign(newSettings, { simulate: { ...((settings.simulate as Record<string, unknown>) ?? {}), mode: form.simulate_mode } })

    void action.run(async () => {
      const result = await integration.put(`providers/${provider.code}`, {
        environment: form.environment,
        confirm_production: form.confirm_production,
        sandbox_base_url: form.sandbox_base_url || null,
        production_base_url: provider.catalog.sandbox_only ? undefined : form.production_base_url || null,
        api_version: form.api_version || null,
        access_status: form.access_status,
        access_note: form.access_note || null,
        provider_owner: form.provider_owner || null,
        timeout_seconds: Number(form.timeout_seconds),
        retry_max_attempts: Number(form.retry_max_attempts),
        retry_backoff_seconds: form.retry_backoff_seconds.split(',').map((s) => Number(s.trim())).filter((n) => n > 0),
        rate_limit_per_minute: Number(form.rate_limit_per_minute),
        settings: newSettings,
      })
      onSaved()

      return result
    }, (r) => r.message)
  }

  return (
    <Card title="Konfigurasi" description="Perubahan konfigurasi mereset status koneksi — jalankan uji koneksi lagi." className="xl:col-span-2">
      <form className="grid grid-cols-1 gap-3 md:grid-cols-2" onSubmit={submit}>
        <Select label="Environment aktif" value={form.environment} onChange={(e) => set('environment', e.target.value)} options={provider.catalog.sandbox_only ? [{ value: 'sandbox', label: 'Sandbox' }] : [{ value: 'sandbox', label: 'Sandbox / uji coba' }, { value: 'production', label: 'Production' }]} />
        <Select label="Status akses resmi" value={form.access_status} onChange={(e) => set('access_status', e.target.value)} options={ACCESS_OPTIONS} hint="ACCESS_GRANTED hanya setelah lembaga menerbitkan akses resmi." />
        <Input label="Base URL sandbox" value={form.sandbox_base_url} onChange={(e) => set('sandbox_base_url', e.target.value)} hint={provider.catalog.environments.sandbox?.note} />
        {!provider.catalog.sandbox_only && <Input label="Base URL production" value={form.production_base_url} onChange={(e) => set('production_base_url', e.target.value)} hint={provider.catalog.environments.production?.note} />}
        <Input label="Versi API terpasang" value={form.api_version} onChange={(e) => set('api_version', e.target.value)} hint={`Katalog: ${provider.catalog.default_api_version ?? '—'}. Mapping harus versi yang sama.`} />
        <Input label="Pemilik provider (unit/PIC)" value={form.provider_owner} onChange={(e) => set('provider_owner', e.target.value)} />
        <Input label="Timeout (detik)" type="number" value={form.timeout_seconds} onChange={(e) => set('timeout_seconds', e.target.value)} />
        <Input label="Maks. percobaan" type="number" value={form.retry_max_attempts} onChange={(e) => set('retry_max_attempts', e.target.value)} />
        <Input label="Backoff (detik, dipisah koma)" value={form.retry_backoff_seconds} onChange={(e) => set('retry_backoff_seconds', e.target.value)} />
        <Input label="Batas panggilan/menit" type="number" value={form.rate_limit_per_minute} onChange={(e) => set('rate_limit_per_minute', e.target.value)} />
        {provider.code === 'pddikti_neo_feeder' && (
          <>
            <Input label="id_perguruan_tinggi (dari GetProfilPT)" value={form.id_perguruan_tinggi} onChange={(e) => set('id_perguruan_tinggi', e.target.value)} />
            <Input label="Host internal yang boleh HTTP" value={form.private_hosts} onChange={(e) => set('private_hosts', e.target.value)} hint="Neo Feeder di jaringan kampus. Host publik wajib HTTPS." />
          </>
        )}
        {provider.code === 'sister' && (
          <>
            <Input label="id_sp (opsional)" value={form.id_sp} onChange={(e) => set('id_sp', e.target.value)} />
            <Input label="Path token respons /authorize" value={form.auth_token_path} placeholder="token" onChange={(e) => set('auth_token_path', e.target.value)} hint="Verifikasi di sandbox; panduan tidak menuliskan nama kolomnya." />
            <Input label="NIDN uji kesehatan (opsional)" value={form.health_check_nidn} onChange={(e) => set('health_check_nidn', e.target.value)} />
          </>
        )}
        {provider.is_mock && <Select label="Mode simulasi" value={form.simulate_mode} onChange={(e) => set('simulate_mode', e.target.value)} options={['ok', 'auth_fail', 'timeout', 'unavailable', 'version_mismatch'].map((v) => ({ value: v, label: v }))} />}
        <Textarea label="Catatan akses (nomor surat, PIC lembaga)" value={form.access_note} onChange={(e) => set('access_note', e.target.value)} className="md:col-span-2" />
        {needsVerification.length > 0 && (
          <div className="md:col-span-2">
            <p className="mb-1 text-sm font-medium">Kapabilitas terverifikasi di sandbox (boleh dipakai di production)</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {needsVerification.map((c) => (
                <Checkbox key={c.external_entity} label={`${c.external_entity} (${entityLabel(c.internal_entity)})`} checked={form.verified.includes(c.external_entity)}
                  onChange={(e) => set('verified', e.target.checked ? [...form.verified, c.external_entity] : form.verified.filter((v) => v !== c.external_entity))} />
              ))}
            </div>
          </div>
        )}
        {form.environment === 'production' && provider.environment !== 'production' && (
          <Checkbox className="md:col-span-2" label="Saya memahami bahwa production mengirim data nyata setelah batch disetujui." checked={form.confirm_production} onChange={(e) => set('confirm_production', e.target.checked)} />
        )}
        <div className="flex items-center gap-3 md:col-span-2">
          <Button type="submit" disabled={action.busy}>Simpan konfigurasi</Button>
          <Feedback state={action} />
        </div>
      </form>
    </Card>
  )
}

function CredentialsCard({ provider, onChanged }: { provider: ProviderDetail; onChanged: () => void }) {
  const action = useAction()
  const canCreate = usePermission([IP.CREDENTIALS_CREATE, IP.CREDENTIALS_UPDATE])
  const canRevoke = usePermission(IP.CREDENTIALS_DELETE)
  const fields = provider.catalog.credential_fields
  const [environment, setEnvironment] = useState<string>(provider.environment)
  const [type, setType] = useState(provider.catalog.credential_types[0]?.value ?? '')
  const [label, setLabel] = useState('')
  const [secrets, setSecrets] = useState<Record<string, string>>({})
  const [revoking, setRevoking] = useState<MaskedCredential | null>(null)
  const [reason, setReason] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void action.run(async () => {
      const result = await integration.post(`providers/${provider.code}/credentials`, { environment, credential_type: type, label: label || null, secrets })
      setSecrets({})
      setLabel('')
      onChanged()

      return result
    }, (r) => r.message)
  }

  const revoke = () => revoking && void action.run(async () => {
    const result = await integration.post(`credentials/${revoking.id}/revoke`, { reason })
    setRevoking(null)
    setReason('')
    onChanged()

    return result
  }, (r) => r.message)

  return (
    <Card title="Kredensial" description="Disimpan terenkripsi di server. Nilai rahasia tidak pernah ditampilkan kembali — hanya petunjuk tersamar. Jangan gunakan kredensial personal tanpa izin lembaga.">
      <Feedback state={action} />
      <DataTable<MaskedCredential>
        data={provider.credentials ?? []}
        rowKey={(c) => c.id}
        emptyMessage="Belum ada kredensial."
        columns={[
          { header: 'Versi', cell: (c) => <>v{c.version}<span className="block text-xs text-ink-tertiary">{c.label}</span></> },
          { header: 'Environment', cell: (c) => <EnvBadge environment={c.environment} /> },
          { header: 'Jenis', cell: (c) => c.credential_type_label },
          { header: 'Kolom (tersamar)', cell: (c) => <span className="font-mono text-xs">{Object.entries(c.fields).map(([k, v]) => `${k}: ${v.hint}`).join(' · ') || '—'}</span> },
          { header: 'Status', cell: (c) => <StatusBadge status={c.status} label={c.status_label} /> },
          { header: 'Token', cell: (c) => c.has_token ? <span className="text-xs">s.d. {dateTime(c.token_expires_at)}</span> : '—' },
          { header: 'Dibuat', cell: (c) => <span className="text-xs">{dateTime(c.created_at)}</span> },
          { header: '', cell: (c) => c.status === 'active' && canRevoke ? <Button size="sm" variant="ghost" onClick={() => setRevoking(c)}>Cabut</Button> : null },
        ]}
      />
      {canCreate && provider.catalog.credential_types.length > 0 && (
        <form className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 md:grid-cols-3" onSubmit={submit} autoComplete="off">
          <Select label="Environment" value={environment} onChange={(e) => setEnvironment(e.target.value)} options={provider.catalog.sandbox_only ? [{ value: 'sandbox', label: 'Sandbox' }] : [{ value: 'sandbox', label: 'Sandbox' }, { value: 'production', label: 'Production' }]} />
          <Select label="Jenis kredensial" value={type} onChange={(e) => setType(e.target.value)} options={provider.catalog.credential_types} />
          <Input label="Label (opsional)" value={label} onChange={(e) => setLabel(e.target.value)} />
          {fields.map((field) => field === 'username' ? (
            <Input key={field} label={field} autoComplete="off" value={secrets[field] ?? ''} onChange={(e) => setSecrets({ ...secrets, [field]: e.target.value })} />
          ) : (
            <PasswordInput key={field} label={field} autoComplete="new-password" value={secrets[field] ?? ''} onChange={(e) => setSecrets({ ...secrets, [field]: e.target.value })} />
          ))}
          <div className="flex items-end md:col-span-3">
            <Button type="submit" disabled={action.busy}><ShieldCheck className="mr-1 h-4 w-4" />Simpan (merotasi kredensial aktif)</Button>
          </div>
        </form>
      )}
      <Modal open={revoking !== null} onClose={() => setRevoking(null)} title="Cabut kredensial">
        <div className="space-y-3">
          <p className="text-sm">Rahasia & token versi {revoking?.version} akan dihapus permanen. Integrasi berhenti sampai kredensial baru disimpan.</p>
          <Textarea label="Alasan (wajib, tercatat di audit)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRevoking(null)}>Batal</Button>
            <Button variant="danger" disabled={reason.trim().length < 5 || action.busy} onClick={revoke}>Cabut</Button>
          </div>
        </div>
      </Modal>
    </Card>
  )
}
