import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import type { Option } from '@/integrasi/types'

const FILTER_LABELS: Record<string, { label: string; hint?: string }> = {
  ids: { label: 'ID tertentu', hint: 'Opsional, pisahkan dengan koma.' },
  study_program_id: { label: 'Program studi' },
  faculty_id: { label: 'Fakultas' },
  academic_term_id: { label: 'Semester akademik' },
  curriculum_id: { label: 'ID kurikulum' },
  class_section_id: { label: 'ID kelas' },
  admission_year: { label: 'Angkatan', hint: 'mis. 2026' },
  status: { label: 'Status internal', hint: 'mis. active, graduated' },
  type: { label: 'Jenis kegiatan' },
}

/** Form filter batch/pratinjau sesuai filter yang didukung entity source. */
export function EntityFilters({ filters, options, value, onChange }: { filters: string[]; options: Record<string, Option[]>; value: Record<string, string>; onChange: (next: Record<string, string>) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {filters.map((name) => {
        const meta = FILTER_LABELS[name] ?? { label: name }
        const opts = options[name]

        return opts ? (
          <Select key={name} label={meta.label} options={opts} placeholder="Semua" value={value[name] ?? ''} onChange={(e) => onChange({ ...value, [name]: e.target.value })} />
        ) : (
          <Input key={name} label={meta.label} hint={meta.hint} value={value[name] ?? ''} onChange={(e) => onChange({ ...value, [name]: e.target.value })} />
        )
      })}
    </div>
  )
}
