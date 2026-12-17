// FIXTURE RENDER: the Boutique theme's sample site (`boutique-site`) inside the real SiteChrome, drawn the way a live page draws them
// (WebsiteDocument with a Space in the metadata, so a block holding only sample copy hides exactly as it does in production).
// Writes $RENDER_OUT/boutique-<slug>.html; the stylesheet is $RENDER_OUT/app.css from scripts/render/build-css.mjs. Photos load from
// /sites/..., so serve $RENDER_OUT over http with public/sites linked in.
// BTQ_FAMILY=clay|forest writes boutique-<slug>-<family>.html (the /themes showcase pictures, scripts/render/boutique-showcase-shots.mjs).
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/boutique-site.render.tsx
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))

const out = process.env.RENDER_OUT
/** The footer a Space writes: none, so the theme sorts the pages into its three columns; the blurb is the Space's line. */
const FOOTER = { columns: [], blurb: 'Slow beauty, done kindly.', line: null, note: null, suffix: null, copyright: null, logo: null, band: null, subscribe: null, utility: null }
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair:ital,opsz,wdth,wght@0,5..1200,87.5..112.5,300..900;1,5..1200,87.5..112.5,300..900&family=Mona+Sans:wdth,wght@75..125,200..900&display=swap"><style>:root{--font-btq-display:"Playfair";--font-btq-sans:"Mona Sans"}</style>'
const REGISTER = process.env.REGISTER === 'night' ? 'night' : 'day'
// BTQ_FAMILY (sage, clay or forest) dresses the site in that accent family, the way a live site whose owner picked it does.
const FAMILY = (process.env.BTQ_FAMILY ?? 'sage') as 'sage' | 'clay' | 'forest'

it('renders the Boutique sample pages', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { SiteChrome, skinCss } = await import('@/components/sites/site-chrome')
  const { WebsiteDocument } = await import('@/components/sites/website-document')
  const { config } = await import('@/lib/page-editor/config')
  const { applyKit } = await import('@/lib/sites/kits/apply')
  const { loadKit } = await import('@/lib/sites/kits/registry')
  const { websiteThemeVars, WEBSITE_TOKEN_CSS } = await import('@/lib/sites/editor/theme')
  const { BOUTIQUE_ACCENTS } = await import('@/lib/theme/boutique')
  const accent = BOUTIQUE_ACCENTS[FAMILY].day.accent
  const kit = (await loadKit(process.env.KIT ?? 'boutique-site'))!
  const r = applyKit({ theme: 'Boutique', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps)
  if (!r.ok) throw new Error(r.error)
  // The live site publishes the kit's words as the owner's own (sample cleared), so every section draws.
  const pages = r.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
  const links = { origin: 'https://frequencylocal.com', slug: 'linden-house', siteBase: '', pages: pages.map((p) => p.slug), contactHref: null, bookHref: '/book', email: null, formHref: '/visit' }
  const nav = (current: string) => pages.map((p) => ({ label: p.label, href: p.slug === 'home' ? '/' : `/${p.slug}`, current: p.slug === current }))
  const live = { events: [], circles: [], offerings: [], memberships: [], chapters: [] }
  for (const page of pages) {
    const body = renderToStaticMarkup(
      h('div', { 'data-website-theme': 'Boutique', style: websiteThemeVars('Boutique' as never, accent) },
        h('style', null, WEBSITE_TOKEN_CSS),
        h(SiteChrome as never, {
          brandName: 'Linden House', homeHref: '/', links: nav(page.slug), cta: { label: 'Book', href: '/book' }, themeFonts: true,
          skin: { theme: 'boutique', season: 'fall', register: REGISTER, family: FAMILY }, logoUrl: null, logoMode: null,
          tagline: 'Salon · Spa · Wellness', footer: FOOTER, skinCss: skinCss({ theme: 'boutique', season: 'fall' } as never), credit: 'badge', spaceSlug: 'linden-house',
        } as never,
        h(WebsiteDocument as never, { doc: page.doc, theme: 'Boutique', config, metadata: { space: { spaceId: 'fixture', slug: 'linden-house' } }, live, links, origin: 'https://frequencylocal.com', title: page.label } as never)),
      ),
    )
    const html = `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">${FONTS}<link rel=stylesheet href="app.css"></head><body>${body}</body></html>`
    writeFileSync(`${out}/boutique-${page.slug}${REGISTER === 'night' ? '-night' : ''}${FAMILY === 'sage' ? '' : `-${FAMILY}`}.html`, html)
  }
})
