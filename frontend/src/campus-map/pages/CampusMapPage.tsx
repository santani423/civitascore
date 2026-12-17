import { useEffect, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Building2, Info, MapPin, MapPinned, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/utils/cn'
import { CampusMapShell } from '../components/CampusMapShell'
import { CampusMapStateView } from '../components/CampusMapStateView'
import { useCampusMapData, type CampusMapLoad } from '../hooks/useCampusMapData'
import { MAP_FRAME_HEIGHT } from '../lib/layout'
import { findDetailedFloor } from '../building/registry'
import { MAP_URL_PARAMS, VIEW_PARAM_VALUES } from '../lib/urlParams'
import { useCanManageCampusMap } from '../permissions'
import { useCampusMapStore } from '../store/campusMapStore'
import type { CampusMapData } from '../types'
import '../styles/campus-map.css'

const { campus: CAMPUS_PARAM, place: PLACE_PARAM, floor: FLOOR_PARAM, room: ROOM_PARAM, view: VIEW_PARAM } = MAP_URL_PARAMS

/** Pilihan awal dari URL (id yang tidak dikenal diabaikan). */
function applySelectionFromUrl(data: CampusMapData) {
  const params = new URLSearchParams(window.location.search)
  const place = data.places.find((item) => item.id === params.get(PLACE_PARAM))
  if (!place) return
  const floor = place.levels.find((level) => level.id === params.get(FLOOR_PARAM)) ?? null
  const detailed = floor ? findDetailedFloor(place.id, floor.id) : null
  const roomParam = params.get(ROOM_PARAM)
  // Ruang dari denah (`<lantai>-r-…`) baru divalidasi saat data denah dimuat (panel menampilkan "tidak ditemukan").
  const room =
    floor?.rooms.find((item) => item.id === roomParam)?.id ??
    (detailed && roomParam && /^[a-z0-9-]+$/.test(roomParam) && roomParam.startsWith(`${floor?.id}-r-`) ? roomParam : null)
  const store = useCampusMapStore.getState()
  store.select(place.id, floor?.id ?? null, room)
  const view = params.get(VIEW_PARAM)
  if (detailed && view === VIEW_PARAM_VALUES.cutaway) store.setDetailMode('cutaway')
  else if (detailed && view === VIEW_PARAM_VALUES.interior) store.setDetailMode('interior')
}

function writeParam(params: URLSearchParams, key: string, value: string | null) {
  if (value) params.set(key, value)
  else params.delete(key)
}

/**
 * Isi halaman "3D Campus Map" (rute publik `/peta-kampus`, dibungkus layout
 * Visitor di src/landing/pages/CampusMapPage.tsx yang mengisi `header`).
 * Peta yang tampil selalu milik universitas aktif — konteks publik untuk
 * pengunjung, tenant sesi untuk pengguna yang login (useCampusMapData);
 * universitas tanpa peta mendapat empty state. Kampus, gedung, lantai, dan
 * ruangan terpilih disimpan di URL
 * (`?lokasi-kampus=bsd&lokasi=building-a&lantai=a-l7&ruang=...`) supaya tautan bisa dibagikan.
 */
export function CampusMapPage({ header }: { header?: ReactNode }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedCampus = searchParams.get(CAMPUS_PARAM)
  const { state, refetch } = useCampusMapData(requestedCampus)
  const openDialog = useCampusMapStore((s) => s.openDialog)
  const canManage = useCanManageCampusMap()
  const bundle = state.status === 'ready' ? state.bundle : null

  useEffect(() => {
    if (bundle) applySelectionFromUrl(bundle.data)
  }, [bundle])

  // Store → URL. `window.location.search` dipakai sebagai basis (bukan `prev`
  // dari setSearchParams) supaya parameter lain tidak tertimpa nilai basi.
  useEffect(
    () =>
      useCampusMapStore.subscribe((next, previous) => {
        if (
          next.selectedId === previous.selectedId &&
          next.selectedFloorId === previous.selectedFloorId &&
          next.selectedRoomId === previous.selectedRoomId &&
          next.detailMode === previous.detailMode
        )
          return
        const params = new URLSearchParams(window.location.search)
        writeParam(params, PLACE_PARAM, next.selectedId)
        writeParam(params, FLOOR_PARAM, next.selectedId ? next.selectedFloorId : null)
        writeParam(params, ROOM_PARAM, next.selectedId && next.selectedFloorId ? next.selectedRoomId : null)
        const detailed = findDetailedFloor(next.selectedId, next.selectedFloorId)
        writeParam(params, VIEW_PARAM, detailed && next.detailMode !== 'overview' ? VIEW_PARAM_VALUES[next.detailMode] : null)
        if (params.toString() !== window.location.search.replace(/^\?/, '')) setSearchParams(params, { replace: true })
      }),
    [setSearchParams],
  )

  // Status peta tidak dibawa ke kunjungan berikutnya / kampus lain.
  useEffect(() => () => useCampusMapStore.getState().reset(), [])
  useEffect(() => {
    if (!bundle) return
    return () => useCampusMapStore.getState().reset()
  }, [bundle])

  const switchCampus = (campusId: string) => {
    const params = new URLSearchParams(window.location.search)
    params.set(CAMPUS_PARAM, campusId)
    for (const key of [PLACE_PARAM, FLOOR_PARAM, ROOM_PARAM, VIEW_PARAM]) params.delete(key)
    setSearchParams(params, { replace: true })
  }

  const description =
    state.status === 'ready'
      ? `${state.bundle.campus.name} — ${state.university.name}`
      : state.status === 'no-campus' || state.status === 'error'
        ? state.university.name
        : state.status === 'tenant-error'
          ? 'Universitas belum dapat ditentukan'
          : 'Memuat data universitas…'

  const actions =
    state.status === 'ready' || canManage ? (
      <div className="flex flex-wrap items-center gap-2">
        {state.status === 'ready' && state.campuses.length > 1 && (
          <label className="flex items-center gap-2 text-sm text-ink-secondary">
            <Building2 className="size-4" aria-hidden />
            <span className="sr-only sm:not-sr-only">Kampus</span>
            <select
              value={state.bundle.campus.id}
              onChange={(event) => switchCampus(event.target.value)}
              className="h-8 rounded-lg border border-border-strong bg-surface px-2 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-primary"
              aria-label="Pilih kampus"
            >
              {state.campuses.map((campus) => (
                <option key={campus.id} value={campus.id}>
                  {campus.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* Hanya untuk pengguna login dengan permission kelola; pengunjung tidak pernah melihatnya. */}
        {canManage && state.status !== 'tenant-error' && (
          <Link
            to={ROUTES.petaKampusKelola}
            className="hidden h-8 items-center gap-1.5 rounded-lg border border-border-strong px-3 text-sm font-medium text-ink-primary transition-colors hover:bg-surface-hover sm:inline-flex"
          >
            <Settings2 className="size-4" aria-hidden />
            Kelola peta
          </Link>
        )}
        {state.status === 'ready' && (
          // Di layar kecil disembunyikan supaya peta muat satu layar; tautan yang sama ada di legenda & ringkasan kampus.
          <Button variant="outline" size="sm" className="hidden sm:inline-flex" leftIcon={<Info className="size-4" />} onClick={() => openDialog('sources')}>
            Sumber &amp; akurasi data
          </Button>
        )}
      </div>
    ) : null

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          {header}
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-secondary" data-campus-context>
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 truncate">{description}</span>
          </p>
        </div>
        {actions}
      </div>

      <PageBody state={state} onRetry={refetch} />
    </div>
  )
}

function PageBody({ state, onRetry }: { state: CampusMapLoad; onRetry: () => void }) {
  switch (state.status) {
    case 'loading':
      return (
        <div className={cn('flex gap-4 overflow-hidden rounded-xl border border-border bg-surface p-4', MAP_FRAME_HEIGHT)}>
          <div className="hidden w-[328px] shrink-0 flex-col gap-3 lg:flex">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
          <Skeleton className="min-w-0 flex-1" aria-label="Memuat peta kampus" />
        </div>
      )

    case 'tenant-error':
    case 'no-campus':
    case 'error':
      return <CampusMapStateView state={state} onRetry={onRetry} />

    case 'ready':
      return state.bundle.data.places.length > 0 ? (
        <CampusMapShell key={`${state.university.id}:${state.bundle.campus.id}`} bundle={state.bundle} />
      ) : (
        <EmptyState
          icon={MapPinned}
          title="Belum ada data gedung"
          description={`Data gedung untuk ${state.bundle.campus.name} belum tersedia.`}
          className="rounded-xl border border-border bg-surface"
        />
      )
  }
}
