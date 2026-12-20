import { useEffect, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/Input'
import { useLoad } from '@/pmb/components/useLoad'

interface SearchPickerProps<T> {
  label: string
  placeholder?: string
  /** Dipanggil dengan kata kunci (sudah di-debounce); kembalikan maksimal ~20 baris. */
  load: (search: string) => Promise<T[]>
  rowKey: (row: T) => string
  render: (row: T) => ReactNode
  onPick: (row: T) => void
  /** Baris yang tidak dapat dipilih (mis. sudah dipilih) — ditampilkan redup. */
  isDisabled?: (row: T) => boolean
  emptyMessage?: string
}

/**
 * Pencarian lalu pilih (B4/B11): menggantikan isian "ID teknis" yang
 * mengharuskan petugas menyalin ULID dari alamat halaman.
 */
export function SearchPicker<T>({ label, placeholder, load, rowKey, render, onPick, isDisabled, emptyMessage = 'Tidak ada hasil.' }: SearchPickerProps<T>) {
  const [term, setTerm] = useState('')
  const [debounced, setDebounced] = useState('')

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(term.trim()), 300)

    return () => window.clearTimeout(t)
  }, [term])

  const rows = useLoad(() => load(debounced), [debounced])

  return (
    <div className="flex flex-col gap-2">
      <Input label={label} placeholder={placeholder} value={term} onChange={(e) => setTerm(e.target.value)} leftIcon={<Search className="size-4" />} />
      <div className="max-h-64 overflow-y-auto rounded-lg border border-border" role="listbox" aria-label={label}>
        {rows.error && <p className="p-3 text-sm text-danger">{rows.error.message}</p>}
        {!rows.error && rows.data === null && <p className="p-3 text-sm text-ink-secondary">Mencari...</p>}
        {rows.data?.length === 0 && <p className="p-3 text-sm text-ink-secondary">{emptyMessage}</p>}
        {rows.data?.map((row) => {
          const disabled = isDisabled?.(row) ?? false

          return (
            <button key={rowKey(row)} type="button" role="option" aria-selected={false} disabled={disabled} onClick={() => onPick(row)}
              className="block w-full border-b border-border px-3 py-2 text-left text-sm last:border-b-0 hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50">
              {render(row)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
