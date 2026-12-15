// FIXTURE RENDER: the Shear Karma site's pages (the designed site `shear-site`) inside the real SiteChrome, drawn the way a live page draws them
// (WebsiteDocument with a Space in the metadata, so a block holding only sample copy hides exactly as it does in production).
// Writes $RENDER_OUT/shear-<slug>.html; the stylesheet is $RENDER_OUT/app.css from scripts/render/build-css.mjs. Photos and the mark
// load from /sites/..., so serve $RENDER_OUT over http with public/sites linked in (the mark is a CSS mask, which a file:// page refuses).
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/shear-site.render.tsx
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))

const out = process.env.RENDER_OUT
/** The footer the design draws (SiteFooter): the three columns, the tagline and the address. */
const FOOTER = {
  columns: [
    { title: 'Visit', links: [{ label: 'Salon', href: '/salon' }, { label: 'Spa and body', href: '/spa' }, { label: 'Healing', href: '/healing' }, { label: 'Gatherings', href: '/gatherings' }], lines: [] },
    { title: 'Belong', links: [{ label: 'Memberships', href: '/memberships' }, { label: 'The Collective', href: '/collective' }], lines: [] },
    { title: 'Story', links: [{ label: 'Our story', href: '/story' }, { label: 'Visit', href: '/visit' }], lines: [] },
  ],
  blurb: 'Shear Karma: changing lives one hair at a time. 2810 Pio Pico Drive, Suite B, Carlsbad.', line: null, note: null, suffix: null, copyright: null, logo: null, band: null, subscribe: null, utility: null,
}
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair:ital,opsz,wdth,wght@0,5..1200,87.5..112.5,300..900;1,5..1200,87.5..112.5,300..900&family=Mona+Sans:wdth,wght@75..125,200..900&display=swap"><style>:root{--font-shk-display:"Playfair";--font-shk-sans:"Mona Sans"}</style>'
const REGISTER = process.env.REGISTER === 'night' ? 'night' : 'day'

it('renders the Shear Karma pages', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { SiteChrome, skinCss } = await import('@/components/sites/site-chrome')
  const { WebsiteDocument } = await import('@/components/sites/website-document')
  const { config } = await import('@/lib/page-editor/config')
  const { applyKit } = await import('@/lib/sites/kits/apply')
  const { loadKit } = await import('@/lib/sites/kits/registry')
  const { websiteThemeVars, WEBSITE_TOKEN_CSS } = await import('@/lib/sites/editor/theme')
  const kit = (await loadKit(process.env.KIT ?? 'shear-site'))!
  const r = applyKit({ theme: 'Shear', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps)
  if (!r.ok) throw new Error(r.error)
  // The live site publishes the kit's words as the owner's own (sample cleared), so every section draws.
  const pages = r.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
  const links = { origin: 'https://frequencylocal.com', slug: 'shearkarma', siteBase: '', pages: pages.map((p) => p.slug), contactHref: '/visit', bookHref: 'https://frequencylocal.com/spaces/shearkarma/book', email: null }
  const nav = (current: string) => pages.map((p) => ({ label: p.label, href: p.slug === 'home' ? '/' : `/${p.slug}`, current: p.slug === current }))
  const live = { events: [], circles: [], offerings: [], memberships: [], chapters: [] }
  for (const page of pages) {
    const body = renderToStaticMarkup(
      h('div', { 'data-website-theme': 'Shear', style: websiteThemeVars('Shear' as never, '#556650') },
        h('style', null, WEBSITE_TOKEN_CSS),
        h(SiteChrome as never, {
          brandName: 'Shear Karma', homeHref: '/', links: nav(page.slug), cta: { label: 'Book', href: 'https://frequencylocal.com/spaces/shearkarma/book' }, themeFonts: true,
          skin: { theme: 'shear', season: 'fall', register: REGISTER, family: 'sage' }, logoUrl: null, logoMode: null,
          tagline: 'Salon · Spa · Healing', footer: FOOTER, skinCss: skinCss({ theme: 'shear', season: 'fall' } as never), credit: 'badge', spaceSlug: 'shearkarma',
        } as never,
        h(WebsiteDocument as never, { doc: page.doc, theme: 'Shear', config, metadata: { space: { spaceId: 'fixture', slug: 'shearkarma' } }, live, links, origin: 'https://frequencylocal.com', title: page.label } as never)),
      ),
    )
    const html = `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">${FONTS}<link rel=stylesheet href="app.css"></head><body>${body}</body></html>`
    writeFileSync(`${out}/shear-${page.slug}${REGISTER === 'night' ? '-night' : ''}.html`, html)
  }
})
