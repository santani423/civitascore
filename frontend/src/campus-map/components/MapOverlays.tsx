import { useLayoutEffect, useState, type RefObject } from 'react'
import { ChevronUp, Info, Lamp, Loader2, TriangleAlert } from 'lucide-react'
import { useThemeStore } from '@/stores/themeStore'
import { cn } from '@/utils/cn'
import { useModelCoverage } from '../hooks/useModelCoverage'
import { CATEGORY_META } from '../lib/labels'
import { SCENE_THEMES } from '../lib/sceneTheme'
import { ROOM_CATEGORY_LABEL } from '../building/labels'
import { findDetailedFloor, floorIdOfRoom, useFloorPlan } from '../building/registry'
import { useCampusMapStore } from '../store/campusMapStore'
import { useCampusMap } from './CampusMapContext'

/** Tooltip nama objek di bawah pointer (mouse/pen). */
export function HoverTooltip({ containerRef }: { containerRef: RefObject<HTMLElement | null> }) {
  const { data } = useCampusMap()
  const hoveredId = useCampusMapStore((s) => s.hoveredId)
  const pointer = useCampusMapStore((s) => s.pointer)
  // Ruang yang disorot bisa berada di lantai lain (mode potongan/dollhouse): lantainya dari ID ruang.
  const detailSpec = useCampusMapStore((s) =>
    findDetailedFloor(s.selectedId, (s.hoveredId?.startsWith('room:') ? floorIdOfRoom(s.hoveredId.slice(5)) : null) ?? s.selectedFloorId),
  )
  const plan = useFloorPlan(detailSpec)
  const [origin, setOrigin] = useState({ left: 0, top: 0 })

  useLayoutEffect(() => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect) setOrigin({ left: rect.left, top: rect.top })
  }, [containerRef, hoveredId])

  if (!hoveredId || !pointer) return null

  let title: string
  let subtitle: string
  if (hoveredId.startsWith('room:')) {
    const room = plan?.status === 'ready' ? plan.data.rooms.find((item) => item.id === hoveredId.slice(5)) : undefined
    if (!room) return null
    title = room.name
    subtitle = `${ROOM_CATEGORY_LABEL[room.category]} · ± ${room.areaM2.toLocaleString('id-ID')} m² · klik untuk detail`
  } else if (hoveredId.startsWith('context:')) {
    const building = data.site.contextBuildings.find((item) => `context:${item.id}` === hoveredId)
    if (!building) return null
    title = building.label
    subtitle = 'Footprint dari OpenStreetMap · tidak ada di direktori'
  } else {
    const place = data.places.find((item) => item.id === hoveredId)
    if (!place) return null
    title = place.name
    subtitle = `${CATEGORY_META[place.category].label} · klik untuk detail`
  }

  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-30 max-w-[240px] rounded-lg bg-ink-primary px-2.5 py-1.5 text-background shadow-popover"
      style={{ left: pointer.x - origin.left + 14, top: pointer.y - origin.top + 14 }}
    >
      <p className="text-xs font-semibold">{title}</p>
      <p className="text-[11px] opacity-80">{subtitle}</p>
    </div>
  )
}

/** Indikator memuat adegan & progres unduhan model GLB. */
export function MapStatusOverlay() {
  const { manifestProblem } = useCampusMap()
  const sceneStatus = useCampusMapStore((s) => s.sceneStatus)
  // idle = chunk three.js belum selesai diunduh; loading = kanvas sedang dibuat.
  const chunkLoading = sceneStatus === 'idle'
  const loading = useCampusMapStore((s) => s.loading)
  const modelErrors = useCampusMapStore((s) => s.modelErrors)
  const errorCount = Object.keys(modelErrors).length
  const preparing = chunkLoading || sceneStatus !== 'ready'
  const progress = Math.round(Math.min(Math.max(loading.progress, 0), 100))

  return (
    <>
      {preparing && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 cm-glass backdrop-blur-sm" role="status">
          <Loader2 className="size-7 animate-spin text-cm-accent" aria-hidden />
          <p className="text-sm font-medium text-ink-primary">{chunkLoading ? 'Memuat mesin 3D…' : 'Menyiapkan peta kampus…'}</p>
          <div className="h-1.5 w-48 overflow-hidden rounded-full bg-surface-hover">
            <div className={cn('h-full rounded-full bg-cm-accent transition-all', chunkLoading ? 'w-1/3 animate-pulse' : 'w-2/3')} />
          </div>
        </div>
      )}

      {!preparing && loading.active && (
        <div className="absolute left-1/2 top-3 z-20 w-60 -translate-x-1/2 rounded-xl border border-border cm-glass px-3 py-2 shadow-card backdrop-blur" role="status">
          <p className="flex items-center justify-between text-xs font-medium text-ink-primary">
            Memuat model 3D… <span className="tabular-nums text-ink-secondary">{progress}%</span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-hover">
            <div className="h-full rounded-full bg-cm-accent transition-[width]" style={{ width: `${progress}%` }} />
          </div>
          {loading.total > 0 && (
            <p className="mt-1 text-[11px] text-ink-tertiary">
              {loading.loaded} dari {loading.total} berkas
            </p>
          )}
        </div>
      )}

      {(manifestProblem || errorCount > 0) && !preparing && (
        <div className="absolute left-1/2 top-3 z-20 flex max-w-[min(90%,420px)] -translate-x-1/2 items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-card dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <p>{manifestProblem ?? `${errorCount} model 3D gagal dimuat — ditampilkan sebagai placeholder.`}</p>
        </div>
      )}
    </>
  )
}

/**
 * Jumlah lokasi + atribusi OpenStreetMap (wajib menurut lisensi ODbL) selalu
 * tampil; daftar simbol bisa dibuka supaya kartu tidak menutupi peta.
 */
export function MapLegend({ onAbout }: { onAbout: () => void }) {
  const { data } = useCampusMap()
  const palette = SCENE_THEMES[useThemeStore((s) => s.theme)]
  const [open, setOpen] = useState(false)
  const lamps = useCampusMapStore((s) => s.illustrativeLights)
  const setLamps = useCampusMapStore((s) => s.setIllustrativeLights)
  const coverage = useModelCoverage()
  const buildingCount = data.places.filter((place) => place.kind === 'building').length
  const areaCount = data.places.length - buildingCount

  return (
    <div className="pointer-events-auto max-w-[300px] rounded-xl border border-border cm-glass px-3 py-2 text-[11px] text-ink-secondary shadow-card backdrop-blur">
      {open && (
        <ul id="cm-legend-items" className="mb-1.5 flex flex-col gap-1 border-b border-border pb-1.5">
          {coverage.withModel < coverage.buildings && (
            <li className="flex items-center gap-2">
              <span className="size-3 shrink-0 rounded-sm border border-border-strong" style={{ background: palette.building }} aria-hidden />
              Massa gedung — placeholder geometris (tinggi estimasi)
            </li>
          )}
          {coverage.withModel > 0 && (
            <li className="flex items-center gap-2">
              <span className="size-3 shrink-0 rounded-sm border border-border-strong bg-gradient-to-br from-slate-200 to-slate-500" aria-hidden />
              Model GLB ({coverage.withModel} gedung) — status verifikasi di panel detail
            </li>
          )}
          <li className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-sm bg-cm-accent" aria-hidden />
            Lokasi / lantai terpilih
          </li>
          <li className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-full" style={{ background: palette.shrub }} aria-hidden />
            Vegetasi ilustratif (bukan posisi tanaman asli)
          </li>
          <li>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={lamps} onChange={(event) => setLamps(event.target.checked)} className="size-3" />
              <Lamp className="size-3 shrink-0" aria-hidden />
              <span>
                Lampu luar <strong className="font-semibold text-amber-700 dark:text-amber-300">ILUSTRATIF</strong> (posisi tidak bersumber)
              </span>
            </label>
          </li>
        </ul>
      )}
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="cm-legend-items"
          title={open ? 'Sembunyikan legenda' : 'Tampilkan legenda'}
          className="inline-flex items-center gap-1 font-semibold text-ink-primary hover:text-cm-accent-text"
        >
          {buildingCount} gedung · {areaCount} area
          <ChevronUp className={cn('size-3 transition-transform', !open && 'rotate-180')} aria-hidden />
        </button>
        <span aria-hidden>·</span>
        <span>
          <span className="hidden sm:inline">Footprint </span>
          <a href={data.attribution.url} target="_blank" rel="noreferrer noopener" className="underline hover:text-ink-primary">
            {data.attribution.text}
          </a>
        </span>
        <span aria-hidden>·</span>
        <button type="button" onClick={onAbout} className="inline-flex items-center gap-1 font-medium text-cm-accent-text hover:underline">
          <Info className="size-3" aria-hidden />
          {/* Layar kecil: ikon saja supaya legenda muat satu baris. */}
          <span className="sr-only sm:not-sr-only">Tentang data</span>
        </button>
      </p>
    </div>
  )
}
