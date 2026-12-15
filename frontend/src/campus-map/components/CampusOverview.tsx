import { useState } from 'react'
import { ChevronDown, Info } from 'lucide-react'
import { cn } from '@/utils/cn'
import { useModelCoverage } from '../hooks/useModelCoverage'
import { formatSquareMeters } from '../lib/labels'
import { useCampusMap } from './CampusMapContext'
import { ConfidenceBadge, FactRow, SourceRefs } from './Provenance'

/** Ringkasan kampus + fasilitas yang lokasinya belum bisa dipetakan. */
export function CampusOverview() {
  const { data, openSources } = useCampusMap()
  const { campus } = data
  const [expanded, setExpanded] = useState(false)
  const coverage = useModelCoverage()

  return (
    <section aria-labelledby="cm-campus-title" className="rounded-xl border border-border bg-surface">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="min-w-0">
          <span id="cm-campus-title" className="block text-sm font-semibold text-ink-primary">
            {campus.name}
          </span>
          <span className="block text-xs text-ink-secondary">{campus.university}</span>
        </span>
        <ChevronDown className={cn('mt-0.5 size-4 shrink-0 text-ink-tertiary transition-transform', expanded && 'rotate-180')} aria-hidden />
      </button>

      {expanded && (
        <div className="border-t border-border px-4 pb-3">
          <dl className="divide-y divide-border">
            <FactRow label="Alamat" fact={campus.address} format={(value) => value} />
            <FactRow label="Diresmikan" fact={campus.opened} format={(value) => value} />
            <FactRow label="Luas lahan" fact={campus.landArea} format={formatSquareMeters} />
            <FactRow label="Ruang terbuka" fact={campus.openSpaceShare} format={(value) => `${value.toLocaleString('id-ID')}% dari lahan`} />
            <FactRow label="Akses transportasi umum" fact={campus.access} format={(value) => value} />
          </dl>

          {campus.unmappedFacilities.length > 0 && (
            <div className="mt-2">
              <p className="text-xs font-medium text-ink-primary">Fasilitas lain — lokasi belum dipetakan</p>
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {campus.unmappedFacilities.map((facility) => (
                  <li key={facility.name} className="flex items-start justify-between gap-2 text-xs">
                    <span className="text-ink-secondary">
                      {facility.name} <SourceRefs ids={facility.sources} />
                      {facility.note && <span className="block text-ink-tertiary">{facility.note}</span>}
                    </span>
                    <ConfidenceBadge confidence={facility.confidence} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="flex items-start gap-2 border-t border-border cm-muted px-4 py-2.5 text-xs text-ink-secondary">
        <Info className="mt-0.5 size-3.5 shrink-0 text-cm-accent" aria-hidden />
        <p>
          {coverage.withModel === 0 ? (
            <>
              Massa gedung adalah <strong className="font-medium text-ink-primary">placeholder geometris</strong> dari footprint OpenStreetMap;
              tinggi berupa estimasi.
            </>
          ) : coverage.withModel < coverage.buildings ? (
            <>
              <strong className="font-medium text-ink-primary">
                {coverage.withModel} dari {coverage.buildings} gedung
              </strong>{' '}
              memakai model GLB; sisanya placeholder geometris dari footprint OpenStreetMap. Status verifikasi tiap model ada di panel detail.
            </>
          ) : (
            <>
              Seluruh gedung memakai <strong className="font-medium text-ink-primary">model GLB</strong>. Status verifikasi tiap model ada di panel
              detail.
            </>
          )}{' '}
          <button type="button" onClick={openSources} className="font-medium text-cm-accent-text hover:underline">
            Sumber & akurasi data
          </button>
        </p>
      </div>
    </section>
  )
}
