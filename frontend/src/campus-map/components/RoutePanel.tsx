import { useId, useMemo } from 'react'
import { Footprints, Maximize2, TriangleAlert, X } from 'lucide-react'
import { formatRouteMetrics } from '../lib/routing'
import { useCampusMapStore } from '../store/campusMapStore'
import type { CampusPlace, LocalPoint } from '../types'
import { useCampusMap } from './CampusMapContext'

/** Tombol "Rute ke sini" — hanya untuk tempat yang tersambung ke jaringan jalur. */
export function RouteButton({ place, label = 'Rute ke sini' }: { place: CampusPlace; label?: string }) {
  const { router } = useCampusMap()
  const openRoute = useCampusMapStore((s) => s.openRoute)
  const active = useCampusMapStore((s) => s.route?.targetId === place.id)
  if (!router.endpoints.some((endpoint) => endpoint.id === place.id)) return null
  return (
    <button
      type="button"
      onClick={() => openRoute(place.id)}
      aria-pressed={active}
      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-strong px-3 text-sm font-medium text-ink-primary transition-colors hover:bg-surface-hover aria-pressed:border-cm-accent aria-pressed:text-cm-accent-text"
    >
      <Footprints className="size-4" aria-hidden />
      {label}
    </button>
  )
}

/**
 * Rute jalan kaki ke tempat terpilih. Jalur dihitung dari koordinat jaringan
 * jalur kampus; jarak & waktu tempuh hanya tampil bila jaringan itu sudah
 * divalidasi (`site.walkNetwork.validated`) — selain itu rute bersifat indikatif.
 */
export function RoutePanel({ place }: { place: CampusPlace }) {
  const { data, router } = useCampusMap()
  const request = useCampusMapStore((s) => s.route)
  const setRouteOrigin = useCampusMapStore((s) => s.setRouteOrigin)
  const closeRoute = useCampusMapStore((s) => s.closeRoute)
  const selectId = useId()
  const network = data.site.walkNetwork

  const result = useMemo(
    () => (request?.originId ? router.route(request.originId, place.id) : null),
    [router, request?.originId, place.id],
  )

  if (!request || request.targetId !== place.id) return null

  const origins = router.endpoints.filter((endpoint) => endpoint.id !== place.id)
  const gates = origins.filter((endpoint) => endpoint.kind === 'gate')
  const places = origins.filter((endpoint) => endpoint.kind === 'place')
  const metrics = result && network.validated ? formatRouteMetrics(result.networkLength + result.connectorLength, network.walkingSpeed) : null

  return (
    <section aria-label="Rute jalan kaki" className="rounded-xl border border-border bg-surface p-3 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
          <Footprints className="size-4 text-cm-accent-text" aria-hidden />
          Rute jalan kaki
        </h3>
        <button
          type="button"
          onClick={closeRoute}
          aria-label="Tutup rute"
          className="flex size-7 items-center justify-center rounded-md text-ink-tertiary hover:bg-surface-hover hover:text-ink-primary"
        >
          <X className="size-4" />
        </button>
      </div>

      <label htmlFor={selectId} className="mt-2 block text-xs font-medium text-ink-secondary">
        Dari
      </label>
      <select
        id={selectId}
        value={request.originId ?? ''}
        onChange={(event) => setRouteOrigin(event.target.value || null)}
        className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-surface px-2 text-sm text-ink-primary focus:border-cm-accent focus:outline-none focus:ring-2 focus:ring-cm-accent/40"
      >
        <option value="">Pilih titik awal…</option>
        {gates.length > 0 && (
          <optgroup label="Gerbang (OSM)">
            {gates.map((endpoint) => (
              <option key={endpoint.id} value={endpoint.id}>
                {endpoint.label}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Gedung & area">
          {places.map((endpoint) => (
            <option key={endpoint.id} value={endpoint.id}>
              {endpoint.label}
            </option>
          ))}
        </optgroup>
      </select>
      <p className="mt-1.5 text-xs text-ink-secondary">
        Ke: <span className="font-medium text-ink-primary">{place.name}</span>
      </p>

      {!request.originId ? (
        <p className="mt-2 text-xs text-ink-tertiary">Pilih titik awal untuk menampilkan rute di peta.</p>
      ) : !result ? (
        <p className="mt-2 text-xs text-ink-secondary">Rute tidak ditemukan pada jaringan jalur yang terpetakan.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {metrics ? (
            <p className="text-sm font-medium text-ink-primary" data-route-metrics>
              {metrics.distance} · {metrics.duration}
            </p>
          ) : (
            <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                <strong className="font-semibold">Rute indikatif.</strong> Jarak dan waktu tempuh tidak ditampilkan karena jaringan jalur belum
                divalidasi di lapangan.
              </span>
            </p>
          )}
          <ul className="flex flex-col gap-1 text-[11px] text-ink-secondary">
            <li className="flex items-center gap-2">
              <span className="h-1 w-5 shrink-0 rounded-full bg-[#1d6fe0] dark:bg-[#5aa2ff]" aria-hidden />
              Jalur terpetakan (jalan servis, footway, track OSM)
            </li>
            <li className="flex items-center gap-2">
              <span className="w-5 shrink-0 border-t-2 border-dashed border-[#1d6fe0] dark:border-[#5aa2ff]" aria-hidden />
              Sambungan ke gedung — pintu masuk belum diketahui
            </li>
          </ul>
          <p className="text-[11px] leading-relaxed text-ink-tertiary">{network.basis}</p>
          <button
            type="button"
            onClick={() => {
              const points: LocalPoint[] = [...result.network, ...result.connectors.flat()]
              useCampusMapStore.getState().cameraApi?.fitPoints(points)
            }}
            className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink-primary"
          >
            <Maximize2 className="size-3.5" aria-hidden />
            Lihat seluruh rute
          </button>
        </div>
      )}
    </section>
  )
}
