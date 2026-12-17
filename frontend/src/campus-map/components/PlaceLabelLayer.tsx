import type { LabelRegistry } from '../lib/labelRegistry'
import { isCategoryActive, useCampusMapStore } from '../store/campusMapStore'
import { cn } from '@/utils/cn'
import { useCampusMap } from './CampusMapContext'

/**
 * Label nama gedung di atas kanvas; posisinya diatur `LabelProjector` di
 * dalam adegan. Klik label = pilih gedung. Label tidak masuk urutan Tab —
 * direktori & pencarian sudah menyediakan akses keyboard yang sama.
 */
export function PlaceLabelLayer({ registry }: { registry: LabelRegistry }) {
  const { data } = useCampusMap()
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const categories = useCampusMapStore((s) => s.categories)
  const showLabels = useCampusMapStore((s) => s.showLabels)
  const select = useCampusMapStore((s) => s.select)
  // Di dalam ruang, label gedung lain akan tembus dinding; di rumah boneka (Potongan), label lantai
  // menggantikannya dan label kampus hanya menumpuk di atas tumpukan lantai: sembunyikan.
  const hidden = useCampusMapStore((s) => s.detailMode === 'interior' || s.detailMode === 'cutaway')

  if (!showLabels || hidden) return null

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden>
      {data.places.map((place) => {
        const isSelected = place.id === selectedId
        // Area hanya diberi label saat dipilih supaya peta tidak ramai.
        if (place.kind === 'area' && !isSelected) return null
        if (!isCategoryActive(categories, place.category) && !isSelected) return null

        return (
          <button
            key={place.id}
            type="button"
            tabIndex={-1}
            data-selected={isSelected}
            ref={(element) => {
              if (!element) return
              registry.elements.set(place.id, element)
              registry.invalidate?.()
              return () => {
                registry.elements.delete(place.id)
              }
            }}
            onClick={() => select(place.id)}
            className={cn(
              'cm-label cm-label-anchor pointer-events-auto whitespace-nowrap rounded-full px-2.5 py-1 text-xs',
              isSelected
                ? 'z-10 bg-cm-accent-fill font-semibold text-white shadow-popover'
                : 'cm-glass border border-border font-medium text-ink-primary shadow-card hover:border-cm-accent',
            )}
          >
            {place.name}
          </button>
        )
      })}
    </div>
  )
}
