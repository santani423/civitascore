import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BadgeCheck, CircleDollarSign, FileCheck2, GraduationCap, UserPlus, Users } from 'lucide-react'
import { pmbAdmin } from '@/pmb/api/admin'
import { useLoad } from '@/pmb/components/useLoad'
import { AdminPage, Can, P, useLookups, options } from '@/pmb/components/admin'
import { StatCard } from '@/components/ui/StatCard'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { Alert } from '@/components/ui/Alert'
import { DataTable } from '@/components/ui/DataTable'
import { money } from '@/pmb/lib/format'
import { codeLabel, statusLabel } from '@/pmb/lib/labels'
import { PMB } from '@/pmb/routes'

interface Summary {
  kpi_01_accounts: number
  kpi_02_verified_accounts: number
  kpi_03_applications: number
  kpi_04_submitted: number
  kpi_06_incomplete: number
  kpi_07_documents_pending: number
  kpi_08_registration_payment: { by_status: Record<string, number>; paid_percent: number | null }
  kpi_09_selection_participants: number
  kpi_10_decisions: Record<string, number>
  kpi_11_re_registration: Record<string, number>
  kpi_12_conversion: Record<string, number | null>
  kpi_13_quota: Array<{ quota_id: string; program: string; path: string; system: string; capacity: number; accepted: number; enrolled: number; attainment: number | null }>
  kpi_14_revenue: { total: string; by_type: Record<string, string>; by_channel: Record<string, string>; refunded: string; initial_tuition_receivable: string }
  kpi_17_info_sources: Array<{ info_source: string; submitted: number; enrolled: number; conversion: number }>
  kpi_18_verification_sla: { median_hours: number | null; p90_hours: number | null; sample: number }
  kpi_19_pddikti_completeness: { percent: number | null; enrolled: number; complete: number }
  funnel: Array<{ stage: string; value: number }>
  kpi_05_by_path: Record<string, number>
  kpi_05_by_wave: Record<string, number>
  kpi_05_by_program_first_choice: Record<string, number>
  kpi_05_by_program_any_choice: Record<string, number>
  kpi_05_labels?: { paths: Record<string, string>; waves: Record<string, string>; programs: Record<string, string> }
}

type Filters = { period_id: string; admission_path_id: string; faculty_id: string; study_program_id: string; choice: string }

const COMPARE_METRICS: Record<string, string> = {
  submitted: 'Formulir terkirim', accounts: 'Akun', applications: 'Pendaftaran dibuat', paid: 'Bayar pendaftaran', verified: 'Terverifikasi', accepted: 'Diterima', enrolled: 'Resmi mahasiswa',
}

/*
 * Palet kategorikal 5 slot (urutan tetap, divalidasi CVD/normal-vision untuk
 * latar terang & gelap). Warna melekat ke periode saat dipilih — tidak dicat
 * ulang ketika periode lain dihapus. Kontras < 3:1 di mode terang ditebus
 * legenda, tooltip, dan tampilan tabel.
 */
const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac']
const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b']

const FUNNEL: Record<string, string> = { accounts: 'Akun', submitted: 'Formulir terkirim', paid: 'Bayar pendaftaran', verified: 'Terverifikasi', accepted: 'Diterima', enrolled: 'Resmi mahasiswa' }

/** ADM-01/06 Dashboard PMB: KPI, funnel, tren harian, capaian kuota (ber-scope). */
export function DashboardPage() {
  const lookups = useLookups()
  const [filters, setFilters] = useState<Filters>({ period_id: '', admission_path_id: '', faculty_id: '', study_program_id: '', choice: 'first' })
  const key = JSON.stringify(filters)
  const summary = useLoad(() => pmbAdmin.get<Summary>('dashboard/summary', filters), [key])
  const today = new Date()
  const from = new Date(today.getTime() - 29 * 86_400_000).toISOString().slice(0, 10)
  const trend = useLoad(() => pmbAdmin.get<Record<string, Array<{ date: string; value: number }>>>('dashboard/trend', { ...filters, from, to: today.toISOString().slice(0, 10) }), [key])
  const s = summary.data
  const chart = (trend.data?.submitted ?? []).map((point, i) => ({ date: point.date.slice(5), Akun: trend.data?.accounts?.[i]?.value ?? 0, Terkirim: point.value, Bayar: trend.data?.paid?.[i]?.value ?? 0, Mahasiswa: trend.data?.enrolled?.[i]?.value ?? 0 }))
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  const programs = (lookups?.study_programs ?? []).filter((p) => filters.faculty_id === '' || p.faculty_id === filters.faculty_id)
  const labels = s?.kpi_05_labels

  return (
    <AdminPage title="Dashboard PMB" description="Ringkasan penerimaan mahasiswa baru. Data mengikuti scope prodi Anda.">
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select label="Periode" options={options(lookups?.periods, (p) => p.name)} placeholder="Semua periode" value={filters.period_id} onChange={(e) => set({ period_id: e.target.value })} />
          <Select label="Jalur" options={options(lookups?.admission_paths, (p) => p.name)} placeholder="Semua jalur" value={filters.admission_path_id} onChange={(e) => set({ admission_path_id: e.target.value })} />
          <Select label="Fakultas" options={options(lookups?.faculties, (f) => f.name)} placeholder="Semua fakultas" value={filters.faculty_id} onChange={(e) => set({ faculty_id: e.target.value, study_program_id: '' })} />
          <Select label="Program studi" options={programs.map((p) => ({ value: p.id, label: p.name }))} placeholder="Semua prodi" value={filters.study_program_id} onChange={(e) => set({ study_program_id: e.target.value })} />
          <Select label="Hitung pilihan" options={[{ value: 'first', label: 'Pilihan pertama' }, { value: 'any', label: 'Pilihan mana pun' }]} value={filters.choice} onChange={(e) => set({ choice: e.target.value })} />
        </div>
        {Object.entries(filters).some(([k, v]) => k !== 'choice' && v !== '') && <button type="button" className="mt-2 text-sm text-primary" onClick={() => setFilters({ period_id: '', admission_path_id: '', faculty_id: '', study_program_id: '', choice: 'first' })}>Hapus filter</button>}
      </Card>
      {summary.error && <Alert variant="danger">{summary.error.message}</Alert>}
      {s && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard label="Akun pendaftar" value={String(s.kpi_01_accounts)} icon={UserPlus} caption={`${s.kpi_02_verified_accounts} terverifikasi`} />
            <StatCard label="Formulir terkirim" value={String(s.kpi_04_submitted)} icon={FileCheck2} caption={`${s.kpi_06_incomplete} draf belum dikirim`} />
            <StatCard label="Bayar pendaftaran" value={`${s.kpi_08_registration_payment.paid_percent ?? 0}%`} icon={CircleDollarSign} caption={`${s.kpi_08_registration_payment.by_status.paid ?? 0} lunas`} />
            <StatCard label="Peserta seleksi" value={String(s.kpi_09_selection_participants)} icon={Users} caption={`${s.kpi_07_documents_pending} dokumen menunggu tinjauan`} />
            <StatCard label="Diterima" value={String(s.kpi_10_decisions.accepted ?? 0)} icon={BadgeCheck} caption={`${s.kpi_10_decisions.waitlisted ?? 0} cadangan · ${s.kpi_10_decisions.rejected ?? 0} tidak diterima`} />
            <StatCard label="Resmi mahasiswa" value={String(s.kpi_11_re_registration.enrolled ?? 0)} icon={GraduationCap} caption={`Yield ${s.kpi_12_conversion.yield ?? 0}%`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Funnel">
              <div className="space-y-2">
                {s.funnel.map((f) => {
                  const max = Math.max(1, ...s.funnel.map((x) => x.value))

                  return <div key={f.stage}><div className="flex justify-between text-sm"><span>{FUNNEL[f.stage] ?? f.stage}</span><span className="font-medium">{f.value}</span></div><div className="h-2 rounded bg-surface-hover"><div className="h-2 rounded bg-primary" style={{ width: `${(f.value / max) * 100}%` }} /></div></div>
                })}
              </div>
            </Card>
            <Card title="Tren 30 hari">
              <div className="h-64">
                <ResponsiveContainer>
                  <LineChart data={chart}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" fontSize={11} />
                    <YAxis allowDecimals={false} fontSize={11} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="Akun" stroke="#94a3b8" dot={false} />
                    <Line type="monotone" dataKey="Terkirim" stroke="#0f766e" dot={false} />
                    <Line type="monotone" dataKey="Bayar" stroke="#d97706" dot={false} />
                    <Line type="monotone" dataKey="Mahasiswa" stroke="#2563eb" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <BarList title="Formulir terkirim per jalur" data={s.kpi_05_by_path} labels={labels?.paths} />
            <BarList title={`Per prodi (${filters.choice === 'any' ? 'pilihan mana pun' : 'pilihan pertama'})`} data={filters.choice === 'any' ? s.kpi_05_by_program_any_choice : s.kpi_05_by_program_first_choice} labels={labels?.programs} limit={10} />
            <BarList title="Per gelombang" data={s.kpi_05_by_wave} labels={labels?.waves} />
          </div>
          <Card title="Capaian kuota" noPadding>
            <DataTable rowKey={(r) => r.quota_id} data={s.kpi_13_quota} emptyMessage="Belum ada kuota." columns={[
              { header: 'Prodi', cell: (r) => r.program }, { header: 'Jalur', cell: (r) => r.path }, { header: 'Sistem', cell: (r) => r.system },
              { header: 'Kapasitas', cell: (r) => r.capacity }, { header: 'Diterima aktif', cell: (r) => r.accepted }, { header: 'Mahasiswa', cell: (r) => r.enrolled },
              { header: 'Capaian', cell: (r) => (r.attainment === null ? '—' : `${r.attainment}%`) },
            ]} />
          </Card>
          <div className="grid gap-4 lg:grid-cols-3">
            <Can permission={P.PAYMENTS_READ}>
              <Card title="Pendapatan PMB">
                <p className="text-2xl font-semibold">{money(s.kpi_14_revenue.total)}</p>
                <ul className="mt-2 space-y-1 text-sm text-ink-secondary">
                  {Object.entries(s.kpi_14_revenue.by_type).map(([k, v]) => <li key={k}>{statusLabel(k)}: {money(v)}</li>)}
                  <li>Piutang biaya awal: {money(s.kpi_14_revenue.initial_tuition_receivable)}</li>
                  <li>Refund: {money(s.kpi_14_revenue.refunded)}</li>
                </ul>
              </Card>
            </Can>
            <Card title="Verifikasi (SLA)">
              <p className="text-sm">Median: <strong>{s.kpi_18_verification_sla.median_hours ?? '—'} jam</strong></p>
              <p className="text-sm">P90: <strong>{s.kpi_18_verification_sla.p90_hours ?? '—'} jam</strong> ({s.kpi_18_verification_sla.sample} aplikasi)</p>
              <Link to={PMB.admin.verification} className="mt-2 inline-block text-sm text-primary">Buka antrean verifikasi</Link>
            </Card>
            <Card title="Sumber informasi">
              <ul className="space-y-1 text-sm">{s.kpi_17_info_sources.slice(0, 6).map((r) => <li key={r.info_source} className="flex justify-between"><span>{codeLabel('info_source', r.info_source)}</span><span>{r.submitted} ({r.conversion}%)</span></li>)}</ul>
              <p className="mt-2 text-xs text-ink-tertiary">Kelengkapan PDDikti: {s.kpi_19_pddikti_completeness.percent ?? 0}%</p>
            </Card>
          </div>
        </>
      )}
      <PeriodComparison periods={lookups?.periods ?? []} />
    </AdminPage>
  )
}

/** Sebaran per kategori sebagai batang horizontal (satu seri: satu warna, angka di teks). */
function BarList({ title, data, labels, limit = 8 }: { title: string; data: Record<string, number>; labels?: Record<string, string>; limit?: number }) {
  const rows = Object.entries(data).map(([id, value]) => ({ id, label: labels?.[id] ?? 'Tidak diketahui', value })).sort((a, b) => b.value - a.value)
  const shown = rows.slice(0, limit)
  const rest = rows.slice(limit).reduce((sum, r) => sum + r.value, 0)
  const max = Math.max(1, ...rows.map((r) => r.value))
  const total = rows.reduce((sum, r) => sum + r.value, 0)

  return (
    <Card title={title} description={`${total} formulir terkirim`}>
      {rows.length === 0 ? <p className="text-sm text-ink-secondary">Belum ada data.</p> : (
        <ul className="space-y-2">
          {shown.map((r) => (
            <li key={r.id} title={`${r.label}: ${r.value} (${Math.round((r.value / Math.max(1, total)) * 100)}%)`}>
              <div className="flex justify-between gap-2 text-sm"><span className="truncate">{r.label}</span><span className="font-medium tabular-nums">{r.value}</span></div>
              <div className="h-2 rounded bg-surface-hover"><div className="h-2 rounded bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></div>
            </li>
          ))}
          {rest > 0 && <li className="text-xs text-ink-secondary">Lainnya ({rows.length - limit} kategori): {rest}</li>}
        </ul>
      )}
    </Card>
  )
}

/** KPI-16: perbandingan antarperiode pada hari ke-n sejak gelombang pertama dibuka. */
function PeriodComparison({ periods }: { periods: Array<{ id: string; code: string; name: string }> }) {
  // Slot warna dikunci saat periode dipilih; menghapus satu periode tidak mengubah warna yang lain.
  const [selected, setSelected] = useState<Array<{ id: string; slot: number }>>([])
  const [metric, setMetric] = useState('submitted')
  const [maxDay, setMaxDay] = useState(60)
  const [asTable, setAsTable] = useState(false)
  const ids = selected.map((p) => p.id)
  const params = Object.fromEntries([...ids.map((id, i) => [`period_ids[${i}]`, id]), ['metric', metric], ['max_day', maxDay]])
  const data = useLoad(() => (ids.length === 0 ? Promise.resolve({} as Record<string, Array<{ day: number; value: number }>>) : pmbAdmin.get<Record<string, Array<{ day: number; value: number }>>>('dashboard/comparison', params)), [ids.join(','), metric, maxDay])
  const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  const palette = dark ? SERIES_DARK : SERIES_LIGHT
  const byCode = new Map(periods.map((p) => [p.code, p]))
  const series = Object.keys(data.data ?? {})
  const days = [...new Set(series.flatMap((code) => (data.data?.[code] ?? []).map((p) => p.day)))].sort((a, b) => a - b)
  const rows = days.map((day) => ({ day: `H+${day}`, ...Object.fromEntries(series.map((code) => [code, data.data?.[code]?.find((p) => p.day === day)?.value ?? null])) }))
  const colorOf = (code: string) => palette[selected.find((p) => p.id === byCode.get(code)?.id)?.slot ?? 0]
  const toggle = (id: string) => {
    if (ids.includes(id)) return setSelected(selected.filter((p) => p.id !== id))
    const used = new Set(selected.map((p) => p.slot))
    const slot = [0, 1, 2, 3, 4].find((n) => !used.has(n))
    if (slot !== undefined) setSelected([...selected, { id, slot }])
  }

  return (
    <Card title="Perbandingan antarperiode" description="Kumulatif per hari sejak gelombang pertama dibuka (H+n), dari snapshot harian. Pilih hingga 5 periode.">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Select label="Metrik" options={Object.entries(COMPARE_METRICS).map(([value, label]) => ({ value, label }))} value={metric} onChange={(e) => setMetric(e.target.value)} />
        <Select label="Rentang" options={[30, 60, 90, 120, 180].map((d) => ({ value: String(d), label: `${d} hari` }))} value={String(maxDay)} onChange={(e) => setMaxDay(Number(e.target.value))} />
        <button type="button" className="h-10 text-sm text-primary" onClick={() => setAsTable(!asTable)}>{asTable ? 'Tampilkan grafik' : 'Tampilkan tabel'}</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        {periods.map((p) => {
          const chosen = selected.find((x) => x.id === p.id)

          return (
            <button key={p.id} type="button" onClick={() => toggle(p.id)} disabled={!chosen && selected.length >= 5} aria-pressed={Boolean(chosen)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm disabled:opacity-50 ${chosen ? 'border-primary' : 'border-border'}`}>
              {chosen && <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: palette[chosen.slot] }} aria-hidden />}
              {p.name}
            </button>
          )
        })}
      </div>
      {ids.length === 0 ? <p className="text-sm text-ink-secondary">Pilih periode untuk dibandingkan.</p>
        : data.error ? <Alert variant="danger">{data.error.message}</Alert>
          : rows.length === 0 ? <Alert variant="info">Belum ada snapshot harian untuk periode ini. Snapshot dibuat tiap malam oleh penjadwal harian (pmb:daily); periode baru tampil mulai esok hari.</Alert>
            : asTable ? (
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-sm"><thead><tr><th className="text-left">Hari</th>{series.map((code) => <th key={code} className="text-right">{code}</th>)}</tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.day} className="border-t border-border"><td>{r.day}</td>{series.map((code) => <td key={code} className="text-right tabular-nums">{(r as Record<string, unknown>)[code] as number ?? '—'}</td>)}</tr>)}</tbody></table>
              </div>
            ) : (
              <div className="h-72">
                <ResponsiveContainer>
                  <LineChart data={rows}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="day" fontSize={11} minTickGap={24} />
                    <YAxis allowDecimals={false} fontSize={11} />
                    <Tooltip />
                    <Legend />
                    {series.map((code) => <Line key={code} type="monotone" dataKey={code} name={byCode.get(code)?.name ?? code} stroke={colorOf(code)} strokeWidth={2} dot={false} connectNulls />)}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
    </Card>
  )
}
