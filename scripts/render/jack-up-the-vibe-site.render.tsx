// FIXTURE RENDER: the Jack Up the Vibe site's pages (the designed site `jack-up-the-vibe-site`, LIVE-3164) inside the real SiteChrome, drawn the way a live page draws them
// (WebsiteDocument with a Space in the metadata, so a block holding only sample copy hides exactly as it does in production).
// Writes $RENDER_OUT/juv-<slug>.html; the stylesheet is $RENDER_OUT/app.css from scripts/render/build-css.mjs. Photos and the mark
// load from /sites/..., so serve $RENDER_OUT over http with public/sites linked in (the mark is a CSS mask, which a file:// page refuses).
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/jack-up-the-vibe-site.render.tsx
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))

const out = process.env.RENDER_OUT
/** The footer the design draws (chrome.jsx SiteFooter): the tagline and the four pages; the scope line is the skin's own note. */
const FOOTER = {
  columns: [{ title: 'Pages', links: [{ label: 'Home', href: '/' }, { label: 'About Jack', href: '/about' }, { label: 'Frozen Water', href: '/frozen-water' }, { label: 'Contact', href: '/ask' }], lines: [] }],
  blurb: 'Biofield Tuning with Energy Massage', line: null, note: null, suffix: null, copyright: null, logo: null, band: null, subscribe: null, utility: null,
}
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700&family=Young+Serif&family=Questrial&family=Source+Serif+4:ital,wght@0,400;0,600;1,400&display=swap"><style>:root{--font-juv-display:"Orbitron";--font-juv-heading:"Young Serif";--font-juv-body:"Questrial";--font-juv-serif:"Source Serif 4"}</style>'
const REGISTER = process.env.REGISTER === 'night' ? 'night' : 'day'

it('renders the Jack Up the Vibe pages', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { SiteChrome, skinCss } = await import('@/components/sites/site-chrome')
  const { WebsiteDocument } = await import('@/components/sites/website-document')
  const { config } = await import('@/lib/page-editor/config')
  const { applyKit } = await import('@/lib/sites/kits/apply')
  const { loadKit } = await import('@/lib/sites/kits/registry')
  const { websiteThemeVars, WEBSITE_TOKEN_CSS } = await import('@/lib/sites/editor/theme')
  const kit = (await loadKit(process.env.KIT ?? 'jack-up-the-vibe-site'))!
  const r = applyKit({ theme: 'JackUpTheVibe', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps)
  if (!r.ok) throw new Error(r.error)
  // The live site publishes the kit's words as the owner's own (sample cleared), so every section draws.
  const pages = r.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
  const links = { origin: 'https://frequencylocal.com', slug: 'jack-up-the-vibe', siteBase: '', pages: pages.map((p) => p.slug), contactHref: '/ask', bookHref: 'https://frequencylocal.com/spaces/jack-up-the-vibe/book', email: null }
  const nav = (current: string) => pages.map((p) => ({ label: p.label, href: p.slug === 'home' ? '/' : `/${p.slug}`, current: p.slug === current }))
  const live = { events: [], circles: [], offerings: [], memberships: [], chapters: [] }
  for (const page of pages) {
    const body = renderToStaticMarkup(
      h('div', { 'data-website-theme': 'JackUpTheVibe', style: websiteThemeVars('JackUpTheVibe' as never, '#E8D52B') },
        h('style', null, WEBSITE_TOKEN_CSS),
        h(SiteChrome as never, {
          brandName: 'Jack Up the Vibe', homeHref: '/', links: nav(page.slug), cta: { label: 'Book', href: 'https://frequencylocal.com/spaces/jack-up-the-vibe/book' }, themeFonts: true,
          skin: { theme: 'jack-up-the-vibe', season: 'fall', register: REGISTER, family: 'fork' }, logoUrl: null, logoMode: null,
          tagline: 'Biofield Tuning with Energy Massage', footer: FOOTER, skinCss: skinCss({ theme: 'jack-up-the-vibe', season: 'fall' } as never), credit: 'badge', spaceSlug: 'jack-up-the-vibe',
        } as never,
        h(WebsiteDocument as never, { doc: page.doc, theme: 'JackUpTheVibe', config, metadata: { space: { spaceId: 'fixture', slug: 'jack-up-the-vibe' } }, live, links, origin: 'https://frequencylocal.com', title: page.label } as never)),
      ),
    )
    const html = `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">${FONTS}<link rel=stylesheet href="app.css"></head><body>${body}</body></html>`
    writeFileSync(`${out}/juv-${page.slug}${REGISTER === 'night' ? '-night' : ''}.html`, html)
  }
})
