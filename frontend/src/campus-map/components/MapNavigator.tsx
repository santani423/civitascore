import { useMemo, type MouseEvent } from 'react'
import { cn } from '@/utils/cn'
import { boundsOf } from '../lib/geometry'
import { useCampusMapStore } from '../store/campusMapStore'
import type { LocalPolygon } from '../types'
import { useCampusMap } from './CampusMapContext'

/** Kompas: jarum "U" mengikuti arah kamera; klik = hadap utara. */
export function CompassIndicator({ className }: { className?: string }) {
  const azimuth = useCampusMapStore((s) => s.view.azimuthDeg)
  const camera = useCampusMapStore((s) => s.cameraApi)
  const rounded = Math.round(azimuth)

  return (
    <button
      type="button"
      onClick={() => camera?.faceNorth()}
      disabled={!camera}
      aria-label={`Kompas: utara berada ${rounded}° searah jarum jam dari atas layar. Klik untuk menghadap utara.`}
      title="Hadap utara"
      className={cn(
        'flex size-11 items-center justify-center rounded-full border border-border cm-glass shadow-card backdrop-blur transition-colors hover:border-cm-accent disabled:opacity-50',
        className,
      )}
    >
      <svg viewBox="0 0 40 40" className="size-9" style={{ transform: `rotate(${azimuth}deg)` }} aria-hidden>
        <path d="M20 5 L25 20 L15 20 Z" className="fill-cm-accent" />
        <path d="M20 35 L25 20 L15 20 Z" className="fill-ink-tertiary" />
        <text x="20" y="4.6" textAnchor="middle" className="fill-ink-primary text-[7px] font-bold">
          U
        </text>
      </svg>
    </button>
  )
}

function polygonPath(polygon: LocalPolygon): string {
  return polygon.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${(-y).toFixed(1)}`).join(' ') + ' Z'
}

/**
 * Minimap 2D (utara di atas): batas kampus, footprint, posisi & arah
 * kamera. Klik untuk memindahkan pusat pandangan ke titik itu.
 */
export function MiniMap({ className }: { className?: string }) {
  const { data } = useCampusMap()
  const view = useCampusMapStore((s) => s.view)
  const selectedId = useCampusMapStore((s) => s.selectedId)
  const camera = useCampusMapStore((s) => s.cameraApi)

  const frame = useMemo(() => {
    const bounds = boundsOf(data.site.boundary)
    const pad = 30
    return { x: bounds.minX - pad, y: -bounds.maxY - pad, width: bounds.maxX - bounds.minX + pad * 2, height: bounds.maxY - bounds.minY + pad * 2 }
  }, [data.site.boundary])

  const shapes = useMemo(
    () =>
      data.places.flatMap((place) =>
        place.parts.map((part) => ({ key: `${place.id}-${part.id}`, placeId: place.id, kind: place.kind, surface: place.surface, d: polygonPath(part.footprint) })),
      ),
    [data.places],
  )

  const onClick = (event: MouseEvent<SVGSVGElement>) => {
    const svg = event.currentTarget
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const matrix = svg.getScreenCTM()
    if (!matrix || !camera) return
    const local = point.matrixTransform(matrix.inverse())
    camera.lookAt(local.x, -local.y)
  }

  return (
    <div className={cn('overflow-hidden rounded-xl border border-border cm-glass p-1.5 shadow-card backdrop-blur', className)}>
      <svg
        viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`}
        className="block h-auto w-full cursor-crosshair"
        role="img"
        aria-label="Minimap kampus. Klik untuk memindahkan pandangan."
        onClick={onClick}
      >
        <path d={polygonPath(data.site.boundary)} className="fill-surface-hover stroke-border-strong" strokeWidth={3} />
        {shapes
          .filter((shape) => shape.placeId !== 'open-space')
          .map((shape) => (
            <path
              key={shape.key}
              d={shape.d}
              className={cn(
                shape.placeId === selectedId
                  ? 'fill-cm-accent'
                  : shape.surface === 'water'
                    ? 'fill-sky-300 dark:fill-sky-800'
                    : shape.kind === 'area'
                      ? 'fill-border-strong'
                      : 'fill-ink-tertiary',
              )}
            />
          ))}
        <g transform={`translate(${view.targetX} ${-view.targetY}) rotate(${-view.azimuthDeg})`}>
          <path d="M0 -34 L14 6 L0 -2 L-14 6 Z" className="fill-cm-accent stroke-white dark:stroke-ink-inverted" strokeWidth={3} />
        </g>
      </svg>
      <p className="mt-0.5 text-center text-[10px] font-medium uppercase tracking-wide text-ink-tertiary">Utara ↑</p>
    </div>
  )
}
