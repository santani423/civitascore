import { useMemo } from 'react'
import { ChevronRight, ListFilter, MapPinOff } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/utils/cn'
import { CATEGORY_META, CATEGORY_ORDER, formatSquareMeters } from '../lib/labels'
import { isCategoryActive, useCampusMapStore } from '../store/campusMapStore'
import type { CampusPlace } from '../types'
import { useCampusMap } from './CampusMapContext'

/** Chip filter kategori — hanya kategori yang benar-benar ada di data. */
export function CategoryFilter() {
  const { data } = useCampusMap()
  const categories = useCampusMapStore((s) => s.categories)
  const toggleCategory = useCampusMapStore((s) => s.toggleCategory)
  const clearCategories = useCampusMapStore((s) => s.clearCategories)

  const present = useMemo(
    () =>
      CATEGORY_ORDER.map((category) => ({ category, count: data.places.filter((place) => place.category === category).length })).filter(
        (item) => item.count > 0,
      ),
    [data.places],
  )

  const chip = (active: boolean) =>
    cn(
      'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
      active
        ? 'border-cm-accent bg-cm-accent-soft text-cm-accent-text'
        : 'border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink-primary',
    )

  return (
    <div role="group" aria-label="Filter kategori" className="cm-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      <button type="button" onClick={clearCategories} aria-pressed={categories.length === 0} className={chip(categories.length === 0)}>
        Semua
      </button>
      {present.map(({ category, count }) => {
        const Icon = CATEGORY_META[category].icon
        const active = categories.includes(category)
        return (
          <button key={category} type="button" onClick={() => toggleCategory(category)} aria-pressed={active} className={chip(active)}>
            <Icon className="size-3.5" aria-hidden />
            {CATEGORY_META[category].label}
            <span className="tabular-nums opacity-70">{count}</span>
          </button>
        )
      })}
    </div>
  )
}

function placeMeta(place: CampusPlace): string {
  if (place.kind === 'building') {
    if (place.floorCount.value !== null) return `${place.floorCount.value} lantai${place.floorCount.alternatives?.length ? ' (data berbeda)' : ''}`
    return 'Jumlah lantai belum diketahui'
  }
  return place.footprintArea.value !== null ? `± ${formatSquareMeters(place.footprintArea.value)}` : 'Luas belum diketahui'
}

/** Daftar gedung & area yang lolos filter. Klik = pilih + kamera menuju lokasi. */
export function PlaceDirectory() {
  const { data } = useCampusMap()
  const categories = useCampusMapStore((s) => s.categories)
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const select = useCampusMapStore((s) => s.select)
  const clearCategories = useCampusMapStore((s) => s.clearCategories)

  const visible = useMemo(
    () =>
      data.places
        .filter((place) => isCategoryActive(categories, place.category))
        .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'building' ? -1 : 1)),
    [data.places, categories],
  )
  const buildingCount = data.places.filter((place) => place.kind === 'building').length
  const areaCount = data.places.length - buildingCount

  if (data.places.length === 0) {
    return <EmptyState icon={MapPinOff} title="Belum ada lokasi" description="Data gedung untuk kampus ini belum tersedia." />
  }

  return (
    <section aria-labelledby="cm-directory-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="cm-directory-title" className="text-sm font-semibold text-ink-primary">
          Direktori lokasi
        </h2>
        <p className="text-xs text-ink-secondary" aria-live="polite">
          {categories.length > 0 ? `${visible.length} dari ${data.places.length} · ` : ''}
          {buildingCount} gedung, {areaCount} area
        </p>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={ListFilter}
          title="Tidak ada lokasi di kategori ini"
          action={
            <button type="button" onClick={clearCategories} className="text-sm font-medium text-cm-accent-text hover:underline">
              Tampilkan semua
            </button>
          }
          className="py-8"
        />
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {visible.map((place) => {
            const Icon = CATEGORY_META[place.category].icon
            const selected = place.id === selectedId
            return (
              <li key={place.id}>
                <button
                  type="button"
                  onClick={() => select(place.id)}
                  aria-current={selected ? 'true' : undefined}
                  className={cn(
                    'group flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                    selected ? 'border-cm-accent bg-cm-accent-soft' : 'border-transparent hover:border-border hover:bg-surface-hover',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-lg',
                      selected ? 'bg-cm-accent-fill text-white' : 'bg-surface-hover text-ink-secondary group-hover:bg-surface',
                    )}
                  >
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink-primary">{place.name}</span>
                    <span className="block truncate text-xs text-ink-secondary">
                      {CATEGORY_META[place.category].label} · {placeMeta(place)}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-ink-tertiary" aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
