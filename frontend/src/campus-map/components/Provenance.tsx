import { CircleAlert } from 'lucide-react'
import { Badge, type BadgeVariant } from '@/components/ui/Badge'
import { cn } from '@/utils/cn'
import { CONFIDENCE_META } from '../lib/labels'
import type { Confidence, Fact } from '../types'
import { useCampusMap } from './CampusMapContext'

const CONFIDENCE_VARIANT: Record<Confidence, BadgeVariant> = {
  VERIFIED: 'success',
  OBSERVED: 'info',
  ESTIMATED: 'warning',
  UNKNOWN: 'neutral',
}

/** Label tingkat kepastian data (VERIFIED/OBSERVED/ESTIMATED/UNKNOWN). */
export function ConfidenceBadge({ confidence, className }: { confidence: Confidence; className?: string }) {
  const meta = CONFIDENCE_META[confidence]
  return (
    <Badge variant={CONFIDENCE_VARIANT[confidence]} className={cn('px-2 py-0 text-[11px]', className)} title={`${confidence} — ${meta.description}`}>
      {meta.label}
    </Badge>
  )
}

/** Rujukan sumber [S01] — tautan keluar bila sumbernya punya URL. */
export function SourceRefs({ ids, className }: { ids: string[]; className?: string }) {
  const { data } = useCampusMap()
  if (ids.length === 0) return null
  return (
    <span className={cn('inline-flex flex-wrap gap-1', className)}>
      {ids.map((id) => {
        const source = data.sources.find((item) => item.id === id)
        const label = `[${id}]`
        return source?.url ? (
          <a
            key={id}
            href={source.url}
            target="_blank"
            rel="noreferrer noopener"
            title={source.title}
            className="text-[11px] font-medium text-ink-secondary underline decoration-dotted underline-offset-2 hover:text-cm-accent-text"
          >
            {label}
          </a>
        ) : (
          <span key={id} title={source?.title ?? id} className="text-[11px] font-medium text-ink-tertiary">
            {label}
          </span>
        )
      })}
    </span>
  )
}

/** Baris fakta: label, nilai (atau "Belum diketahui"), tingkat kepastian, sumber, catatan, dan konflik. */
export function FactRow<T>({ label, fact, format }: { label: string; fact: Fact<T>; format: (value: T) => string }) {
  const known = fact.value !== null
  return (
    <div className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <dt className="text-xs text-ink-secondary">{label}</dt>
        <ConfidenceBadge confidence={fact.confidence} />
      </div>
      <dd className="mt-0.5">
        <span className={cn('text-sm', known ? 'font-medium text-ink-primary' : 'italic text-ink-tertiary')}>
          {known ? format(fact.value as T) : 'Belum diketahui'}
        </span>{' '}
        <SourceRefs ids={fact.sources} />
        {fact.alternatives?.map((alternative) => (
          <p key={String(alternative.value)} className="mt-1 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Sumber lain menyebut <strong>{format(alternative.value)}</strong> <SourceRefs ids={alternative.sources} />
            </span>
          </p>
        ))}
        {fact.note && <p className="mt-1 text-xs leading-relaxed text-ink-tertiary">{fact.note}</p>}
      </dd>
    </div>
  )
}
