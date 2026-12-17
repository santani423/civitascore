import { useEffect, useId, useRef, type ReactNode } from 'react'
import { ExternalLink, Hand, Keyboard, Mouse, X } from 'lucide-react'
import { CONFIDENCE_META } from '../lib/labels'
import { CAMPUS_MAP_SOURCE } from '../services/campusMapService'
import type { Confidence } from '../types'
import { useCampusMap } from './CampusMapContext'
import { ConfidenceBadge } from './Provenance'

/**
 * Dialog yang dirender DI DALAM elemen peta (bukan portal ke <body>) supaya
 * tetap terlihat saat peta dalam mode layar penuh.
 */
export function MapDialog({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    return () => previous?.focus?.()
  }, [])

  return (
    <div
      className="absolute inset-0 z-50 flex items-end justify-center bg-black/40 p-3 animate-fade-in sm:items-center sm:p-6"
      onClick={onClose}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className={`flex max-h-full w-full ${wide ? 'max-w-5xl' : 'max-w-xl'} flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-popover animate-rise-in`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 id={titleId} className="text-base font-semibold text-ink-primary">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex size-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="cm-scroll overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

function HelpGroup({ icon: Icon, title, items }: { icon: typeof Mouse; title: string; items: Array<[string, string]> }) {
  return (
    <section>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
        <Icon className="size-4 text-cm-accent" aria-hidden />
        {title}
      </h3>
      <dl className="mt-2 grid grid-cols-[minmax(0,9rem)_1fr] gap-x-3 gap-y-1.5 text-sm">
        {items.map(([gesture, action]) => (
          <div key={gesture} className="contents">
            <dt className="font-medium text-ink-primary">{gesture}</dt>
            <dd className="text-ink-secondary">{action}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function ControlsHelp() {
  return (
    <div className="flex flex-col gap-5">
      <HelpGroup
        icon={Mouse}
        title="Mouse & trackpad"
        items={[
          ['Seret kiri', 'Putar kamera'],
          ['Seret kanan', 'Geser peta (pan)'],
          ['Gulir / cubit trackpad', 'Perbesar & perkecil ke arah pointer'],
          ['Klik gedung', 'Buka detail & fokuskan kamera'],
        ]}
      />
      <HelpGroup
        icon={Hand}
        title="Layar sentuh"
        items={[
          ['Satu jari', 'Putar kamera'],
          ['Dua jari — cubit', 'Perbesar & perkecil'],
          ['Dua jari — geser', 'Geser peta (pan)'],
          ['Ketuk gedung', 'Buka detail'],
        ]}
      />
      <HelpGroup
        icon={Keyboard}
        title="Keyboard (saat peta aktif)"
        items={[
          ['← ↑ → ↓', 'Geser peta'],
          ['Shift + ← / →', 'Putar kamera'],
          ['+ / −', 'Perbesar / perkecil'],
          ['0', 'Reset kamera'],
          ['Esc', 'Kembali ke seluruh kampus'],
        ]}
      />
      <p className="rounded-lg bg-surface-hover px-3 py-2 text-xs text-ink-secondary">
        Tombol di sisi kanan peta: zoom, reset kamera, sudut pandang (isometrik, tampak atas, empat arah mata angin), label, layar penuh. Kompas
        menunjukkan arah utara; klik untuk menghadap utara.
      </p>
    </div>
  )
}

export function DataSourcesPanel() {
  const { data, university } = useCampusMap()
  const levels: Confidence[] = ['VERIFIED', 'OBSERVED', 'ESTIMATED', 'UNKNOWN']

  return (
    <div className="flex flex-col gap-5 text-sm">
      <section>
        <h3 className="font-semibold text-ink-primary">Tingkat kepastian</h3>
        <ul className="mt-2 flex flex-col gap-1.5">
          {levels.map((level) => (
            <li key={level} className="flex items-start gap-2">
              <ConfidenceBadge confidence={level} className="mt-0.5 shrink-0" />
              <span className="text-ink-secondary">
                <span className="font-mono text-[11px] text-ink-tertiary">{level}</span> — {CONFIDENCE_META[level].description}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="font-semibold text-ink-primary">Catatan akurasi</h3>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-ink-secondary">
          {data.campus.dataNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
          <li>
            Titik acuan adegan: {data.campus.sceneOrigin.lat}, {data.campus.sceneOrigin.lon}. {data.campus.sceneOrigin.note}
          </li>
        </ul>
      </section>

      <section>
        <h3 className="font-semibold text-ink-primary">Sumber</h3>
        <ul className="mt-2 flex flex-col divide-y divide-border">
          {data.sources.map((source) => (
            <li key={source.id} className="py-2">
              <p className="font-medium text-ink-primary">
                <span className="mr-1.5 font-mono text-xs text-ink-tertiary">{source.id}</span>
                {source.url ? (
                  <a href={source.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 hover:text-cm-accent-text hover:underline">
                    {source.title}
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                ) : (
                  source.title
                )}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">{source.reliability}</p>
              <p className="mt-0.5 text-[11px] text-ink-tertiary">
                {[source.date && `Tanggal: ${source.date}`, source.accessed && `Diakses: ${source.accessed}`, source.license].filter(Boolean).join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <p className="rounded-lg bg-surface-hover px-3 py-2 text-xs text-ink-secondary">
        Geometri diekstraksi {data.attribution.extractedAt} dari {data.attribution.text} ({data.attribution.license}). Sumber data aplikasi:{' '}
        {CAMPUS_MAP_SOURCE === 'api' ? 'API backend' : 'konfigurasi lokal (src/campus-map/data)'}, untuk universitas aktif {university.name} (
        {university.code}).
      </p>
    </div>
  )
}
