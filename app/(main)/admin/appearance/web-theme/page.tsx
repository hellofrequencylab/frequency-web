import Link from 'next/link'
import { ChevronDown, ChevronUp, ExternalLink, Palette, X } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { cn } from '@/lib/utils'
import {
  WEB_THEME_DIALS,
  WEB_THEME_KITS,
  WEB_THEME_LOOKS,
  readWebThemeSegment,
  webThemeDials,
  webThemeDiffers,
  webThemeEdited,
  webThemeFrameHref,
  webThemeHref,
  webThemePages,
  webThemeWith,
  type WebThemeState,
} from '@/lib/sites/new-world-web-theme'
import { SpecimenFrame } from './specimen-frame'

export const metadata = { title: 'New World web theme · Admin' }

export const dynamic = 'force-dynamic'

// NEW WORLD WEB THEME (BLD-214E; the owner's handoff "Web Theme", acceptance screen 1 of 6). Staff only. The whole New World website a
// Space starts with, page by page, drawn by the live kits and blocks in a frame (/themes/new-world/web-theme/<state>), so it is the
// real site at a real desktop or phone width. THEME FENCE: this page is Frequency chrome throughout; only the framed site wears New
// World. The bar at the bottom is the handoff's theme bar: kit, Night or Day, and More (the Looks and every dial the manifest offers).

type Search = { s?: string; page?: string; w?: string; more?: string }

const SEG_ON = 'bg-canvas text-text'
const SEG_OFF = 'text-on-ink hover:bg-ink-elevated'
const SEG = 'inline-flex h-7 flex-none items-center rounded-pill px-3 font-mono text-3xs font-medium uppercase tracking-[0.1em] focus-visible:outline-2 focus-visible:outline-offset-2'
const CAPS = 'font-mono text-3xs font-medium uppercase tracking-[0.12em] text-on-ink-muted'

export default async function NewWorldWebThemePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin('janitor')
  const q = await searchParams
  const state: WebThemeState = readWebThemeSegment(q.s) ?? readWebThemeSegment('own')!
  const pages = webThemePages(state.kit)
  const page = pages.some((p) => p.slug === q.page) ? q.page! : 'home'
  const phone = q.w === 'phone'
  const more = q.more === '1'
  const width = phone ? 'phone' : 'desktop'
  const to = (next: WebThemeState, opts: { page?: string; width?: 'desktop' | 'phone'; more?: boolean } = {}) => {
    const href = webThemeHref(next, opts.page ?? page, opts.width ?? width)
    return (opts.more ?? more) ? `${href}${href.includes('?') ? '&' : '?'}more=1` : href
  }
  const dials = webThemeDials(state)
  const differs = webThemeDiffers(state)
  const edited = webThemeEdited(state)
  const kitLabel = WEB_THEME_KITS.find((k) => k.id === state.kit)?.label ?? ''
  const frameSrc = webThemeFrameHref(state, page)
  const register = WEB_THEME_DIALS.find((d) => d.id === 'register')!

  return (
    <AdminTemplate
      icon={Palette}
      eyebrow="Theme Studio"
      title="New World web theme"
      description="The whole website a Space starts with in New World, page by page, drawn by the live kits and blocks. Pick a kit, a page and Night or Day; More holds the Looks and every dial."
      back={{ href: '/admin/appearance', label: 'Theme Studio' }}
      actions={
        <span className="flex flex-wrap gap-2">
          <Link href="/admin/appearance/conformance" className={buttonClasses('secondary', 'md')}>
            New World checks
          </Link>
          <a href={frameSrc} target="_blank" rel="noreferrer" className={buttonClasses('secondary', 'md')}>
            <ExternalLink size={16} aria-hidden="true" />
            Open the site on its own
          </a>
        </span>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedLinks label="Page" activeHref={to(state)} links={pages.map((p) => ({ href: to(state, { page: p.slug }), label: p.label }))} />
        <SegmentedLinks label="Frame width" activeHref={to(state)} links={[{ href: to(state, { width: 'desktop' }), label: 'Desktop' }, { href: to(state, { width: 'phone' }), label: 'Phone 390' }]} />
        <p className="text-body-sm text-muted">Sample content from the {kitLabel} kit. Every list shows the rows the kit wrote.</p>
      </div>

      <div className="mt-4" data-web-theme-specimen="">
        <SpecimenFrame key={frameSrc + width} src={frameSrc} title={`New World website, ${pages.find((p) => p.slug === page)?.label ?? 'Home'}`} phone={phone} />
      </div>

      <div className="pointer-events-none sticky bottom-5 z-20 mt-6 flex justify-center">
        <div className="pointer-events-auto relative max-w-full">
          {more && (
            <div role="dialog" aria-label="Advanced theme controls" className="absolute bottom-full mb-2.5 left-1/2 max-h-[72vh] w-[calc(100vw-1.5rem)] max-w-190 -translate-x-1/2 overflow-auto rounded-[24px] border border-ink-border bg-ink/95 p-5 text-on-ink lift-3 backdrop-blur">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="flex items-baseline gap-2.5">
                  <span className={CAPS}>Looks</span>
                  {edited && <span className="font-mono text-3xs font-medium uppercase tracking-[0.12em] text-on-ink">Edited</span>}
                </div>
                <div className="flex items-center gap-3.5">
                  {differs && (
                    <Link href={to(webThemeWith(state, { reset: true }))} className="text-body-sm font-semibold text-on-ink underline underline-offset-3">
                      Reset to theme
                    </Link>
                  )}
                  <Link href={to(state, { more: false })} aria-label="Close" className="grid size-8 place-items-center rounded-pill border border-ink-border">
                    <X size={16} aria-hidden="true" />
                  </Link>
                </div>
              </div>
              <div className="mb-5 grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2.5">
                {WEB_THEME_LOOKS.map((l) => {
                  const on = state.look === l.id
                  const reg = l.id === 'own' ? dials.register : (l.dials.register ?? 'night')
                  return (
                    <Link key={l.id} href={to(webThemeWith(state, { look: l.id }))} aria-current={on ? 'true' : undefined} className={cn('flex flex-col gap-1.5 rounded-[14px] border p-2 text-on-ink', on ? 'border-on-ink' : 'border-ink-border')}>
                      <span className="text-meta font-semibold">{l.label}</span>
                      <span className={CAPS}>{reg === 'day' ? 'Day' : 'Night'}</span>
                    </Link>
                  )
                })}
              </div>
              <div className="grid grid-cols-1 gap-x-7 gap-y-2.5 md:grid-cols-2">
                {WEB_THEME_DIALS.filter((d) => d.id !== 'register').map((d) => (
                  <div key={d.id} role="radiogroup" aria-label={d.label} className="flex items-center gap-2.5">
                    <span className={cn(CAPS, 'w-22 flex-none')}>{d.label}</span>
                    <span className="inline-flex gap-0.5 rounded-pill border border-ink-border p-0.75">
                      {d.options.map((o) => {
                        const on = dials[d.id] === o.id
                        return (
                          <Link key={o.id} role="radio" aria-checked={on} href={to(webThemeWith(state, { dial: [d.id, o.id] }))} className={cn(SEG, on ? SEG_ON : SEG_OFF)}>
                            {o.label}
                          </Link>
                        )
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center justify-center whitespace-nowrap rounded-pill border border-ink-border bg-ink/95 px-1.5 py-2.5 text-on-ink lift-3 backdrop-blur">
            <details className="relative">
              <summary className="flex h-7.5 cursor-pointer list-none items-center gap-1.5 px-2.5 text-meta sm:gap-2 sm:px-3 sm:text-body-sm font-semibold text-on-ink [&::-webkit-details-marker]:hidden">
                <span className="size-2 rounded-pill bg-info" aria-hidden="true" />
                {kitLabel}
                <ChevronDown size={14} aria-hidden="true" />
                <span className="sr-only">Kit</span>
              </summary>
              <nav aria-label="Kit" className="absolute bottom-full mb-3.5 left-0 flex min-w-44 flex-col gap-0.5 rounded-[18px] border border-ink-border bg-ink p-1.5 lift-3">
                {WEB_THEME_KITS.map((k) => (
                  <Link key={k.id} href={to(webThemeWith(state, { kit: k.id }))} aria-current={k.id === state.kit ? 'true' : undefined} className={cn('rounded-[12px] px-3 py-2 text-body-sm font-semibold', k.id === state.kit ? SEG_ON : SEG_OFF)}>
                    {k.label}
                  </Link>
                ))}
              </nav>
            </details>
            <span className="h-5.5 w-px bg-ink-border" aria-hidden="true" />
            <span role="radiogroup" aria-label={register.label} className="inline-flex gap-0.5 px-2">
              {register.options.map((o) => {
                const on = dials.register === o.id
                return (
                  <Link key={o.id} role="radio" aria-checked={on} href={to(webThemeWith(state, { dial: ['register', o.id] }))} className={cn(SEG, on ? SEG_ON : SEG_OFF)}>
                    {o.label}
                  </Link>
                )
              })}
            </span>
            <span className="h-5.5 w-px bg-ink-border" aria-hidden="true" />
            <Link href={to(state, { more: !more })} aria-expanded={more} className="relative flex h-7.5 items-center gap-1.5 px-2.5 text-meta sm:px-3 sm:text-body-sm font-semibold text-on-ink">
              More
              {more ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}
              {differs && <span className="size-1.5 rounded-pill bg-info" aria-label="Changed from the theme's own" />}
            </Link>
          </div>
        </div>
      </div>
    </AdminTemplate>
  )
}
