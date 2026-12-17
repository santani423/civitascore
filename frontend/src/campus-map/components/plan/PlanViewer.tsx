import { useMemo, useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { cn } from '@/utils/cn'
import { publicAsset, type DetailedFloorSpec } from '../../building/registry'
import type { FloorPlanData, PlanPoint, WallKind } from '../../building/types'
import { useCampusMapStore } from '../../store/campusMapStore'

const WALL_COLOR: Record<WallKind, string> = {
  exterior: '#c62828',
  interior: '#1e4fd8',
  'ledge-edge': '#e08a00',
  'void-edge': '#00897b',
  glazing: '#0aa2e0',
  partition: '#8e24aa',
}

/**
 * Denah raster ASLI (salinan byte-identik, sha256 di registry) + overlay SVG
 * hasil rekonstruksi: poligon ruang (bisa diklik → ruang terpilih di 3D) dan,
 * opsional, dinding per jenis. Penampil 2D tidak butuh WebGL.
 */
export function PlanViewer({
  spec,
  data,
  large = false,
  onExpand,
}: {
  spec: DetailedFloorSpec
  data: FloorPlanData
  large?: boolean
  onExpand?: () => void
}) {
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const isolatedRoomId = useCampusMapStore((s) => s.isolatedRoomId)
  const hoveredId = useCampusMapStore((s) => s.hoveredId)
  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const hover = useCampusMapStore((s) => s.hover)
  const [opacity, setOpacity] = useState(0.45)
  const [showWalls, setShowWalls] = useState(false)
  const { pxPerCm, originPx } = data.source
  const toPx = useMemo(() => {
    const scale = pxPerCm * 100
    return ([x, y]: PlanPoint): [number, number] => [x * scale + originPx[0], y * scale + originPx[1]]
  }, [pxPerCm, originPx])

  const viewBox = useMemo(() => {
    const points = data.slab.outline.map(toPx)
    const xs = points.map((point) => point[0])
    const ys = points.map((point) => point[1])
    const margin = 60
    const x0 = Math.max(0, Math.min(...xs) - margin)
    const y0 = Math.max(0, Math.min(...ys) - margin)
    return [x0, y0, Math.min(spec.plan.width, Math.max(...xs) + margin) - x0, Math.min(spec.plan.height, Math.max(...ys) + margin) - y0]
  }, [data.slab.outline, spec.plan, toPx])

  const rooms = useMemo(
    () => data.rooms.map((room) => ({ room, points: room.polygon.map((point) => toPx(point).join(',')).join(' ') })),
    [data.rooms, toPx],
  )
  const hoveredRoom = hoveredId?.startsWith('room:') ? hoveredId.slice(5) : null

  return (
    <figure className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-md border border-border bg-white">
        <svg
          viewBox={viewBox.join(' ')}
          role="group"
          aria-label={`Denah ${spec.label} dengan overlay ruang hasil rekonstruksi`}
          className={cn('block w-full', large ? 'max-h-[70vh]' : '')}
        >
          <image href={publicAsset(spec.plan.url)} x={0} y={0} width={spec.plan.width} height={spec.plan.height} />
          {showWalls &&
            data.walls.map((wall) => {
              const [ax, ay] = toPx(wall.a)
              const [bx, by] = toPx(wall.b)
              return (
                <line
                  key={wall.id}
                  x1={ax}
                  y1={ay}
                  x2={bx}
                  y2={by}
                  stroke={WALL_COLOR[wall.kind]}
                  strokeWidth={Math.max(wall.thickness * pxPerCm * 100, 3)}
                  strokeOpacity={0.85}
                />
              )
            })}
          {rooms.map(({ room, points }) => {
            const selected = room.id === selectedRoomId
            const hovered = room.id === hoveredRoom
            // Ruang terisolasi di 3D: ruang lain diredupkan di denah 2D (ID sama).
            const muted = isolatedRoomId !== null && room.id !== isolatedRoomId
            return (
              <polygon
                key={room.id}
                points={points}
                data-room-id={room.id}
                fill={selected ? '#F15A22' : hovered ? '#ffb08f' : '#3b82f6'}
                fillOpacity={selected ? Math.max(opacity, 0.45) : hovered ? Math.max(opacity, 0.3) : muted ? opacity * 0.12 : opacity * 0.55}
                stroke={selected ? '#c2410c' : '#1d4ed8'}
                strokeOpacity={selected ? 1 : muted ? opacity * 0.25 : opacity}
                strokeWidth={selected ? 8 : 3}
                className="cursor-pointer"
                onClick={() => selectRoom(selected ? null : room.id)}
                onMouseEnter={() => hover(`room:${room.id}`, null)}
                onMouseLeave={() => hover(null, null)}
              >
                <title>{room.name}</title>
              </polygon>
            )
          })}
        </svg>
        {onExpand && (
          <button
            type="button"
            onClick={onExpand}
            aria-label="Perbesar denah"
            title="Perbesar denah"
            className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-md border border-border bg-surface/90 text-ink-secondary shadow-card hover:text-ink-primary"
          >
            <Maximize2 className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
      <figcaption className="flex flex-col gap-1.5 text-[11px] text-ink-tertiary">
        <label className="flex items-center gap-2">
          <span className="shrink-0 text-ink-secondary">Opasitas overlay</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(event) => setOpacity(Number(event.target.value))}
            className="min-w-0 flex-1 accent-[#F15A22]"
            aria-label="Opasitas overlay ruang"
          />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={showWalls} onChange={(event) => setShowWalls(event.target.checked)} />
          <span className="text-ink-secondary">Tampilkan dinding hasil rekonstruksi</span>
        </label>
        <span>
          Denah asli {data.source.file} (raster tidak diubah). Overlay: poligon ruang hasil ekstraksi, ±10 cm di dalam muka dinding. Klik ruang
          untuk memilihnya di 3D.
        </span>
      </figcaption>
    </figure>
  )
}
