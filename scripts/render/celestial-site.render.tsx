// FIXTURE RENDER: every page of the Celestial kit (`celestial-general`, LIVE-4341) inside the real SiteChrome, drawn the way a published
// Celestial site draws them: WebsiteDocument with a fixture Space, the Celestial skin (components/sites/celestial-css.ts) with the
// season and register the live site passes (components/sites/site-page.tsx). Writes $RENDER_OUT/celestial-<slug>.html (and -night
// with REGISTER=night). CL_SEASON picks the accent (spring, summer, autumn, winter; none = gilt). The stylesheet is $RENDER_OUT/app.css
// from scripts/render/build-css.mjs; photos and fonts load from /sites/celestial-table/..., so serve $RENDER_OUT with public/ behind
// it (scripts/render/travel-site-shots.mjs <out> <shots> celestial-home.html,... does both and takes the screenshots).
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/celestial-site.render.tsx
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))

const out = process.env.RENDER_OUT
const REGISTER = process.env.REGISTER === 'night' ? 'night' : 'day'
const SEASON = (['spring', 'summer', 'autumn', 'winter'] as const).find((s) => s === process.env.CL_SEASON) ?? null
const ORIGIN = 'https://frequencylocal.com'
const SLUG = 'longtable'
const NAME = 'The Long Table'

it('renders the Celestial kit pages', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { SiteChrome, skinCss } = await import('@/components/sites/site-chrome')
  const { WebsiteDocument } = await import('@/components/sites/website-document')
  const { config } = await import('@/lib/page-editor/config')
  const { applyKit } = await import('@/lib/sites/kits/apply')
  const { loadKit } = await import('@/lib/sites/kits/registry')
  const { websiteThemeVars, WEBSITE_TOKEN_CSS } = await import('@/lib/sites/editor/theme')
  const kit = (await loadKit('celestial-general'))!
  const r = applyKit({ theme: 'Celestial', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps as Record<string, unknown> | undefined)
  if (!r.ok) throw new Error(r.error)
  const pages = r.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
  const links = { origin: ORIGIN, slug: SLUG, siteBase: '', pages: pages.map((p) => p.slug), contactHref: null, bookHref: null, email: null, formHref: '/questions' }
  const nav = (current: string) => pages.filter((p) => p.slug !== 'join').map((p) => ({ label: p.label, href: p.slug === 'home' ? '/' : `/${p.slug}`, current: p.slug === current }))
  const event = (id: string, title: string, startsAt: string, location: string) => ({ id, slug: id, title, startsAt, endsAt: null, timeZone: 'UTC', description: 'A seasonal meal at one long table.', location, addressHidden: true, capacity: 12, going: 7, coverUrl: null, coverFocus: null, priceLabel: '', ticketsMode: false, ticketsOnSale: false, isCancelled: false, hostingSpaceId: 'fixture' })
  const events = [event('e1', 'Winter table', '2027-01-16T19:00:00Z', 'Your town'), event('e2', 'First light supper', '2027-02-06T19:00:00Z', 'Your town'), event('e3', 'Spring garden lunch', '2027-03-20T19:00:00Z', 'Your town')]
  const space = { spaceId: 'fixture', slug: SLUG, identity: { name: NAME }, events, profile: { email: 'hello@longtable.example', phone: null, address: null } }
  const live = { events, circles: [], offerings: [], memberships: [], chapters: [] }
  const skin = { theme: 'celestial', season: 'winter', celestial: { season: SEASON, register: REGISTER } }
  vi.useFakeTimers({ now: new Date('2027-01-05T12:00:00Z'), toFake: ['Date'] })
  for (const page of pages) {
    const body = renderToStaticMarkup(
      h('div', { 'data-website-theme': 'Celestial', style: websiteThemeVars('Celestial' as never, null as never) },
        h('style', null, WEBSITE_TOKEN_CSS),
        h(SiteChrome as never, {
          brandName: NAME, homeHref: '/', links: nav(page.slug), cta: { label: 'Save a seat', href: '/gatherings' }, themeFonts: true, skin, logoUrl: null, logoMode: null, tagline: 'Seasonal gatherings', footer: null,
          skinCss: skinCss(skin as never), credit: 'badge', spaceSlug: SLUG,
        } as never,
        h(WebsiteDocument as never, { doc: page.doc, theme: 'Celestial', config, metadata: { space }, live, links, origin: ORIGIN, title: page.label } as never)),
      ),
    )
    const html = `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${page.label} · ${NAME}</title><link rel=stylesheet href="app.css"></head><body>${body}</body></html>`
    writeFileSync(`${out}/celestial-${page.slug}${REGISTER === 'night' ? '-night' : ''}.html`, html)
  }
  vi.useRealTimers()
})
