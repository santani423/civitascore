import { useEffect, useId, useMemo, useRef, useState, type ComponentType } from 'react'
import {
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  DoorOpen,
  Eye,
  Focus,
  Layers3,
  Lamp,
  Loader2,
  Scissors,
  SlidersHorizontal,
  SquareDashed,
  TriangleAlert,
  Undo2,
} from 'lucide-react'
import { cn } from '@/utils/cn'
import { useSelectedDetail } from '../building/hooks'
import { FLOOR_STATUS_META, formatLevel, ROOM_CATEGORY_LABEL, ROOM_CATEGORY_ORDER, shortFloorLabel } from '../building/labels'
import { BUILDING_FLOOR_STATUS, useFloorPlan, type DetailedFloorSpec } from '../building/registry'
import type { FloorPlanData, PlanRoom } from '../building/types'
import { formatSquareMeters } from '../lib/labels'
import { normalizeText } from '../lib/search'
import { MATERIAL_BASIS_TEXT } from '../render/materialBasis'
import { defaultPreset, QUALITY_ORDER, QUALITY_PRESETS } from '../render/qualityPresets'
import type { RenderQuality } from '../lib/device'
import { useCampusMapStore, type DetailMode, type QualityPreset } from '../store/campusMapStore'
import { ConfidenceBadge } from './Provenance'
import { PlanViewer } from './plan/PlanViewer'
import { startWalk, stopWalk, type WalkDirection } from './walkInput'

const MODES: Array<{ mode: DetailMode; label: string; icon: typeof Box }> = [
  { mode: 'overview', label: 'Gedung', icon: Box },
  { mode: 'cutaway', label: 'Potongan', icon: Scissors },
  { mode: 'interior', label: 'Interior', icon: Eye },
]

/**
 * Kontrol mode lantai berdenah di atas kanvas: Gedung / Potongan (dollhouse
 * multi-lantai) / Interior (berjalan dengan tabrakan dinding), isolasi ruang,
 * preset kualitas, dan lampu luar ILUSTRATIF. Pengaturan sekunder bisa dilipat;
 * di ponsel (`compact`) terlipat sejak awal supaya kanvas 3D tetap terlihat —
 * mode, status isolasi, dan tombol jalan interior selalu tampil.
 */
export function DetailControls({ quality, className, compact = false }: { quality: RenderQuality; className?: string; compact?: boolean }) {
  const spec = useSelectedDetail()
  const state = useFloorPlan(spec)
  const mode = useCampusMapStore((s) => s.detailMode)
  const setMode = useCampusMapStore((s) => s.setDetailMode)
  const cutHeight = useCampusMapStore((s) => s.cutHeight)
  const setCutHeight = useCampusMapStore((s) => s.setCutHeight)
  const preset = useCampusMapStore((s) => s.qualityPreset)
  const setPreset = useCampusMapStore((s) => s.setQualityPreset)
  const lamps = useCampusMapStore((s) => s.illustrativeLights)
  const setLamps = useCampusMapStore((s) => s.setIllustrativeLights)
  const openDialog = useCampusMapStore((s) => s.openDialog)
  const isolatedRoomId = useCampusMapStore((s) => s.isolatedRoomId)
  const returnToFloor = useCampusMapStore((s) => s.returnToFloor)
  const [settingsOpen, setSettingsOpen] = useState(!compact)
  const settingsId = useId()
  // Keluar dari interior → hentikan jalan yang mungkin masih ditahan.
  useEffect(() => {
    if (mode !== 'interior') stopWalk()
  }, [mode])
  if (!spec) return null
  const auto = defaultPreset(quality)
  const data = state?.status === 'ready' ? state.data : null
  const isolatedRoom = isolatedRoomId ? (data?.rooms.find((room) => room.id === isolatedRoomId) ?? null) : null

  return (
    <section
      aria-label={`Tampilan ${spec.label} hasil rekonstruksi denah`}
      className={cn('pointer-events-auto w-[min(100%,300px)] rounded-xl border border-border cm-glass px-3 py-2.5 text-xs text-ink-secondary shadow-card backdrop-blur', className)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink-primary">
          <Layers3 className="size-3.5 shrink-0 text-cm-accent-text" aria-hidden />
          <span className="truncate">Gedung A · {spec.label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => openDialog('plan')} className="font-medium text-cm-accent-text hover:underline">
            Denah 2D
          </button>
          <button
            type="button"
            aria-expanded={settingsOpen}
            aria-controls={settingsId}
            aria-label="Pengaturan tampilan"
            title={settingsOpen ? 'Sembunyikan pengaturan tampilan' : 'Tampilkan pengaturan tampilan'}
            onClick={() => setSettingsOpen((open) => !open)}
            className="inline-flex h-6 items-center gap-0.5 rounded-md border border-border px-1 text-ink-secondary hover:border-border-strong hover:text-ink-primary"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden />
            <ChevronDown className={cn('size-3 transition-transform', settingsOpen && 'rotate-180')} aria-hidden />
          </button>
        </span>
      </div>
      {state?.status === 'loading' && (
        <p className="mt-1.5 flex items-center gap-1.5" role="status">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Memuat rekonstruksi denah…
        </p>
      )}
      {state?.status === 'error' && (
        <p className="mt-1.5 flex items-start gap-1.5 text-amber-700 dark:text-amber-300" role="alert">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Rekonstruksi gagal dimuat — massa placeholder tetap ditampilkan.
        </p>
      )}

      <div role="group" aria-label="Mode tampilan lantai" className="mt-2 grid grid-cols-3 gap-1">
        {MODES.map(({ mode: value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
            disabled={state?.status !== 'ready'}
            className={cn(
              'inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50',
              mode === value ? 'border-cm-accent bg-cm-accent-fill text-white' : 'border-border text-ink-secondary hover:border-border-strong hover:text-ink-primary',
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {isolatedRoom && mode !== 'interior' && (
        <p className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-cm-accent/10 px-2 py-1.5" role="status">
          <span className="min-w-0 truncate">
            Isolasi: <strong className="text-ink-primary">{isolatedRoom.name}</strong>
          </span>
          <button type="button" onClick={returnToFloor} className="shrink-0 font-medium text-cm-accent-text hover:underline">
            Kembali ke lantai
          </button>
        </p>
      )}

      {mode === 'interior' && <InteriorWalkRow data={data} />}

      <div id={settingsId} hidden={!settingsOpen}>
        {mode === 'cutaway' && (
          <label className="mt-2 flex items-center gap-2">
            <span className="shrink-0">Tinggi potong</span>
            <input
              type="range"
              min={0.6}
              max={3.25}
              step={0.05}
              value={cutHeight}
              onChange={(event) => setCutHeight(Number(event.target.value))}
              aria-label="Tinggi potong dinding (meter)"
              className="min-w-0 flex-1 accent-[#F15A22]"
            />
            <span className="w-12 text-right tabular-nums text-ink-primary">{cutHeight.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m</span>
          </label>
        )}
        {mode === 'cutaway' && !isolatedRoom && <DollhouseControls spec={spec} />}
        {mode === 'interior' && <InteriorOptions />}

        <div className="mt-2 flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5">
            <span>Kualitas</span>
            <select
              value={preset ?? 'auto'}
              onChange={(event) => setPreset(event.target.value === 'auto' ? null : (event.target.value as QualityPreset))}
              aria-label="Preset kualitas render"
              className="h-7 rounded-md border border-border-strong bg-surface px-1.5 text-xs text-ink-primary"
            >
              <option value="auto">Otomatis ({QUALITY_PRESETS[auto].label})</option>
              {QUALITY_ORDER.map((value) => (
                <option key={value} value={value}>
                  {QUALITY_PRESETS[value].label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5" title="Posisi lampu luar tidak bersumber — hanya ilustrasi">
            <input type="checkbox" checked={lamps} onChange={(event) => setLamps(event.target.checked)} />
            <Lamp className="size-3.5" aria-hidden />
            <span>
              Lampu luar <strong className="font-semibold text-amber-700 dark:text-amber-300">ILUSTRATIF</strong>
            </span>
          </label>
        </div>
      </div>
    </section>
  )
}

/**
 * Dollhouse: jarak pisah vertikal, tampil/sembunyi per lantai (lantai
 * terpilih selalu tampil), placeholder ESTIMATED lantai tanpa denah. Atap
 * hanya disebut (keberadaannya belum terverifikasi) — tidak digambar.
 */
function DollhouseControls({ spec }: { spec: DetailedFloorSpec }) {
  const explode = useCampusMapStore((s) => s.explode)
  const setExplode = useCampusMapStore((s) => s.setExplode)
  const hidden = useCampusMapStore((s) => s.hiddenFloors)
  const toggleFloorHidden = useCampusMapStore((s) => s.toggleFloorHidden)
  const placeholders = useCampusMapStore((s) => s.showFloorPlaceholders)
  const setPlaceholders = useCampusMapStore((s) => s.setShowFloorPlaceholders)
  const statuses = useMemo(() => [...(BUILDING_FLOOR_STATUS[spec.placeId] ?? [])].reverse(), [spec.placeId])
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <label className="flex items-center gap-2">
        <span className="shrink-0">Jarak lantai</span>
        <input
          type="range"
          min={0}
          max={10}
          step={0.5}
          value={explode}
          onChange={(event) => setExplode(Number(event.target.value))}
          aria-label="Jarak pisah antarlantai (meter)"
          className="min-w-0 flex-1 accent-[#F15A22]"
        />
        <span className="w-12 text-right tabular-nums text-ink-primary">+{explode.toLocaleString('id-ID')} m</span>
      </label>
      <div role="group" aria-label="Lantai yang ditampilkan" className="grid grid-cols-5 gap-1">
        {statuses.map((entry) => {
          if (entry.status === 'unverified') {
            return (
              <span
                key={entry.floorId}
                title={`${entry.label}: ${FLOOR_STATUS_META.unverified.text} ${entry.basis}`}
                className="inline-flex h-7 items-center justify-center rounded-md border border-dotted border-border-strong text-[11px] text-ink-tertiary"
              >
                {shortFloorLabel(entry.label)} ?
              </span>
            )
          }
          const active = entry.floorId === spec.floorId
          const shown = active || !hidden.includes(entry.floorId)
          return (
            <button
              key={entry.floorId}
              type="button"
              aria-label={entry.label}
              aria-pressed={shown}
              disabled={active}
              title={`${entry.label} — ${FLOOR_STATUS_META[entry.status].short}${active ? ' (lantai terpilih, selalu tampil)' : shown ? ' · klik untuk sembunyikan' : ' · klik untuk tampilkan'}`}
              onClick={() => toggleFloorHidden(entry.floorId)}
              className={cn(
                'inline-flex h-7 items-center justify-center rounded-md border text-[11px] font-medium transition-colors',
                entry.status === 'no-plan' ? 'border-dashed' : '',
                active ? 'border-cm-accent bg-cm-accent-fill text-white' : shown ? 'border-border-strong bg-surface text-ink-primary' : 'border-border text-ink-tertiary line-through',
              )}
            >
              {shortFloorLabel(entry.label)}
            </button>
          )
        })}
      </div>
      <label className="flex items-center gap-1.5" title="Pelat tipis dari footprint OpenStreetMap pada elevasi perkiraan — bukan denah">
        <input type="checkbox" checked={placeholders} onChange={(event) => setPlaceholders(event.target.checked)} />
        <SquareDashed className="size-3.5" aria-hidden />
        <span>
          Lantai tanpa denah <strong className="font-semibold text-amber-700 dark:text-amber-300">ESTIMASI</strong>
        </span>
      </label>
      <p className="text-[11px] leading-relaxed text-ink-tertiary">
        Garis utuh = denah resmi (Dasar, L1, L2, L4, L5). Putus-putus = lantai tanpa denah: hanya footprint OSM pada elevasi ESTIMASI, tanpa ruang. Atap:
        keberadaan belum terverifikasi, tidak digambar.
      </p>
    </div>
  )
}

/** Interior: posisi ruang saat ini + tombol berjalan — selalu tampil (input utama di layar sentuh). */
function InteriorWalkRow({ data }: { data: FloorPlanData | null }) {
  const walkRoomId = useCampusMapStore((s) => s.walkRoomId)
  const room = walkRoomId ? (data?.rooms.find((item) => item.id === walkRoomId) ?? null) : null
  return (
    <div className="mt-2 flex items-center justify-between gap-2">
      <p className="min-w-0 leading-snug" role="status" aria-live="polite">
        Posisi: <strong className="text-ink-primary">{room ? room.name : 'di luar ruang berdenah'}</strong>
      </p>
      <WalkPad />
    </div>
  )
}

/** Interior: orang pertama/ketiga, plafon & potong dinding, petunjuk kontrol. */
function InteriorOptions() {
  const walkView = useCampusMapStore((s) => s.walkView)
  const setWalkView = useCampusMapStore((s) => s.setWalkView)
  const ceiling = useCampusMapStore((s) => s.interiorCeiling)
  const setCeiling = useCampusMapStore((s) => s.setInteriorCeiling)
  const cutWalls = useCampusMapStore((s) => s.interiorCutWalls)
  const setCutWalls = useCampusMapStore((s) => s.setInteriorCutWalls)
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <div role="group" aria-label="Sudut pandang interior" className="grid grid-cols-2 gap-1">
        {(['first', 'third'] as const).map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={walkView === view}
            onClick={() => setWalkView(view)}
            className={cn(
              'h-7 rounded-md border text-xs font-medium transition-colors',
              walkView === view ? 'border-cm-accent bg-cm-accent-fill text-white' : 'border-border text-ink-secondary hover:border-border-strong hover:text-ink-primary',
            )}
          >
            {view === 'first' ? 'Orang pertama' : 'Orang ketiga'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={ceiling} onChange={(event) => setCeiling(event.target.checked)} />
          Plafon
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={cutWalls} onChange={(event) => setCutWalls(event.target.checked)} />
          Potong dinding
        </label>
      </div>
      <p className="leading-relaxed">
        Seret untuk menoleh · panah / W A S D untuk berjalan (tahan untuk terus) · Shift + panah memutar. Dinding & jendela menghalangi; masuk ruang hanya
        lewat pintu/bukaan di denah.
      </p>
    </div>
  )
}

const WALK_BUTTONS: Array<{ direction: WalkDirection; label: string; icon: ComponentType<{ className?: string }>; cell: string }> = [
  { direction: 'forward', label: 'Maju', icon: ChevronUp, cell: 'col-start-2' },
  { direction: 'left', label: 'Geser kiri', icon: ChevronLeft, cell: 'col-start-1 row-start-2' },
  { direction: 'back', label: 'Mundur', icon: ChevronDown, cell: 'col-start-2 row-start-2' },
  { direction: 'right', label: 'Geser kanan', icon: ChevronRight, cell: 'col-start-3 row-start-2' },
]

/** Tombol berjalan (layar sentuh & tetikus): tekan = satu langkah, tahan = terus berjalan. */
function WalkPad() {
  return (
    <div role="group" aria-label="Tombol berjalan" className="grid shrink-0 grid-cols-3 grid-rows-2 gap-0.5">
      {WALK_BUTTONS.map(({ direction, label, icon: Icon, cell }) => (
        <button
          key={direction}
          type="button"
          aria-label={label}
          title={label}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            startWalk(direction)
          }}
          onPointerUp={() => stopWalk(direction)}
          onPointerCancel={() => stopWalk(direction)}
          onLostPointerCapture={() => stopWalk(direction)}
          onClick={(event) => {
            // Keyboard (Enter/Spasi) tidak memicu pointer: satu langkah.
            if (event.detail !== 0) return
            startWalk(direction)
            stopWalk(direction)
          }}
          className={cn(
            'flex size-7 touch-none select-none items-center justify-center rounded-md border border-border-strong bg-surface text-ink-primary hover:bg-surface-hover',
            cell,
          )}
        >
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  )
}

/** Bagian panel lantai berdenah: penampil denah 2D, inspektur ruang, daftar ruang dari denah. */
export function DetailFloorSection({ spec }: { spec: DetailedFloorSpec }) {
  const state = useFloorPlan(spec)
  const openDialog = useCampusMapStore((s) => s.openDialog)
  if (!state || state.status === 'loading') {
    return (
      <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-tertiary" role="status">
        <Loader2 className="size-3.5 animate-spin" aria-hidden /> Memuat rekonstruksi denah…
      </p>
    )
  }
  if (state.status === 'error') {
    return <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Rekonstruksi denah gagal dimuat: {state.message}</p>
  }
  return (
    <div className="mt-2 flex flex-col gap-3">
      <PlanViewer spec={spec} data={state.data} onExpand={() => openDialog('plan')} />
      <DetailRoomInspector spec={spec} data={state.data} />
      <DetailRoomList data={state.data} />
      <ReconstructionNote spec={spec} data={state.data} />
    </div>
  )
}

function DetailRoomInspector({ spec, data }: { spec: DetailedFloorSpec; data: FloorPlanData }) {
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const setMode = useCampusMapStore((s) => s.setDetailMode)
  const mode = useCampusMapStore((s) => s.detailMode)
  const isolatedRoomId = useCampusMapStore((s) => s.isolatedRoomId)
  const savedPose = useCampusMapStore((s) => s.savedPose)
  const focusRoom = useCampusMapStore((s) => s.focusRoom)
  const isolateRoom = useCampusMapStore((s) => s.isolateRoom)
  const returnToFloor = useCampusMapStore((s) => s.returnToFloor)
  const regionRef = useRef<HTMLDivElement>(null)
  // Ruang dipilih dari luar panel (pencarian, deep link, klik 3D): bawa inspekturnya ke pandangan panel.
  // Hanya kontainer gulir panel (`.cm-scroll`) yang digeser, bukan halaman; bila inspektur belum terlihat
  // penuh, judul ruang ditaruh di atas (scrollIntoView 'nearest' menyejajarkan sisi bawah inspektur yang tinggi).
  useEffect(() => {
    const region = regionRef.current
    const scroller = region?.closest<HTMLElement>('.cm-scroll')
    if (!region || !scroller) return
    const box = scroller.getBoundingClientRect()
    const rect = region.getBoundingClientRect()
    if (rect.top >= box.top && rect.bottom <= box.bottom) return
    scroller.scrollTop += rect.top - box.top - 8
  }, [selectedRoomId])
  if (!selectedRoomId || !selectedRoomId.startsWith(`${spec.floorId}-r-`)) return null
  const room = data.rooms.find((item) => item.id === selectedRoomId)
  if (!room) {
    return (
      <p className="rounded-lg border border-border px-3 py-2 text-xs text-ink-tertiary" role="status">
        Ruang “{selectedRoomId}” tidak ditemukan di data denah {spec.label}.
      </p>
    )
  }
  const interior = interiorBasis(room)
  const [width, depth] = roomExtent(room)
  const isolated = isolatedRoomId === room.id
  const buttonClass =
    'inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong px-2.5 text-xs font-medium text-ink-primary hover:bg-surface-hover disabled:opacity-50'
  return (
    <div ref={regionRef} aria-label={`Ruang ${room.name}`} role="region" className="rounded-lg border border-cm-accent/40 bg-cm-accent/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
          <DoorOpen className="size-4 shrink-0 text-cm-accent-text" aria-hidden />
          {room.name}
        </p>
        <button type="button" onClick={() => selectRoom(null)} className="shrink-0 text-xs font-medium text-ink-secondary hover:text-ink-primary hover:underline">
          Tutup
        </button>
      </div>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-xs">
        <dt className="text-ink-tertiary">Label di denah</dt>
        <dd className="text-ink-primary">{room.labelOnPlan ?? '—'}</dd>
        <dt className="text-ink-tertiary">Nama</dt>
        <dd>
          <ConfidenceBadge confidence={room.nameConfidence} />
        </dd>
        <dt className="text-ink-tertiary">Jenis</dt>
        <dd className="text-ink-primary">{ROOM_CATEGORY_LABEL[room.category]}</dd>
        <dt className="text-ink-tertiary">Lantai</dt>
        <dd className="flex flex-wrap items-center gap-1.5">
          <span className="text-ink-primary">
            {spec.label} · elevasi {formatLevel(data.levelM)}
          </span>
          <ConfidenceBadge confidence={data.levelConfidence} />
        </dd>
        <dt className="text-ink-tertiary">Poligon</dt>
        <dd className="flex flex-wrap items-center gap-1.5">
          <ConfidenceBadge confidence={room.confidence} />
          <span className="text-ink-tertiary">{room.polygonMethod === 'manual-trace' ? 'dilacak tangan' : 'ekstraksi otomatis'}</span>
        </dd>
        <dt className="text-ink-tertiary">Dimensi</dt>
        <dd className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums text-ink-primary">
            ± {formatMeters(width)} × {formatMeters(depth)} m
          </span>
          <span className="text-ink-tertiary">(kotak batas timur–barat × utara–selatan)</span>
          <ConfidenceBadge confidence="ESTIMATED" />
        </dd>
        <dt className="text-ink-tertiary">Luas</dt>
        <dd className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums text-ink-primary">± {formatSquareMeters(room.areaM2)}</span>
          <ConfidenceBadge confidence="ESTIMATED" />
        </dd>
        <dt className="text-ink-tertiary">Lantai ruang</dt>
        <dd className="text-ink-primary">{MATERIAL_BASIS_TEXT[interior.floor]}</dd>
        <dt className="text-ink-tertiary">Interior</dt>
        <dd className="text-ink-primary">{interior.text}</dd>
        <dt className="text-ink-tertiary">ID</dt>
        <dd className="break-all font-mono text-[11px] text-ink-secondary">{room.id}</dd>
      </dl>
      {room.note && <p className="mt-1.5 text-[11px] leading-relaxed text-ink-tertiary">{room.note}</p>}
      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-tertiary">
        Sumber: denah {data.source.file} (peta lokasi hotspot, kemungkinan 2020) — fungsi ruang bisa sudah berubah.
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {mode !== 'interior' && (
          <>
            <button type="button" onClick={focusRoom} className={buttonClass}>
              <Focus className="size-3.5" aria-hidden />
              Fokus kamera
            </button>
            <button type="button" onClick={() => (isolated ? returnToFloor() : isolateRoom(room.id))} aria-pressed={isolated} className={buttonClass}>
              <SquareDashed className="size-3.5" aria-hidden />
              {isolated ? 'Tampilkan seluruh lantai' : 'Isolasi ruang'}
            </button>
            {savedPose && !isolated && (
              <button type="button" onClick={returnToFloor} className={buttonClass}>
                <Undo2 className="size-3.5" aria-hidden />
                Kembali ke lantai
              </button>
            )}
          </>
        )}
        {mode !== 'interior' && room.category !== 'lift' && (
          <button type="button" onClick={() => setMode('interior')} className={buttonClass}>
            <Eye className="size-3.5" aria-hidden />
            Lihat interior ruang ini
          </button>
        )}
      </div>
    </div>
  )
}

/** Lebar (timur–barat) & kedalaman (utara–selatan) kotak batas poligon ruang, meter. */
function roomExtent(room: PlanRoom): [number, number] {
  const xs = room.polygon.map((point) => point[0])
  const ys = room.polygon.map((point) => point[1])
  return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
}

function formatMeters(value: number): string {
  return value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function interiorBasis(room: PlanRoom): { floor: 'floorCream' | 'floorNeutral' | 'floorStair' | 'floorLift'; text: string } {
  if (room.category === 'classroom') {
    return {
      floor: 'floorCream',
      text: 'Tipe ruang kuliah dari foto 2024 (S13): plafon ekspos, pipa sprinkler merah, lampu linear, kursi ber-tablet. Fungsi “kelas” ruang ini = hipotesis; tata letak ESTIMATED.',
    }
  }
  if (room.category === 'stair') return { floor: 'floorStair', text: 'Anak tangga dari kotak tangga di denah; jumlah & tinggi anak tangga ESTIMATED.' }
  if (room.category === 'lift') return { floor: 'floorLift', text: 'Kotak lift dari denah; interior lift tidak dimodelkan.' }
  return {
    floor: 'floorNeutral',
    text: 'Interior tidak dikarang: hanya perabot dari simbol denah (posisi teramati, bentuk ilustratif). Plafon & lampu ruang ini ILUSTRATIF.',
  }
}

function DetailRoomList({ data }: { data: FloorPlanData }) {
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const [query, setQuery] = useState('')
  const groups = useMemo(() => {
    const tokens = normalizeText(query).split(' ').filter(Boolean)
    const matches = (room: PlanRoom) =>
      tokens.length === 0 || tokens.every((token) => normalizeText(`${room.name} ${room.labelOnPlan ?? ''} ${ROOM_CATEGORY_LABEL[room.category]}`).includes(token))
    return ROOM_CATEGORY_ORDER.map((category) => ({ category, rooms: data.rooms.filter((room) => room.category === category && matches(room)) })).filter(
      (group) => group.rooms.length > 0,
    )
  }, [data.rooms, query])
  const shown = groups.reduce((sum, group) => sum + group.rooms.length, 0)
  return (
    <div className="flex flex-col gap-2" aria-label="Ruang dari denah" role="region">
      <p className="text-xs font-medium text-ink-secondary">Ruang dari denah ({data.rooms.length})</p>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Cari ruang di lantai ini…"
        aria-label="Cari ruang di lantai ini"
        className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-ink-primary placeholder:text-ink-tertiary"
      />
      {query && (
        <p className="text-[11px] text-ink-tertiary" role="status">
          {shown === 0 ? 'Tidak ada ruang yang cocok di lantai ini.' : `${shown} ruang cocok.`}
        </p>
      )}
      {groups.map(({ category, rooms }) => (
        <div key={category}>
          <p className="text-[11px] font-medium text-ink-tertiary">
            {ROOM_CATEGORY_LABEL[category]} <span className="tabular-nums">({rooms.length})</span>
          </p>
          <ul className="mt-1 flex flex-wrap gap-1">
            {rooms.map((room) => {
              const active = room.id === selectedRoomId
              return (
                <li key={room.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectRoom(active ? null : room.id)}
                    className={cn(
                      'rounded-md px-2 py-0.5 text-left text-xs transition-colors',
                      active ? 'bg-cm-accent-fill text-white' : 'bg-surface-hover text-ink-primary hover:bg-border',
                    )}
                  >
                    {room.name}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

function ReconstructionNote({ spec, data }: { spec: DetailedFloorSpec; data: FloorPlanData }) {
  return (
    <details className="rounded-lg border border-border px-3 py-2 text-[11px] leading-relaxed text-ink-secondary">
      <summary className="cursor-pointer font-medium text-ink-primary">Dasar rekonstruksi & asumsi</summary>
      <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">
        <li>
          Elevasi {formatLevel(data.levelM)} <ConfidenceBadge confidence={data.levelConfidence} />; tinggi antarlantai{' '}
          {data.floorToFloorM.value.toLocaleString('id-ID')} m <ConfidenceBadge confidence={data.floorToFloorM.confidence} />: {data.floorToFloorM.basis}
        </li>
        <li>
          Dinding, kolom, bukaan, tangga, lift, ruang: posisi dari denah <ConfidenceBadge confidence="OBSERVED" /> — skala utara–selatan{' '}
          <ConfidenceBadge confidence="ESTIMATED" />.
        </li>
        <li>
          Penempatan di kampus <ConfidenceBadge confidence={spec.placement.confidence} />: {spec.placement.basis}
        </li>
        <li>
          Tinggi lantai di adegan <ConfidenceBadge confidence="ESTIMATED" />: {spec.sceneElevation.basis}
        </li>
        {Object.entries(spec.assumptions).map(([key, value]) => (
          <li key={key}>
            {ASSUMPTION_LABEL[key as keyof DetailedFloorSpec['assumptions']]} {value.value.toLocaleString('id-ID')}
            {key === 'risers' ? '' : ' m'} <ConfidenceBadge confidence={value.confidence} />: {value.basis}
          </li>
        ))}
        {data.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </details>
  )
}

const ASSUMPTION_LABEL: Record<keyof DetailedFloorSpec['assumptions'], string> = {
  ceilingHeight: 'Tinggi plafon',
  doorHeight: 'Tinggi pintu',
  windowSill: 'Ambang bawah jendela',
  windowHead: 'Ambang atas jendela',
  passageHeight: 'Tinggi bukaan tanpa pintu',
  parapetHeight: 'Tinggi upstand teritis',
  railingHeight: 'Tinggi railing',
  risers: 'Jumlah anak tangga per lantai',
}
