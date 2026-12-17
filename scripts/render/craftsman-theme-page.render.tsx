// FIXTURE RENDER: the four pictures for the Craftsman theme page (/themes/craftsman, LIVE-4333), as bare HTML pages drawn by the real
// theme code. The Website is the Workshop kit's Home (craftsman-general) inside the real SiteChrome, the way a live page draws it
// (WebsiteDocument with a Space in the metadata); the Spotlight is the craftsman-kit story layout; the Email is the house kit note; the
// Space is a Space page inside the real member shell in the walnut accent (Frequency keeps its frame, ADR-1906). Sample brand
// "Hollow Oak Leather" is made up; every photo is the theme's own (public/sites/craftsman).
// Run: node scripts/render/build-css.mjs <dir>/app.css
//      RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/craftsman-theme-page.render.tsx
//      node scripts/render/craftsman-theme-page-shots.mjs <dir>
// The /themes gallery card (LIVE-4334) renders the same pages once per accent: set CR_ACCENT to walnut, saddle, forest, moss or
// oxblood (default walnut), then run node scripts/render/craftsman-showcase-shots.mjs <dir> <same id>.
import { createElement as h, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string, style: (p.fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', ...(p.style as object) } : p.style) as never }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))

const out = process.env.RENDER_OUT
const NAME = 'Hollow Oak Leather'
const LINE = 'Belts, wallets and bags, cut and stitched by hand.'
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@1,400;1,500&family=Grenze+Gotisch:wght@700&display=swap"><style>:root{--font-at-display:"Grenze Gotisch";--font-at-body:"Archivo";--font-at-voice:"Cormorant Garamond";--font-at-numeral:"Anton"}</style>'
const photo = (n: string) => `/sites/craftsman/photos/${n}.webp`
const FOOTER = {
  columns: [
    { title: 'Shop', links: [{ label: 'Belts', href: '/shop' }, { label: 'Wallets', href: '/shop' }, { label: 'Custom', href: '/custom' }], lines: [] },
    { title: 'Workshop', links: [{ label: 'The Maker', href: '/about' }, { label: 'Care', href: '/care' }], lines: [] },
    { title: 'Help', links: [{ label: 'Contact', href: '/visit' }], lines: [] },
  ],
  blurb: null, line: 'Made by hand, one piece at a time', note: null, suffix: null, copyright: NAME, logo: null, band: null, subscribe: null,
  utility: { left: 'Made to order · Repairs for life', items: [] },
}

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}

it('renders the Craftsman theme page surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { SiteChrome } = await import('@/components/sites/site-chrome')
  const { WebsiteDocument } = await import('@/components/sites/website-document')
  const { config } = await import('@/lib/page-editor/config')
  const { applyKit } = await import('@/lib/sites/kits/apply')
  const { loadKit } = await import('@/lib/sites/kits/registry')
  const { websiteThemeVars, WEBSITE_TOKEN_CSS } = await import('@/lib/sites/editor/theme')
  const { HouseKitSpotlightLayout } = await import('@/components/spotlight/house-kit-layouts')
  const { houseKitSpotlightContent } = await import('@/lib/spotlight/house-kit-content')
  const { houseKitNoteEmail } = await import('@/lib/theme/house-kit-email')
  const { CRAFTSMAN_ACCENTS } = await import('@/lib/theme/craftsman')
  const { FqSpaceChrome } = await import('@/components/frequency/members/space/space-chrome')
  const { FrequencyMembersShell } = await import('@/components/frequency/members/shell/members-shell')
  const { GetStarted } = await import('@/components/frequency/members/shell/get-started')
  const { AccentScope } = await import('@/components/spaces/accent-scope')
  const { spacePageSiteFaces } = await import('@/lib/theme/site-style')
  const { frequencyAccentVars } = await import('@/lib/spaces/accent')
  const { parseSpaceTheme } = await import('@/lib/theme/space-themes')
  const family = (process.env.CR_ACCENT || 'walnut') as keyof typeof CRAFTSMAN_ACCENTS
  if (!CRAFTSMAN_ACCENTS[family]) throw new Error(`unknown CR_ACCENT ${family}`)
  const accent = CRAFTSMAN_ACCENTS[family].day.accent
  // Under Vitest the skin sheet starts empty (components/sites/site-skin-style.tsx); hand it the real one, as the server would.
  const { setServerSheetForTests } = await import('@/components/sites/site-skin-style')
  const { siteSkinCss } = await import('@/components/sites/site-skin-css')
  setServerSheetForTests(siteSkinCss)

  // ---- Website: the Workshop kit's Home, published (sample cleared) so every section draws.
  const kit = (await loadKit('craftsman-general'))!
  const r = applyKit({ theme: 'Craftsman', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps)
  if (!r.ok) throw new Error(r.error)
  const pages = r.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
  const links = { origin: 'https://example.com', slug: 'hollowoak', siteBase: '', pages: pages.map((p) => p.slug), contactHref: '/visit', bookHref: null, email: null }
  const live = { events: [], circles: [], offerings: [], memberships: [], chapters: [] }
  const home = pages.find((p) => p.slug === 'home') ?? pages[0]!
  for (const register of ['day', 'night'] as const) {
    const body = renderToStaticMarkup(
      h('div', { 'data-website-theme': 'Craftsman', style: websiteThemeVars('Craftsman' as never, accent) },
        h('style', null, WEBSITE_TOKEN_CSS),
        h(SiteChrome as never, {
          brandName: NAME, homeHref: '/', links: pages.map((p) => ({ label: p.label, href: p.slug === 'home' ? '/' : `/${p.slug}`, current: p.slug === 'home' })), cta: null, themeFonts: true,
          skin: { theme: 'craftsman', season: 'fall', register, family }, logoUrl: null, logoMode: null,
          tagline: null, footer: FOOTER, credit: 'badge', spaceSlug: 'hollowoak',
        } as never,
        h(WebsiteDocument as never, { doc: home.doc, theme: 'Craftsman', config, metadata: { space: { spaceId: 'fixture', slug: 'hollowoak' } }, live, links, origin: 'https://example.com', title: home.label } as never)),
      ),
    )
    writeFileSync(`${out}/craftsman-home${register === 'night' ? '-night' : ''}.html`, `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">${FONTS}<link rel=stylesheet href="app.css"><style>html{scrollbar-width:none}</style></head><body>${body}</body></html>`)
  }

  // ---- Spotlight: the story layout with the theme's coaching copy as a live page.
  const content = houseKitSpotlightContent('craftsman', { name: NAME, sample: true, accent })
  const spot = renderToStaticMarkup(h(HouseKitSpotlightLayout as never, { layout: 'craftsman-kit:story', content }))
  writeFileSync(`${out}/craftsman-spot.html`, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FONTS}<style>html{scrollbar-width:none}body{margin:0}</style></head><body><main style="position:relative;margin:0 auto;max-width:36rem">${spot}</main></body></html>`)

  // ---- Email: the house kit note, the one a maker sends most.
  const mail = houseKitNoteEmail(
    { theme: 'craftsman', spaceName: NAME, mastheadNote: 'The workshop · Your town', postalLine: `${NAME}, Your town`, siteUrl: 'https://example.com', siteLabel: 'example.com', unsubscribeUrl: 'https://example.com/unsubscribe', manageUrl: 'https://example.com/manage', accent } as never,
    {
      subject: 'The new belts are on the bench', title: 'New belts,', em: 'cut this week.', lead: 'A short run of belts in two leathers is on the bench now. Each one is cut, stitched and finished by hand, and numbered when it is done.',
      ctaLabel: 'See the new work', ctaUrl: 'https://example.com/shop', coverUrl: `https://frequencylocal.com${photo('hands-stitching-a-strap')}`, coverAlt: 'Hands stitching a leather strap at a bench',
      feature: { kicker: 'At the bench', title: 'Coming off the bench', rows: [{ lead: '01', title: 'Tan belt, brass buckle', sub: 'Your price · Made to your size' }, { lead: '02', title: 'Chestnut bifold wallet', sub: 'Your price · Ready to ship' }, { lead: '03', title: 'Waxed canvas tote', sub: 'Your price · Made to order' }], ctaLabel: 'See every piece', ctaUrl: 'https://example.com/shop' },
      quote: { text: 'Paste a real line from someone who bought a piece. One or two sentences in their own words.', who: 'Their first name', role: 'What they bought' },
    } as never,
  )
  writeFileSync(`${out}/craftsman-email.html`, mail.html.replaceAll('https://frequencylocal.com/sites/', '/sites/').replace('</head>', `${FONTS}<style>html{scrollbar-width:none}</style></head>`))

  // ---- Space: a Space page inside the real member shell, in the picked accent.
  const nav = h('nav', { className: 'tabs' }, ['Home', 'Calendar', 'Offerings', 'About', 'Library'].map((n, i) => h('a', { key: n, href: '#', className: i === 0 ? 'on' : undefined }, n)))
  const page = h(
    AccentScope,
    { vars: null, fqAccent: frequencyAccentVars(accent), siteFaces: spacePageSiteFaces({ siteStyle: { theme: 'craftsman', synced: true } } as never), theme: parseSpaceTheme('frequency') } as ComponentProps<typeof AccentScope>,
    h(FqSpaceChrome, {
      back: { href: '/spaces', label: 'Spaces' },
      coverImage: photo('workshop-bench'),
      name: NAME,
      tagline: h('p', { className: 'fqs-tagline' }, LINE),
      actions: [h('button', { key: 'a', className: 'btn pa' }, 'Shop the work'), h('button', { key: 'b', className: 'btn' }, 'Follow')],
      nav,
      children: [
        h('section', { key: 's1', className: 'stack' }, [
          h('h2', { key: 'h', className: 'font-display' }, 'Open workshop'),
          h('div', { key: 'p', className: 'panel' }, [h('span', { key: 'b', className: 'ev-badge feat' }, 'Featured'), h('p', { key: 't', className: 'body' }, 'Come see the bench, try on a belt and order a custom piece.')]),
        ]),
        h('section', { key: 's2', className: 'stack' }, [h('h2', { key: 'h', className: 'font-display' }, 'About'), h('p', { key: 'p', className: 'body' }, 'One maker, one bench. Every piece is cut, stitched and finished by hand.')]),
      ],
    } as never),
  )
  const shell = h(
    FrequencyMembersShell,
    {
      profile: { id: 'p1', display_name: 'Your name', handle: 'yourname', avatar_url: null, community_role: 'member' },
      previewVisitor: false, crew: true, stats: Promise.resolve(null),
      sidebar: h('div', { className: 'fqm-r-stack' }, h(GetStarted, { steps: [
        { key: 'a', label: 'Pick your look', blurb: 'Your theme is on.', cta: 'Done', href: '#', done: true },
        { key: 'b', label: 'Add your first piece', blurb: 'Put one thing you make in your shop.', cta: 'Add a piece', href: '#', done: false },
        { key: 'c', label: 'Invite five people', blurb: 'Send your Space link to the people who already buy from you.', cta: 'Copy the link', href: '#', done: false },
      ] })),
      sidebarMicro: null, banner: null, unreadCount: 0, messagesUnread: 0,
      myFrequency: { profileHref: '/people/yourname', drafts: 0, spaces: [], circles: [], total: 0 },
      operatesSpaces: false, staffRole: null, webRole: 'none', caps: [], availableContexts: [], skin: 'frequency', children: page,
    } as never,
  )
  writeFileSync(
    `${out}/craftsman-spacedesk.html`,
    `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css"><style>:root{--font-lexend:Lexend,system-ui,sans-serif}html{scrollbar-width:none}</style></head><body>${await html(shell)}</body></html>`,
  )
})
