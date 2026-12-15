import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { MapPinOff, Search, X } from 'lucide-react'
import { useOutsideClick } from '@/hooks/useOutsideClick'
import { cn } from '@/utils/cn'
import { CATEGORY_META } from '../lib/labels'
import { QUICK_SEARCHES, searchHitKey, searchPlaces, type SearchHit } from '../lib/search'
import { useCampusMapStore } from '../store/campusMapStore'
import { useCampusMap } from './CampusMapContext'

const MAX_RESULTS = 10

/**
 * Pencarian gedung/area/fasilitas/ruangan (combobox ARIA). Memilih hasil
 * menyorot tempatnya (lantai & ruangan bila ada) dan kamera otomatis
 * bergerak ke sana. Saat kolom kosong & aktif, tampil chip pencarian cepat.
 */
export function CampusSearch({ className, onPicked }: { className?: string; onPicked?: () => void }) {
  const { data } = useCampusMap()
  const select = useCampusMapStore((s) => s.select)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const allHits = useMemo(() => searchPlaces(data.places, query, data.campus.unmappedFacilities), [data.places, data.campus.unmappedFacilities, query])
  const hits = allHits.slice(0, MAX_RESULTS)
  const showList = open && query.trim().length > 0
  const showQuick = open && query.trim().length === 0

  useOutsideClick(rootRef, () => setOpen(false), open)

  const pick = (hit: SearchHit) => {
    // Fasilitas yang belum terpetakan hanya informasi — tidak ada lokasi untuk dipilih.
    if (hit.kind !== 'place') return
    select(hit.place.id, hit.floorId, hit.roomId)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
    onPicked?.()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive((index) => Math.min(index + 1, hits.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      const hit = hits[active]?.kind === 'place' ? hits[active] : hits.find((item) => item.kind === 'place')
      if (hit) {
        event.preventDefault()
        pick(hit)
      }
    } else if (event.key === 'Escape') {
      if (query) setQuery('')
      else inputRef.current?.blur()
      setOpen(false)
    }
    // Tombol panah/huruf di kolom pencarian tidak boleh menggerakkan kamera.
    event.stopPropagation()
  }

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 size-4 text-ink-tertiary" aria-hidden />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && hits[active] ? `${listId}-${active}` : undefined}
          aria-label="Cari gedung, fasilitas, atau ruangan"
          placeholder="Cari gedung, fasilitas, ruangan…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-9 text-sm text-ink-primary shadow-card placeholder:text-ink-tertiary focus:border-cm-accent focus:outline-none focus:ring-2 focus:ring-cm-accent/40 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            aria-label="Hapus pencarian"
            className="absolute right-2 flex size-7 items-center justify-center rounded-md text-ink-tertiary hover:bg-surface-hover hover:text-ink-primary"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {showQuick && (
        <div className="absolute inset-x-0 top-full z-40 mt-1.5 rounded-xl border border-border bg-surface p-2.5 shadow-popover animate-slide-in">
          <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-tertiary">Pencarian cepat</p>
          <div role="group" aria-label="Pencarian cepat" className="mt-1.5 flex flex-wrap gap-1.5">
            {QUICK_SEARCHES.map((item) => (
              <button
                key={item.label}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setQuery(item.query)
                  setActive(0)
                  setOpen(true)
                }}
                className="rounded-full border border-border px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-cm-accent hover:text-ink-primary"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Hasil pencarian"
          className="cm-scroll absolute inset-x-0 top-full z-40 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-popover animate-slide-in"
        >
          {hits.length === 0 ? (
            <li className="px-3 py-4 text-center text-sm text-ink-secondary" role="presentation">
              Data lokasi untuk “{query.trim()}” belum tersedia di peta ini.
            </li>
          ) : (
            hits.map((hit, index) => {
              if (hit.kind === 'unmapped') {
                return (
                  <li
                    key={searchHitKey(hit)}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    aria-disabled
                    onMouseEnter={() => setActive(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    className={cn('flex items-start gap-2.5 rounded-lg px-2.5 py-2', index === active && 'bg-surface-hover')}
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-hover text-ink-tertiary">
                      <MapPinOff className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink-primary">{hit.facility.name}</span>
                      <span className="block text-xs text-ink-secondary">
                        Ada di kampus, lokasinya belum terpetakan{hit.facility.note ? ` — ${hit.facility.note}` : ''}
                      </span>
                    </span>
                  </li>
                )
              }
              const Icon = CATEGORY_META[hit.place.category].icon
              return (
                <li
                  key={searchHitKey(hit)}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(hit)}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2',
                    index === active ? 'bg-cm-accent-soft' : 'hover:bg-surface-hover',
                  )}
                >
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-hover text-ink-secondary">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink-primary">{hit.place.name}</span>
                    <span className="block truncate text-xs text-ink-secondary">
                      {hit.context ?? CATEGORY_META[hit.place.category].label}
                    </span>
                  </span>
                </li>
              )
            })
          )}
          {allHits.length > hits.length && (
            <li role="presentation" className="px-3 py-1.5 text-center text-xs text-ink-tertiary">
              +{allHits.length - hits.length} hasil lain — perjelas kata kunci.
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
