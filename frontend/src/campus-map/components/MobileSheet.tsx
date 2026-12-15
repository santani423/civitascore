import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronUp } from 'lucide-react'
import { cn } from '@/utils/cn'
import { useCampusMapStore } from '../store/campusMapStore'

export interface MobileSheetProps {
  expanded: boolean
  onToggle: () => void
  title: string
  children: ReactNode
}

/**
 * Panel bawah untuk layar kecil. Tingginya dilaporkan ke store supaya
 * kamera memfokuskan gedung di area kanvas yang tidak tertutup panel.
 */
export function MobileSheet({ expanded, onToggle, title, children }: MobileSheetProps) {
  const ref = useRef<HTMLDivElement>(null)
  const setBottomInset = useCampusMapStore((s) => s.setBottomInset)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(() => setBottomInset(Math.round(element.getBoundingClientRect().height)))
    observer.observe(element)
    return () => {
      observer.disconnect()
      setBottomInset(0)
    }
  }, [setBottomInset])

  return (
    <div
      ref={ref}
      className={cn(
        'absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t border-border bg-surface shadow-overlay transition-[max-height] duration-300',
        expanded ? 'max-h-[62%]' : 'max-h-14',
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex shrink-0 flex-col items-center gap-1 px-4 pb-2 pt-2"
      >
        <span className="h-1 w-10 rounded-full bg-border-strong" aria-hidden />
        <span className="flex w-full items-center justify-between gap-2 text-sm font-semibold text-ink-primary">
          <span className="truncate">{title}</span>
          <ChevronUp className={cn('size-4 shrink-0 text-ink-tertiary transition-transform', expanded && 'rotate-180')} aria-hidden />
        </span>
      </button>
      <div className={cn('cm-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4', !expanded && 'hidden')}>{children}</div>
    </div>
  )
}
