import { useState } from 'react'
import { Activity, AlertTriangle, CheckCircle2, Plus, Trash2, XCircle } from 'lucide-react'
import { pmbAdmin } from '@/pmb/api/admin'
import type { Paginated } from '@/pmb/api/types'
import { useLoad } from '@/pmb/components/useLoad'
import { describeError } from '@/pmb/components/useAction'
import { AdminList } from '@/pmb/components/AdminList'
import { ReasonDialog } from '@/pmb/components/ReasonDialog'
import { AdminPage, P } from '@/pmb/components/admin'
import { usePermission } from '@/hooks/usePermission'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, type BadgeVariant } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { Alert } from '@/components/ui/Alert'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { StatCard } from '@/components/ui/StatCard'
import { DataTable } from '@/components/ui/DataTable'
import { dateTime } from '@/pmb/lib/format'
import type { NormalizedApiError } from '@/services/api'

// ------------------------------------------------------------------ Akun petugas (audit 4.6)

interface StaffGrant { role_id: string; role: string; slug: string; scope_type: string | null; scope_id: string | null; scope_label: string }
interface StaffRow { id: string; name: string; email: string; status: 'active' | 'suspended'; must_change_password: boolean; roles: StaffGrant[]; other_roles: number; can_manage_account: boolean | null; is_self: boolean }
interface RoleOption { id: string; name: string; slug: string; is_system: boolean; permissions: string[]; grantable: boolean; missing_permissions: string[]; scoped_only: boolean }
interface StaffOptions { roles: RoleOption[]; study_programs: Array<{ id: string; name: string; faculty_id: string }>; faculties: Array<{ id: string; name: string }> }
interface GrantDraft { role_id: string; scope_type: '' | 'study_program' | 'faculty'; scope_id: string }

type StaffAction = 'suspend' | 'activate' | 'reset-access' | 'revoke-access'

const STAFF_ACTIONS: Record<StaffAction, { title: string; description: string; confirm: string }> = {
  suspend: { title: 'Tangguhkan akun', description: 'Akun tidak dapat mengakses universitas ini sampai diaktifkan kembali. Sesi aktif diputus bila akun tidak terdaftar di universitas lain. Role tetap tersimpan.', confirm: 'Tangguhkan' },
  activate: { title: 'Aktifkan kembali', description: 'Akun dapat kembali mengakses PMB dengan role yang tersimpan.', confirm: 'Aktifkan' },
  'reset-access': { title: 'Reset akses', description: 'Sesi aktif diputus dan tautan untuk menetapkan kata sandi baru dikirim ke email akun. Kata sandi tidak pernah ditampilkan ke admin.', confirm: 'Reset akses' },
  'revoke-access': { title: 'Cabut seluruh akses PMB', description: 'Semua role PMB akun ini dicabut. Bila akun tidak memiliki role lain di universitas ini, keanggotaannya ikut dinonaktifkan.', confirm: 'Cabut akses' },
}

/** Akun petugas PMB: buat, role & scope prodi/fakultas, status, reset akses — tanpa eskalasi hak. */
export function StaffAccountsPage() {
  const canManage = usePermission('pmb_staff.update')
  const options = useLoad(() => pmbAdmin.get<StaffOptions>('staff-accounts/options'), [])
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null)
  const [pending, setPending] = useState<{ row: StaffRow; action: StaffAction } | null>(null)
  const [notice, setNotice] = useState<{ variant: 'success' | 'warning'; text: string } | null>(null)
  const refresh = () => setReload((n) => n + 1)

  return (
    <AdminPage title="Akun Petugas PMB" description="Kelola siapa yang dapat mengakses PMB dan pada prodi mana. Anda hanya dapat memberikan role yang seluruh izinnya Anda miliki sendiri." trail={[{ label: 'Akun petugas' }]}
      actions={canManage && <Button leftIcon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Tambah petugas</Button>}>
      {options.error && <Alert variant="danger">{options.error.message}</Alert>}
      {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}
      <AdminList<StaffRow> path="staff-accounts" reloadKey={reload} rowKey={(r) => r.id} itemLabel="petugas"
        filters={[
          { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Aktif' }, { value: 'suspended', label: 'Ditangguhkan' }] },
          { name: 'role_id', label: 'Role', type: 'select', options: (options.data?.roles ?? []).map((r) => ({ value: r.id, label: r.name })) },
        ]}
        columns={[
          { header: 'Petugas', cell: (r) => <div><p className="font-medium">{r.name}{r.is_self && <span className="ml-1 text-xs text-ink-secondary">(Anda)</span>}</p><p className="text-xs text-ink-secondary">{r.email}</p>{r.must_change_password && <p className="text-xs text-amber-600">Belum menetapkan kata sandi</p>}</div> },
          { header: 'Role & scope', cell: (r) => <div className="flex flex-wrap gap-1">{r.roles.map((g) => <Badge key={`${g.role_id}-${g.scope_id ?? 'all'}`} variant="info">{g.role} · {g.scope_label}</Badge>)}{r.other_roles > 0 && <Badge>+{r.other_roles} role non-PMB</Badge>}</div> },
          { header: 'Status', cell: (r) => <Badge variant={r.status === 'active' ? 'success' : 'warning'}>{r.status === 'active' ? 'Aktif' : 'Ditangguhkan'}</Badge> },
          {
            header: '', cell: (r) => canManage && !r.is_self && (
              <div className="flex flex-wrap justify-end gap-1">
                <Button size="sm" variant="outline" onClick={() => setEditing(r)}>Ubah</Button>
                {r.can_manage_account
                  ? <>
                      <Button size="sm" variant="ghost" onClick={() => setPending({ row: r, action: r.status === 'active' ? 'suspend' : 'activate' })}>{r.status === 'active' ? 'Tangguhkan' : 'Aktifkan'}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPending({ row: r, action: 'reset-access' })}>Reset akses</Button>
                    </>
                  : <span className="self-center text-xs text-ink-secondary" title="Akun ini memiliki hak di luar hak Anda; hanya role PMB-nya yang dapat Anda kelola.">Akun dikelola pihak lain</span>}
                <Button size="sm" variant="ghost" onClick={() => setPending({ row: r, action: 'revoke-access' })}>Cabut akses</Button>
              </div>
            ),
          },
        ]} />

      {editing && options.data && <StaffDialog options={options.data} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(text) => { setEditing(null); refresh(); setNotice({ variant: 'success', text }) }} />}
      <ReasonDialog open={pending !== null} title={pending ? `${STAFF_ACTIONS[pending.action].title}: ${pending.row.name}` : ''} description={pending ? STAFF_ACTIONS[pending.action].description : ''}
        confirmLabel={pending ? STAFF_ACTIONS[pending.action].confirm : ''} onClose={() => setPending(null)}
        onConfirm={async (v) => {
          if (!pending) return
          const result = await pmbAdmin.post<{ link?: string } | null>(`staff-accounts/${pending.row.id}/${pending.action}`, v)
          refresh()
          setNotice(pending.action === 'reset-access' && result?.link !== 'sent'
            ? { variant: 'warning', text: result?.link === 'throttled' ? 'Sesi diputus. Tautan baru saja dikirim sebelumnya; coba lagi beberapa menit lagi.' : 'Sesi diputus, tetapi tautan kata sandi gagal dikirim. Periksa konfigurasi email di Operasional Sistem.' }
            : { variant: 'success', text: `${STAFF_ACTIONS[pending.action].title} berhasil untuk ${pending.row.name}.` })
        }} />
    </AdminPage>
  )
}

function StaffDialog({ options, row, onClose, onSaved }: { options: StaffOptions; row: StaffRow | null; onClose: () => void; onSaved: (message: string) => void }) {
  const [name, setName] = useState(row?.name ?? '')
  const [email, setEmail] = useState(row?.email ?? '')
  const [reason, setReason] = useState('')
  const [grants, setGrants] = useState<GrantDraft[]>(row ? row.roles.map((g) => ({ role_id: g.role_id, scope_type: (g.scope_type ?? '') as GrantDraft['scope_type'], scope_id: g.scope_id ?? '' })) : [{ role_id: '', scope_type: '', scope_id: '' }])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const roleById = new Map(options.roles.map((r) => [r.id, r]))
  const update = (i: number, patch: Partial<GrantDraft>) => setGrants(grants.map((g, j) => (j === i ? { ...g, ...patch } : g)))

  const submit = async () => {
    setBusy(true)
    setError(null)
    const roles = grants.filter((g) => g.role_id !== '').map((g) => ({ role_id: g.role_id, scope_type: g.scope_type === '' ? null : g.scope_type, scope_id: g.scope_type === '' ? null : g.scope_id }))

    try {
      if (row) {
        await pmbAdmin.patch(`staff-accounts/${row.id}`, { ...(name !== row.name ? { name } : {}), roles, reason })
        onSaved('Akun petugas diperbarui.')
      } else {
        const created = await pmbAdmin.post<{ existing_user: boolean; invite: string }>('staff-accounts', { name, email, roles }, { idempotent: true })
        onSaved(created.existing_user ? 'Akun yang sudah ada ditambahkan sebagai petugas PMB (kata sandinya tidak diubah).' : created.invite === 'sent' ? 'Akun dibuat. Tautan untuk menetapkan kata sandi dikirim ke email petugas.' : 'Akun dibuat, tetapi email undangan gagal dikirim. Gunakan "Reset akses" setelah email dikonfigurasi.')
      }
    } catch (err) {
      setError(describeError(err as NormalizedApiError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={row ? `Ubah petugas: ${row.name}` : 'Tambah petugas PMB'} className="max-w-3xl">
      <div className="flex flex-col gap-4">
        {error && <Alert variant="danger">{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Nama lengkap *" value={name} onChange={(e) => setName(e.target.value)} disabled={row !== null && row.can_manage_account === false} />
          <Input label="Email *" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={row !== null} hint={row ? undefined : 'Bila email sudah terdaftar, akun tersebut ditambahkan tanpa mengubah kata sandinya.'} />
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Role & scope</p>
          {grants.map((g, i) => {
            const role = roleById.get(g.role_id)

            return (
              <div key={i} className="grid items-end gap-2 rounded-lg border border-border p-2 sm:grid-cols-[2fr_1fr_2fr_auto]">
                <Select label="Role" placeholder="Pilih role" value={g.role_id} onChange={(e) => update(i, { role_id: e.target.value })}
                  options={options.roles.map((r) => ({ value: r.id, label: r.grantable ? r.name : `${r.name} — tidak dapat Anda berikan`, disabled: !r.grantable && r.id !== g.role_id }))} />
                <Select label="Scope" value={g.scope_type} onChange={(e) => update(i, { scope_type: e.target.value as GrantDraft['scope_type'], scope_id: '' })}
                  options={[{ value: '', label: 'Seluruh universitas' }, { value: 'faculty', label: 'Fakultas' }, { value: 'study_program', label: 'Program studi' }]} />
                {g.scope_type === '' ? <p className="pb-2 text-xs text-ink-secondary">{role?.scoped_only ? 'Scope Anda terbatas: pilih fakultas/prodi.' : 'Berlaku untuk semua prodi.'}</p> : (
                  <Select label={g.scope_type === 'faculty' ? 'Fakultas' : 'Program studi'} placeholder="Pilih" value={g.scope_id} onChange={(e) => update(i, { scope_id: e.target.value })}
                    options={(g.scope_type === 'faculty' ? options.faculties : options.study_programs).map((o) => ({ value: o.id, label: o.name }))} />
                )}
                <Button variant="ghost" size="sm" aria-label="Hapus baris" disabled={grants.length === 1} onClick={() => setGrants(grants.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
                {role && !role.grantable && <p className="text-xs text-red-600 sm:col-span-4">Anda tidak memiliki izin: {role.missing_permissions.join(', ')}. Role ini hanya dapat diberikan/dicabut oleh pemegang izin tersebut.</p>}
              </div>
            )
          })}
          <div><Button size="sm" variant="outline" leftIcon={<Plus className="size-4" />} onClick={() => setGrants([...grants, { role_id: '', scope_type: '', scope_id: '' }])}>Tambah role</Button></div>
        </div>
        {row && <Textarea label="Alasan perubahan *" value={reason} onChange={(e) => setReason(e.target.value)} hint="Dicatat di log audit." />}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button isLoading={busy} onClick={submit} disabled={name.trim() === '' || (!row && email.trim() === '') || grants.every((g) => g.role_id === '') || (row !== null && reason.trim().length < 5)}>{row ? 'Simpan perubahan' : 'Buat akun'}</Button>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Operasional sistem

interface ReadinessCheck { key: string; label: string; status: 'ok' | 'warn' | 'fail'; message: string }
interface Readiness { ready: boolean; summary: { ok: number; warn: number; fail: number }; checks: ReadinessCheck[] }
interface OutboxRow { id: string; event_type: string; aggregate_type: string | null; aggregate_id: string | null; event_key: string | null; status: string; attempts: number; available_at: string | null; dispatched_at: string | null; last_error: string | null; created_at: string | null }
type OutboxCounts = { pending: number; dispatched: number; failed: number; overdue: number }

const CHECK_BADGE: Record<ReadinessCheck['status'], { variant: BadgeVariant; label: string }> = {
  ok: { variant: 'success', label: 'OK' }, warn: { variant: 'warning', label: 'Perhatian' }, fail: { variant: 'danger', label: 'Gagal' },
}

/** Gerbang kesiapan produksi (tanpa menampilkan rahasia) & pemantauan outbox. */
export function SystemOperationsPage() {
  const readiness = useLoad(() => pmbAdmin.get<Readiness>('system/readiness'), [])
  const canRetry = usePermission(P.CONFIG_MANAGE)
  const [counts, setCounts] = useState<OutboxCounts | null>(null)
  const [reload, setReload] = useState(0)
  const [retrying, setRetrying] = useState<OutboxRow | null>(null)
  const r = readiness.data

  return (
    <AdminPage title="Operasional Sistem PMB" description="Kesiapan konfigurasi produksi dan antrean proses latar (notifikasi, bukti pendaftaran, konversi)." trail={[{ label: 'Operasional' }]}
      actions={<Button variant="outline" onClick={() => { readiness.reload(); setReload((n) => n + 1) }}>Muat ulang</Button>}>
      {readiness.error && <Alert variant="danger">{readiness.error.message}</Alert>}
      {r && (
        <Card title="Kesiapan produksi" description={r.ready ? 'Tidak ada pemeriksaan yang gagal. Pemeriksaan berstatus "Perhatian" tetap perlu ditinjau sebelum go-live.' : 'Ada pemeriksaan yang gagal — sistem belum siap produksi.'}>
          <div className="mb-3 flex flex-wrap gap-2">
            <Badge variant={r.ready ? 'success' : 'danger'}>{r.ready ? 'Siap (tanpa kegagalan)' : 'Belum siap'}</Badge>
            <Badge variant="success"><CheckCircle2 className="mr-1 inline size-3" />{r.summary.ok} OK</Badge>
            <Badge variant="warning"><AlertTriangle className="mr-1 inline size-3" />{r.summary.warn} perhatian</Badge>
            <Badge variant="danger"><XCircle className="mr-1 inline size-3" />{r.summary.fail} gagal</Badge>
          </div>
          <DataTable<ReadinessCheck> rowKey={(c) => c.key} data={r.checks} columns={[
            { header: 'Pemeriksaan', cell: (c) => c.label },
            { header: 'Status', cell: (c) => <Badge variant={CHECK_BADGE[c.status].variant}>{CHECK_BADGE[c.status].label}</Badge> },
            { header: 'Keterangan', cell: (c) => <span className="text-sm text-ink-secondary">{c.message}</span> },
          ]} />
        </Card>
      )}

      {counts && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Menunggu" value={String(counts.pending)} icon={Activity} caption={`${counts.overdue} tertunda > 10 menit`} />
          <StatCard label="Gagal permanen" value={String(counts.failed)} icon={XCircle} caption="Perlu ditinjau & dikirim ulang" />
          <StatCard label="Terkirim" value={String(counts.dispatched)} icon={CheckCircle2} />
          <StatCard label="Tertunda > 10 menit" value={String(counts.overdue)} icon={AlertTriangle} caption={counts.overdue > 0 ? 'Periksa cron pmb:tick' : 'Normal'} />
        </div>
      )}
      <AdminList<OutboxRow> path="system/outbox" reloadKey={reload} search={false} rowKey={(o) => o.id} itemLabel="event"
        onLoaded={(res) => setCounts((res as Paginated<OutboxRow> & { meta: { counts?: OutboxCounts } }).meta.counts ?? null)}
        filters={[{ name: 'status', label: 'Status', type: 'select', options: [{ value: 'pending', label: 'Menunggu' }, { value: 'failed', label: 'Gagal' }, { value: 'dispatched', label: 'Terkirim' }] }]}
        columns={[
          { header: 'Event', cell: (o) => <div><p className="font-mono text-xs">{o.event_type}</p>{o.event_key && <p className="text-xs text-ink-secondary">{o.event_key}</p>}</div> },
          { header: 'Status', cell: (o) => <Badge variant={o.status === 'failed' ? 'danger' : o.status === 'pending' ? 'warning' : 'success'}>{o.status}</Badge> },
          { header: 'Percobaan', cell: (o) => o.attempts },
          { header: 'Dijadwalkan', cell: (o) => dateTime(o.available_at) },
          { header: 'Galat terakhir', cell: (o) => <span className="line-clamp-2 max-w-md text-xs text-ink-secondary" title={o.last_error ?? ''}>{o.last_error ?? '—'}</span> },
          { header: '', cell: (o) => canRetry && o.status === 'failed' && <Button size="sm" variant="outline" onClick={() => setRetrying(o)}>Kirim ulang</Button> },
        ]} />
      <ReasonDialog open={retrying !== null} title="Kirim ulang event" description="Event dikembalikan ke antrean dan diproses pada putaran pmb:tick berikutnya. Pastikan penyebab kegagalan sudah diperbaiki." confirmLabel="Kirim ulang"
        onClose={() => setRetrying(null)} onConfirm={async (v) => { if (retrying) await pmbAdmin.post(`system/outbox/${retrying.id}/retry`, v); setReload((n) => n + 1) }} />
    </AdminPage>
  )
}
