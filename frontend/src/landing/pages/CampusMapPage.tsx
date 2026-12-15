import { Suspense, lazy } from 'react'
import { cn } from '@/utils/cn'
import { MAP_FRAME_HEIGHT } from '@/campus-map/lib/layout'
import { usePmbTheme } from '@/pmb/components/usePmbTheme'
import { useLandingI18n } from '../i18n'
import { useDocumentMeta } from '../hooks/useDocumentSetup'
import { LANDING_PATHS } from '../paths'
import { Breadcrumbs } from '../components/layout/Breadcrumbs'

// The map module (and, inside it, three.js) is fetched only when this page opens.
const CampusMap = lazy(() => import('@/campus-map/pages/CampusMapPage').then((module) => ({ default: module.CampusMapPage })))

/**
 * Public /peta-kampus: the existing 3D Campus Map (src/campus-map) inside the
 * Visitor layout. No sign-in needed — the map resolves the university from the
 * public context (`?kampus=` / PMB campus code / domain) for visitors and from
 * the session's tenant for signed-in users. Managing the map stays behind
 * ProtectedRoute at /peta-kampus/kelola.
 */
export default function CampusMapPage() {
  const { m } = useLandingI18n()
  const c = m.campusMap
  // Shared components inside the map (Button, Alert, Modal…) follow the landing palette, as on the PMB pages.
  usePmbTheme()
  useDocumentMeta({ title: c.metaTitle, description: c.metaDescription, ogLocale: m.meta.ogLocale, path: LANDING_PATHS.campusMap })

  const header = (
    <>
      <h1 id="campus-map-title" className="text-[1.375rem] font-bold leading-tight tracking-tight text-lp-fg sm:text-[1.875rem]">
        {c.title}
      </h1>
      {/* Phones: title + the campus line only, so the map keeps most of the screen. */}
      <p className="mt-1 hidden text-[1rem] text-lp-muted sm:block">
        {c.intro}
        {c.languageNote && <span className="ml-2 text-[0.8125rem] text-lp-subtle">{c.languageNote}</span>}
      </p>
    </>
  )

  return (
    <section aria-labelledby="campus-map-title" className="pb-10 pt-[calc(var(--lp-nav-h,4rem)+0.75rem)] sm:pb-14 sm:pt-[calc(var(--lp-nav-h,4.5rem)+0.5rem)]">
      <div className="lp-container max-w-[90rem]">
        <Breadcrumbs className="hidden sm:block" items={[{ label: m.nav.home, to: LANDING_PATHS.home }, { label: c.title }]} />
        <Suspense
          fallback={
            <div className="flex flex-col gap-3 sm:gap-4">
              <div className="min-w-0 pb-6">{header}</div>
              <p className={cn('flex items-center justify-center rounded-xl border border-lp-line bg-lp-surface text-[0.875rem] text-lp-muted', MAP_FRAME_HEIGHT)}>
                {c.loading}
              </p>
            </div>
          }
        >
          <CampusMap header={header} />
        </Suspense>
      </div>
    </section>
  )
}
