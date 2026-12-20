import { StatusBadge } from '@/integrasi/components'
import type { CallLog } from '@/integrasi/types'
import { dateTime } from '@/pmb/lib/format'

/** Label & helper non-komponen Integration Center (dipisah agar fast refresh tetap bekerja). */
export const ENTITY_LABELS: Record<string, string> = {
  student: 'Mahasiswa (biodata)',
  student_registration: 'Riwayat pendidikan mahasiswa',
  curriculum: 'Kurikulum',
  course: 'Mata kuliah',
  class_section: 'Kelas kuliah',
  class_lecturer: 'Dosen pengajar kelas',
  krs_item: 'Peserta kelas (KRS)',
  grade: 'Nilai perkuliahan',
  student_term_activity: 'Aktivitas kuliah (AKM)',
  graduation: 'Kelulusan',
  lecturer: 'Dosen',
  lecturer_activity: 'Tridharma dosen',
  lecturer_certification: 'Sertifikasi dosen',
}

export const entityLabel = (entity: string) => ENTITY_LABELS[entity] ?? entity

/** Ubah isian filter menjadi payload API (ids → array). */
export function filterPayload(value: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, raw] of Object.entries(value)) {
    const trimmed = raw.trim()
    if (trimmed === '') continue
    out[key] = key === 'ids' ? trimmed.split(',').map((s) => s.trim()).filter(Boolean) : trimmed
  }

  return out
}

export function logColumns() {
  return [
    { header: 'Waktu', cell: (l: CallLog) => <span className="text-xs">{dateTime(l.created_at)}</span> },
    { header: 'Operasi', cell: (l: CallLog) => <><span className="font-mono text-xs">{l.operation}</span><span className="block text-xs text-ink-tertiary">{l.http_method} {l.endpoint}</span></> },
    { header: 'Hasil', cell: (l: CallLog) => <StatusBadge status={l.outcome} /> },
    { header: 'HTTP', cell: (l: CallLog) => l.status_code ?? '—' },
    { header: 'Durasi', cell: (l: CallLog) => (l.duration_ms !== null ? `${l.duration_ms} ms` : '—') },
    { header: 'Galat', cell: (l: CallLog) => l.error_code ? <span className="text-xs text-danger">{l.error_code}: {l.error_message}</span> : '—' },
    { header: 'Correlation', cell: (l: CallLog) => <span className="font-mono text-xs">{l.correlation_id?.slice(0, 12) ?? '—'}</span> },
  ]
}
