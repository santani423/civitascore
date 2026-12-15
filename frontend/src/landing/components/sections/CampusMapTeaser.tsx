import { Link } from 'react-router-dom'
import { ArrowRight, Box, Check } from 'lucide-react'
import { useLandingI18n } from '../../i18n'
import { LANDING_PATHS } from '../../paths'
import { buttonClass } from '../ui/buttonClass'
import { Reveal } from '../ui/Primitives'

/**
 * Home-page entry to the public 3D Campus Map (/peta-kampus), after the
 * academic section (the navbar's order). Only a link and an inline SVG:
 * the map module and three.js load when the map page itself opens.
 */
export function CampusMapTeaser() {
  const { m } = useLandingI18n()
  const t = m.campusMap.teaser

  return (
    <section aria-labelledby="campus-map-teaser-title" className="pt-[var(--lp-section-y)]">
      <div className="lp-container">
        <Reveal>
          <div className="relative isolate overflow-hidden rounded-lp-xl border border-lp-line bg-lp-surface px-6 py-10 shadow-lp-md sm:px-10 sm:py-12 lg:px-14">
            <div aria-hidden data-lp-decor className="lp-grid-bg pointer-events-none absolute inset-0 -z-10 opacity-60" />
            <div className="grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <p className="lp-eyebrow inline-flex items-center gap-2 text-lp-brand-text">
                  <Box size={16} aria-hidden />
                  {t.eyebrow}
                </p>
                <h2 id="campus-map-teaser-title" className="lp-h2 mt-3 text-lp-fg">
                  {t.title}
                </h2>
                <p className="lp-lead mt-4 max-w-2xl text-lp-muted">{t.body}</p>
                <ul className="mt-6 grid gap-2.5 sm:grid-cols-3 sm:gap-4">
                  {t.points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-[0.9375rem] font-medium text-lp-fg">
                      <Check size={18} aria-hidden className="mt-0.5 shrink-0 text-lp-brand-text" />
                      {point}
                    </li>
                  ))}
                </ul>
                <div className="mt-8 flex flex-col items-start gap-3 min-[420px]:flex-row min-[420px]:items-center">
                  <Link to={LANDING_PATHS.campusMap} className={buttonClass('primary', 'lg', 'group')}>
                    {t.cta}
                    <ArrowRight size={18} aria-hidden className="transition-transform duration-200 group-hover:translate-x-1" />
                  </Link>
                  <p className="lp-small text-lp-subtle">{t.note}</p>
                </div>
              </div>
              <div className="hidden lg:col-span-5 lg:block">
                <IsometricCampus />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/** Decorative isometric blocks (not a plan of any real campus): the map itself is on /peta-kampus. */
function IsometricCampus() {
  const neutral = { top: 'fill-lp-surface', left: 'fill-lp-sunken', right: 'fill-lp-line' }
  return (
    <svg viewBox="20 10 360 262" aria-hidden className="mx-auto w-full max-w-md drop-shadow-sm" strokeLinejoin="round">
      <polygon points="200,70 369.7,168 200,266 30.3,168" className="fill-lp-sunken stroke-lp-strong" strokeWidth="1.5" />
      <polyline points="124.8,113.4 203.6,158.9 121.2,206.5 212.1,259" fill="none" className="stroke-lp-accent" strokeWidth="3" strokeDasharray="6 6" strokeLinecap="round" />
      <Block faces={neutral} top="200,28 260.6,63 224.2,84 163.6,49" left="163.6,112 224.2,147 224.2,84 163.6,49" right="260.6,126 224.2,147 224.2,84 260.6,63" />
      <Block faces={neutral} top="278.8,101.5 333.4,133 272.7,168 218.2,136.5" left="218.2,171.5 272.7,203 272.7,168 218.2,136.5" right="333.4,168 272.7,203 272.7,168 333.4,133" />
      <Block faces={neutral} top="133.3,87.5 175.8,112 109.1,150.5 66.6,126" left="66.6,168 109.1,192.5 109.1,150.5 66.6,126" right="175.8,154 109.1,192.5 109.1,150.5 175.8,112" />
      <Block
        faces={{ top: 'fill-lp-accent', left: 'fill-lp-brand', right: 'fill-lp-brand-hover' }}
        top="187.9,98 248.5,133 200,161 139.4,126"
        left="139.4,210 200,245 200,161 139.4,126"
        right="248.5,217 200,245 200,161 248.5,133"
      />
      <g transform="translate(193.9 129.5)">
        <ellipse cx="0" cy="0" rx="9" ry="5" className="fill-lp-fg/20" />
        <path d="M0 -2 C -9 -14 -12 -20 -12 -27 a12 12 0 0 1 24 0 c0 7 -3 13 -12 25 z" className="fill-lp-surface stroke-lp-brand" strokeWidth="2.5" />
        <circle cx="0" cy="-27" r="4.5" className="fill-lp-brand" />
      </g>
    </svg>
  )
}

function Block({ faces, top, left, right }: { faces: { top: string; left: string; right: string }; top: string; left: string; right: string }) {
  return (
    <g className="stroke-lp-strong" strokeWidth="1">
      <polygon points={left} className={faces.left} />
      <polygon points={right} className={faces.right} />
      <polygon points={top} className={faces.top} />
    </g>
  )
}
