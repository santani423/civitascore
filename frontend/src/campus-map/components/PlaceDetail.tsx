import { useId, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, Box, CircleAlert, DoorOpen, ExternalLink, ImageOff, Layers, MapPinned } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/utils/cn'
import { CATEGORY_META, ROOM_TYPE_LABEL, STATUS_LABEL, formatSquareMeters } from '../lib/labels'
import { useCampusMapStore } from '../store/campusMapStore'
import type { CampusPlace, FloorInfo, ModelAsset, RoomInfo, RoomType } from '../types'
import { useCampusMap } from './CampusMapContext'
import { FLOOR_STATUS_META, formatLevel } from '../building/labels'
import { BUILDING_FLOOR_STATUS, findDetailedFloor, floorStatusOf, type FloorPlanStatus } from '../building/registry'
import { DetailFloorSection } from './DetailFloor'
import { ConfidenceBadge, FactRow, SourceRefs } from './Provenance'
import { RouteButton, RoutePanel } from './RoutePanel'

function Section({ title, icon: Icon, children }: { title: string; icon?: typeof Layers; children: ReactNode }) {
  return (
    <section className="border-t border-border pt-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
        {Icon && <Icon className="size-3.5" aria-hidden />}
        {title}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  )
}

/** Panel detail tempat terpilih. Hanya menampilkan data yang punya sumber; sisanya ditulis "belum diketahui". */
export function PlaceDetail({ place }: { place: CampusPlace }) {
  const { manifest } = useCampusMap()
  const select = useCampusMapStore((s) => s.select)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const selectFloor = useCampusMapStore((s) => s.selectFloor)
  const modelError = useCampusMapStore((s) => s.modelErrors[place.id])
  const CategoryIcon = CATEGORY_META[place.category].icon
  const asset = manifest.places[place.id]
  const floor = place.levels.find((level) => level.id === selectedFloorId) ?? null
  const status = place.status.value ?? 'unknown'

  return (
    <article aria-labelledby="cm-detail-title" className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => select(null)}
        className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink-primary"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Seluruh kampus
      </button>

      <header className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-cm-accent-fill text-white">
          <CategoryIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="cm-detail-title" className="text-lg font-semibold leading-tight tracking-tight text-ink-primary">
            {place.name}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge variant="neutral">{CATEGORY_META[place.category].label}</Badge>
            <Badge variant={status === 'operational' ? 'success' : 'neutral'} title={place.status.note}>
              {STATUS_LABEL[status]}
            </Badge>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        <RouteButton place={place} />
      </div>
      <RoutePanel place={place} />

      {place.summary.value ? (
        <p className="text-sm leading-relaxed text-ink-secondary">
          {place.summary.value} <SourceRefs ids={place.summary.sources} />
        </p>
      ) : (
        <p className="text-sm italic text-ink-tertiary">{place.summary.note ?? 'Deskripsi belum tersedia.'}</p>
      )}

      <Section title="Data utama">
        <dl className="-my-2 divide-y divide-border">
          {place.kind === 'building' && (
            <>
              <FactRow label="Jumlah lantai" fact={place.floorCount} format={(value) => `${value} lantai`} />
              <FactRow label="Luas lantai total" fact={place.grossFloorArea} format={formatSquareMeters} />
            </>
          )}
          <FactRow label={place.kind === 'building' ? 'Luas footprint' : 'Luas area'} fact={place.footprintArea} format={formatSquareMeters} />
        </dl>
      </Section>

      {place.kind === 'building' && <FloorSection place={place} floor={floor} onSelect={selectFloor} />}

      {place.kind === 'building' && (
        <Section title="Fasilitas">
          {place.facilities.length === 0 ? (
            <p className="text-sm italic text-ink-tertiary">Belum ada data fasilitas yang bersumber.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {place.facilities.map((facility) => {
                const facilityFloor = place.levels.find((level) => level.id === facility.floorId)
                return (
                  <li key={facility.name} className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-sm text-ink-primary">
                      {facility.name}{' '}
                      {facilityFloor && (
                        <button
                          type="button"
                          onClick={() => selectFloor(facilityFloor.id)}
                          className="text-xs font-medium text-cm-accent-text hover:underline"
                        >
                          {facilityFloor.label}
                        </button>
                      )}{' '}
                      <SourceRefs ids={facility.sources} />
                      {facility.note && <span className="block text-xs text-ink-tertiary">{facility.note}</span>}
                    </span>
                    <ConfidenceBadge confidence={facility.confidence} />
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
      )}

      <Section title="Foto" icon={ImageOff}>
        {place.photos.length === 0 ? (
          <p className="text-sm italic text-ink-tertiary">Foto belum tersedia (perlu foto resmi dengan izin penggunaan).</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {place.photos.map((photo) => (
              <figure key={photo.url}>
                <img src={photo.url} alt={photo.caption} loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover" />
                <figcaption className="mt-1 text-xs text-ink-secondary">
                  {photo.caption} <SourceRefs ids={photo.sources} />
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </Section>

      {(place.massing || asset) && (
        <Section title="Model 3D" icon={Box}>
          {modelError && (
            <Alert variant="warning" className="mb-2" title="Model GLB gagal dimuat">
              Menampilkan placeholder. {modelError}
            </Alert>
          )}
          {asset && !modelError ? (
            <ModelInfo asset={asset} />
          ) : place.massing ? (
            <div className="rounded-lg border border-dashed border-border-strong cm-muted px-3 py-2.5">
              <p className="flex items-center justify-between gap-2 text-sm font-medium text-ink-primary">
                Placeholder geometris — bukan model asli
                <ConfidenceBadge confidence={place.massing.confidence} />
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Footprint dari OpenStreetMap{place.parts.length > 1 ? ` (${place.parts.map((part) => part.name).join(', ')})` : ''}. Tinggi
                model {place.massing.height.toLocaleString('id-ID')} m: {place.massing.basis}
              </p>
            </div>
          ) : null}
        </Section>
      )}

      {place.notes.length > 0 && (
        <Section title="Catatan data" icon={CircleAlert}>
          <ul className="flex flex-col gap-1.5">
            {place.notes.map((note) => (
              <li key={note} className="text-xs leading-relaxed text-ink-secondary">
                • {note}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <button
        type="button"
        onClick={() => select(null)}
        className="mt-1 inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border-strong text-sm font-medium text-ink-primary transition-colors hover:bg-surface-hover"
      >
        <MapPinned className="size-4" aria-hidden />
        Kembali ke tampilan seluruh kampus
      </button>
    </article>
  )
}

const ROOM_ORDER: RoomType[] = ['classroom', 'laboratory', 'library', 'meeting', 'administration', 'worship', 'public', 'residential', 'other']

/** Penanda status rekonstruksi lantai di tombol lantai (aria-hidden — status dibacakan lewat aria-describedby). */
function FloorStatusMark({ status }: { status: FloorPlanStatus | null }) {
  if (status === 'geometry') return <span aria-hidden className="ml-1 inline-block size-1.5 rounded-full bg-emerald-500 align-middle" />
  if (status === 'no-plan') return <span aria-hidden className="ml-1 inline-block size-1.5 rounded-full border border-current align-middle opacity-70" />
  if (status === 'unverified') return <span aria-hidden className="ml-0.5 align-middle opacity-70">?</span>
  return null
}

function FloorSection({ place, floor, onSelect }: { place: CampusPlace; floor: FloorInfo | null; onSelect: (floorId: string | null) => void }) {
  const levels = useMemo(() => [...place.levels].sort((a, b) => b.order - a.order), [place.levels])
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const room = floor?.rooms.find((item) => item.id === selectedRoomId) ?? null
  const detail = floor ? findDetailedFloor(place.id, floor.id) : null
  const statuses = BUILDING_FLOOR_STATUS[place.id] ?? null
  // Lantai yang keberadaannya belum terverifikasi (mis. atap): bukan level di data tempat, jadi tidak dipilih ke store.
  const unverified = useMemo(() => statuses?.filter((entry) => entry.status === 'unverified') ?? [], [statuses])
  const [openUnverified, setOpenUnverified] = useState<string | null>(null)
  const unverifiedEntry = floor ? null : (unverified.find((entry) => entry.floorId === openUnverified) ?? null)
  const floorStatus = floor ? floorStatusOf(place.id, floor.id) : null
  const legendId = useId()

  if (levels.length === 0) {
    return (
      <Section title="Lantai & ruangan" icon={Layers}>
        <p className="text-sm italic text-ink-tertiary">Daftar lantai dan ruangan belum tersedia untuk gedung ini.</p>
      </Section>
    )
  }

  const grouped = floor
    ? ROOM_ORDER.map((type) => ({ type, rooms: floor.rooms.filter((room) => room.type === type) })).filter((group) => group.rooms.length > 0)
    : []
  const describedBy = (status: FloorPlanStatus | null) => (status ? `${legendId}-${status}` : undefined)

  return (
    <Section title="Lantai & ruangan" icon={Layers}>
      <p className="mb-2 text-xs text-ink-tertiary">Pilih lantai untuk menyorotnya pada model.</p>
      <div role="group" aria-label="Pilih lantai" className="grid grid-cols-3 gap-1.5">
        {unverified.map((entry) => {
          const active = !floor && openUnverified === entry.floorId
          return (
            <button
              key={entry.floorId}
              type="button"
              aria-pressed={active}
              aria-describedby={describedBy('unverified')}
              onClick={() => {
                setOpenUnverified(active ? null : entry.floorId)
                if (floor) onSelect(null)
              }}
              className={cn(
                'h-9 truncate rounded-lg border border-dotted px-2 text-xs font-medium transition-colors',
                active ? 'border-cm-accent bg-cm-accent-fill text-white' : 'border-border-strong text-ink-tertiary hover:text-ink-primary',
              )}
            >
              {entry.label}
              <FloorStatusMark status="unverified" />
            </button>
          )
        })}
        {levels.map((level) => {
          const active = level.id === floor?.id
          const status = statuses ? (floorStatusOf(place.id, level.id)?.status ?? null) : null
          return (
            <button
              key={level.id}
              type="button"
              aria-pressed={active}
              aria-describedby={describedBy(status)}
              onClick={() => {
                setOpenUnverified(null)
                onSelect(active ? null : level.id)
              }}
              className={cn(
                'h-9 truncate rounded-lg border px-2 text-xs font-medium transition-colors',
                status === 'no-plan' ? 'border-dashed' : '',
                active ? 'border-cm-accent bg-cm-accent-fill text-white' : 'border-border text-ink-secondary hover:border-border-strong hover:text-ink-primary',
              )}
            >
              {level.label}
              <FloorStatusMark status={status} />
            </button>
          )
        })}
      </div>
      {statuses && (
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-tertiary" aria-label="Keterangan status lantai">
          {(['geometry', 'no-plan', 'unverified'] as const).map((status) => (
            <li key={status} id={`${legendId}-${status}`} className="flex items-center">
              <FloorStatusMark status={status} />
              <span className="ml-1">{FLOOR_STATUS_META[status].short}</span>
            </li>
          ))}
        </ul>
      )}

      {unverifiedEntry && (
        <div className="mt-3 rounded-lg border border-dotted border-border-strong p-3" role="region" aria-label={`${unverifiedEntry.label} — belum terverifikasi`}>
          <p className="flex items-center justify-between gap-2 text-sm font-medium text-ink-primary">
            {unverifiedEntry.label}
            <ConfidenceBadge confidence="UNKNOWN" />
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{FLOOR_STATUS_META.unverified.text}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-tertiary">{unverifiedEntry.basis}</p>
        </div>
      )}

      {floor && (
        <div className="mt-3 rounded-lg border border-border p-3">
          <p className="text-sm font-medium text-ink-primary">{floor.label}</p>
          {floor.planUrl ? (
            <img src={floor.planUrl} alt={`Denah ${place.name} ${floor.label}`} className="mt-2 w-full rounded-md border border-border" />
          ) : detail ? (
            <p className="mt-0.5 text-xs text-ink-tertiary">Direkonstruksi dari denah resmi — status bukti per elemen ditandai.</p>
          ) : floorStatus?.status === 'no-plan' ? (
            <div className="mt-1 rounded-md border border-dashed border-border-strong px-2.5 py-2 text-xs text-ink-secondary" role="note">
              <p className="font-medium text-ink-primary">Denah lantai ini tidak tersedia</p>
              <p className="mt-0.5 leading-relaxed">
                {FLOOR_STATUS_META['no-plan'].text} Geometri lantai lain tidak disalin.
                {floorStatus.levelM && (
                  <>
                    {' '}
                    Elevasi {formatLevel(floorStatus.levelM.value)} <ConfidenceBadge confidence={floorStatus.levelM.confidence} />: {floorStatus.levelM.basis}
                  </>
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-tertiary">{floorStatus.basis}</p>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-ink-tertiary">Denah resmi belum tersedia — posisi ruangan tidak digambar.</p>
          )}
          {detail && <DetailFloorSection spec={detail} />}
          {grouped.length === 0 ? (
            <p className="mt-2 text-sm italic text-ink-tertiary">Belum ada ruangan tercatat di lantai ini.</p>
          ) : (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-xs font-medium text-ink-secondary">
                Inventaris ruang (S04) <span className="font-normal text-ink-tertiary">— daftar nama, bukan posisi atau geometri</span>
              </p>
              {room && <RoomCard place={place} floor={floor} room={room} detailed={detail !== null} onClose={() => selectRoom(null)} />}
              {grouped.map((group) => (
                <RoomGroup key={group.type} type={group.type} rooms={group.rooms} selectedId={selectedRoomId} onSelect={selectRoom} />
              ))}
              <p className="text-[11px] leading-relaxed text-ink-tertiary">
                Dari daftar lokasi hotspot Wi-Fi resmi (2020) <SourceRefs ids={['S04']} /> — bukan daftar ruangan lengkap.
              </p>
            </div>
          )}
        </div>
      )}
    </Section>
  )
}

function RoomGroup({
  type,
  rooms,
  selectedId,
  onSelect,
}: {
  type: RoomType
  rooms: RoomInfo[]
  selectedId: string | null
  onSelect: (roomId: string | null) => void
}) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-secondary">
        {ROOM_TYPE_LABEL[type]} <span className="tabular-nums text-ink-tertiary">({rooms.length})</span>
      </p>
      <ul className="mt-1 flex flex-wrap gap-1">
        {rooms.map((room) => {
          const active = room.id === selectedId
          return (
            <li key={room.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(active ? null : room.id)}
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
  )
}

/** Info ruangan terpilih. Posisi pada denah hanya ditampilkan bila datanya ada — tidak pernah ditebak. */
function RoomCard({
  place,
  floor,
  room,
  detailed,
  onClose,
}: {
  place: CampusPlace
  floor: FloorInfo
  room: RoomInfo
  detailed: boolean
  onClose: () => void
}) {
  return (
    <div aria-label={`Ruangan ${room.name}`} role="region" className="rounded-lg border border-cm-accent/40 bg-cm-accent/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
          <DoorOpen className="size-4 shrink-0 text-cm-accent-text" aria-hidden />
          {room.name}
        </p>
        <button type="button" onClick={onClose} className="shrink-0 text-xs font-medium text-ink-secondary hover:text-ink-primary hover:underline">
          Tutup
        </button>
      </div>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        <dt className="text-ink-tertiary">Jenis</dt>
        <dd className="text-ink-primary">{ROOM_TYPE_LABEL[room.type]}</dd>
        <dt className="text-ink-tertiary">Lokasi</dt>
        <dd className="text-ink-primary">
          {place.name}, {floor.label}
        </dd>
        <dt className="text-ink-tertiary">Sumber</dt>
        <dd>
          <SourceRefs ids={room.sources} />
        </dd>
      </dl>
      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary">
        {room.position
          ? 'Titik ruangan ditandai pada peta.'
          : detailed
            ? 'Posisi ruang ini di denah belum tersedia: kode ruangnya tidak tertulis di denah lantai ini, jadi belum dicocokkan ke poligon denah (tidak ditebak).'
            : 'Posisi ruangan di dalam lantai belum tersedia (belum ada denah resmi) — yang disorot di peta adalah lantainya.'}
      </p>
      {room.note && <p className="mt-1 text-[11px] text-ink-tertiary">{room.note}</p>}
      <div className="mt-2">
        <RouteButton place={place} label="Rute ke gedung ini" />
      </div>
    </div>
  )
}

/** Keterangan model GLB dari manifest: nama, versi, LOD, sumber/atribusi. */
function ModelInfo({ asset }: { asset: ModelAsset }) {
  const extras = [
    asset.lods?.length ? `${asset.lods.length} tingkat detail (LOD) menurut jarak kamera` : null,
    asset.detailUrl ? 'model detail dimuat saat gedung dipilih' : null,
  ].filter(Boolean)
  return (
    <div className="text-sm text-ink-secondary">
      <p>
        Model GLB dari manifest{asset.name ? `: ${asset.name}` : ''}
        {asset.version ? ` (versi ${asset.version})` : ''}.
        {asset.confidence && <ConfidenceBadge confidence={asset.confidence} className="ml-1.5" />}
      </p>
      {extras.length > 0 && <p className="mt-0.5 text-xs text-ink-tertiary">{extras.join('; ')}.</p>}
      {asset.sources?.length ? (
        <ul className="mt-1.5 flex flex-col gap-0.5 text-xs">
          {asset.sources.map((source) => (
            <li key={`${source.title}-${source.url ?? ''}`}>
              {source.url ? (
                <a href={source.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-ink-primary hover:text-cm-accent-text hover:underline">
                  {source.title}
                  <ExternalLink className="size-3" aria-hidden />
                </a>
              ) : (
                <span className="text-ink-primary">{source.title}</span>
              )}
              {[source.author, source.license, source.capturedAt].some(Boolean) && (
                <span className="text-ink-tertiary"> — {[source.author, source.license, source.capturedAt].filter(Boolean).join(' · ')}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-0.5 text-xs text-ink-tertiary">Sumber/atribusi model belum dicantumkan di manifest.</p>
      )}
      {asset.note && <p className="mt-1 text-xs text-ink-tertiary">{asset.note}</p>}
    </div>
  )
}
