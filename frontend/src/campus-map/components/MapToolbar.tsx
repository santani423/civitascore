import { useRef, useState, type ReactNode } from 'react'
import { Camera, CircleHelp, Maximize2, Minimize2, Minus, Plus, RotateCcw, Tag } from 'lucide-react'
import { useOutsideClick } from '@/hooks/useOutsideClick'
import { cn } from '@/utils/cn'
import { useCampusMapStore, type ViewPreset } from '../store/campusMapStore'

const VIEW_OPTIONS: Array<{ preset: ViewPreset; label: string }> = [
  { preset: 'isometric', label: 'Isometrik' },
  { preset: 'top', label: 'Tampak atas' },
  { preset: 'north', label: 'Dari utara' },
  { preset: 'east', label: 'Dari timur' },
  { preset: 'south', label: 'Dari selatan' },
  { preset: 'west', label: 'Dari barat' },
]

function ToolButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        'flex size-10 items-center justify-center text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink-primary',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cm-accent disabled:cursor-not-allowed disabled:opacity-40',
        pressed && 'text-cm-accent-text',
      )}
    >
      {children}
    </button>
  )
}

export interface MapToolbarProps {
  isFullscreen: boolean
  onToggleFullscreen: () => void
  onHelp: () => void
  className?: string
}

/** Kontrol kamera & tampilan. Semua aksi kamera juga tersedia lewat mouse/sentuh/keyboard. */
export function MapToolbar({ isFullscreen, onToggleFullscreen, onHelp, className }: MapToolbarProps) {
  const camera = useCampusMapStore((s) => s.cameraApi)
  const showLabels = useCampusMapStore((s) => s.showLabels)
  const setShowLabels = useCampusMapStore((s) => s.setShowLabels)
  const [viewsOpen, setViewsOpen] = useState(false)
  const viewsRef = useRef<HTMLDivElement>(null)
  useOutsideClick(viewsRef, () => setViewsOpen(false), viewsOpen)

  const group = 'flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border cm-glass shadow-card backdrop-blur'

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className={group}>
        <ToolButton label="Perbesar" onClick={() => camera?.zoom(1)} disabled={!camera}>
          <Plus className="size-[18px]" />
        </ToolButton>
        <ToolButton label="Perkecil" onClick={() => camera?.zoom(-1)} disabled={!camera}>
          <Minus className="size-[18px]" />
        </ToolButton>
      </div>

      {/* Menu sudut pandang berada di luar grup (overflow-hidden) supaya tidak terpotong. */}
      <div ref={viewsRef} className="relative">
        <div className={group}>
          <ToolButton label="Reset kamera" onClick={() => camera?.reset()} disabled={!camera}>
            <RotateCcw className="size-[18px]" />
          </ToolButton>
          <ToolButton label="Sudut pandang kamera" onClick={() => setViewsOpen((open) => !open)} disabled={!camera} pressed={viewsOpen}>
            <Camera className="size-[18px]" />
          </ToolButton>
          <ToolButton label={showLabels ? 'Sembunyikan label gedung' : 'Tampilkan label gedung'} onClick={() => setShowLabels(!showLabels)} pressed={showLabels}>
            <Tag className="size-[18px]" />
          </ToolButton>
        </div>
        {viewsOpen && (
          <div
            role="menu"
            aria-label="Sudut pandang"
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              event.stopPropagation()
              setViewsOpen(false)
            }}
            className="absolute right-full top-0 z-40 mr-2 w-40 rounded-xl border border-border bg-surface p-1 shadow-popover animate-fade-in"
          >
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.preset}
                type="button"
                role="menuitem"
                onClick={() => {
                  camera?.setView(option.preset)
                  setViewsOpen(false)
                }}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink-primary hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={group}>
        <ToolButton label={isFullscreen ? 'Keluar dari layar penuh' : 'Layar penuh'} onClick={onToggleFullscreen}>
          {isFullscreen ? <Minimize2 className="size-[18px]" /> : <Maximize2 className="size-[18px]" />}
        </ToolButton>
        <ToolButton label="Petunjuk kontrol 3D" onClick={onHelp}>
          <CircleHelp className="size-[18px]" />
        </ToolButton>
      </div>
    </div>
  )
}
