import type { FormFieldSchema } from '@/pmb/api/types'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { Checkbox } from '@/components/ui/Checkbox'
import { visibleFields } from '@/pmb/lib/formRules'

/** Field formulir dinamis (FR-CFG-08) sesuai tipe template. */
export function DynamicField({ field, value, disabled, onChange }: { field: FormFieldSchema; value: unknown; disabled: boolean; onChange: (v: unknown) => void }) {
  const label = `${field.label}${field.is_required ? ' *' : ''}`
  const options = field.options ?? []
  const hint = field.help_text ?? undefined

  switch (field.type) {
    case 'textarea':
      return <Textarea label={label} hint={hint} disabled={disabled} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'select':
    case 'radio':
      return <Select label={label} hint={hint} disabled={disabled} options={options} placeholder="Pilih" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'multiselect': {
      const list = Array.isArray(value) ? (value as string[]) : []

      return (
        <fieldset className="sm:col-span-2"><legend className="mb-1 text-sm font-medium">{label}</legend>
          <div className="grid grid-cols-2 gap-1">{options.map((o) => <Checkbox key={o.value} label={o.label} disabled={disabled} checked={list.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...list, o.value] : list.filter((x) => x !== o.value))} />)}</div>
          {hint && <p className="mt-1 text-xs text-ink-secondary">{hint}</p>}
        </fieldset>
      )
    }
    case 'checkbox':
      return <Checkbox label={label} disabled={disabled} checked={value === true || value === '1' || value === 'true'} onChange={(e) => onChange(e.target.checked)} />
    default:
      return <Input label={label} hint={hint} placeholder={field.is_sensitive && value === '••••' ? 'Sudah diisi (isi ulang untuk mengubah)' : field.placeholder ?? undefined} disabled={disabled} type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : 'text'} value={field.is_sensitive && value === '••••' ? '' : String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
  }
}

/**
 * Isian tambahan per bagian. Field yang aturannya tidak terpenuhi tidak
 * dirender; bagian yang seluruh field-nya tersembunyi ikut disembunyikan.
 */
export function DynamicFieldSections({ fields, answers, context, titlePrefix, isDisabled, onChange }: {
  fields: FormFieldSchema[]
  answers: Record<string, unknown>
  context: Record<string, unknown>
  titlePrefix: string
  isDisabled: (key: string) => boolean
  onChange: (key: string, value: unknown) => void
}) {
  const shown = visibleFields(fields, context)
  const sections = [...new Set(shown.map((f) => f.section))]

  return (
    <>
      {sections.map((section) => (
        <Card key={section} title={`${titlePrefix} — ${section}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.filter((f) => f.section === section).map((f) => <DynamicField key={f.id} field={f} value={answers[f.key]} disabled={isDisabled(f.key)} onChange={(v) => onChange(f.key, v)} />)}
          </div>
        </Card>
      ))}
    </>
  )
}
