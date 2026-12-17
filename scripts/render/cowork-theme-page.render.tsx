// FIXTURE RENDER: the four surface pictures on the Co-Work theme page (/themes/cowork, LIVE-4286), from the real theme code, for a
// fixture Space, "Paper & Pine", in the Clay accent: the Website is the `cowork-general` kit Home inside the real SiteChrome and skin,
// the Spotlight is the real Stack look (components/spotlight/cowork-kit-layouts.tsx), the Space is a Space page inside the real member
// shell (Frequency keeps its frame, ADR-1906) and the Email is the real New near you letter (lib/theme/cowork-kit-email.ts).
// Writes $RENDER_OUT/cowork-{home,home-night,spot,spacedesk,email}.html; the stylesheet is $RENDER_OUT/app.css from scripts/render/build-css.mjs.
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/cowork-theme-page.render.tsx
// then node scripts/render/cowork-theme-page-shots.mjs <dir>
import { createElement as h, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string, style: (p.fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', ...(p.style as object) } : p.style) as never }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/spaces/paper-and-pine', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))
vi.mock('@/components/sites/meld-fonts', () => ({ MELD_FONT_CLASS: '' }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))

const out = process.env.RENDER_OUT
const ORIGIN = 'https://frequencylocal.com'
const SLUG = 'paper-and-pine'
const NAME = 'Paper & Pine'
const LINE = 'Coworking, three tables in town'
const FACES = '@font-face{font-family:"Bricolage Grotesque";src:url(/fonts/bricolage-grotesque/bricolage-grotesque.woff2) format("woff2");font-weight:200 800}@font-face{font-family:"Hanken Grotesk";src:url(/fonts/hanken-grotesk/hanken-grotesk.woff2) format("woff2");font-weight:100 900}'
const doc = (body: string, bg = '#FBF5EC') => `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href="app.css"><style>${FACES}html{scrollbar-width:none}body{margin:0;background:${bg}}</style></head><body>${body}</body></html>`
const NOW = new Date('2027-01-10T12:00:00Z')
const event = (id: string, title: string, startsAt: string, location: string) => ({ id, slug: id, title, startsAt, endsAt: startsAt, timeZone: 'UTC', description: 'Bring what you are working on.', location, addressHidden: false, capacity: 12, going: 7, coverUrl: null, coverFocus: null, priceLabel: 'Free', ticketsMode: false, ticketsOnSale: false, isCancelled: false, hostingSpaceId: 'fixture' })
const EVENTS = [
  event('tue-table', 'Tuesday table', '2027-01-12T17:00:00Z', 'The library, upstairs'),
  event('thu-table', 'Thursday table', '2027-01-14T17:00:00Z', 'The studio on Elm'),
  event('coffee', 'Coffee and show and tell', '2027-01-15T16:00:00Z', 'Corner cafe'),
]

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}

it('renders the Co-Work theme page surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { SiteChrome, skinCss } = await import('@/components/sites/site-chrome')
  const { WebsiteDocument } = await import('@/components/sites/website-document')
  const { config } = await import('@/lib/page-editor/config')
  const { applyKit } = await import('@/lib/sites/kits/apply')
  const { loadKit } = await import('@/lib/sites/kits/registry')
  const { websiteThemeVars, WEBSITE_TOKEN_CSS } = await import('@/lib/sites/editor/theme')
  const { CoworkKitSpotlightLayout } = await import('@/components/spotlight/cowork-kit-layouts')
  const { coworkKitEmail } = await import('@/lib/theme/cowork-kit-email')
  const { COWORK_ACCENT_LIST } = await import('@/lib/theme/cowork')
  const { FqSpaceChrome } = await import('@/components/frequency/members/space/space-chrome')
  const { FrequencyMembersShell } = await import('@/components/frequency/members/shell/members-shell')
  const { GetStarted } = await import('@/components/frequency/members/shell/get-started')
  const { AccentScope } = await import('@/components/spaces/accent-scope')
  const { spacePageSiteFaces } = await import('@/lib/theme/site-style')
  const { frequencyAccentVars } = await import('@/lib/spaces/accent')
  const { parseSpaceTheme } = await import('@/lib/theme/space-themes')
  const clay = COWORK_ACCENT_LIST.find((a) => a.id === 'clay')!.accent

  // ---- Website: the kit Home, words published as the owner's own.
  const kit = (await loadKit('cowork-general'))!
  const r = applyKit({ theme: 'CoWork', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps as Record<string, unknown> | undefined)
  if (!r.ok) throw new Error(r.error)
  const pages = r.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, sample: false } })) } }))
  const home = pages.find((p) => p.slug === 'home')!
  const links = { origin: ORIGIN, slug: SLUG, siteBase: '', pages: pages.map((p) => p.slug), contactHref: '/contact', bookHref: `${ORIGIN}/spaces/${SLUG}/book`, email: null }
  const nav = pages.filter((p) => p.slug !== 'home').map((p) => ({ label: p.label, href: `/${p.slug}`, current: false }))
  const space = { spaceId: 'fixture', slug: SLUG, identity: { name: NAME }, events: EVENTS, team: [{ id: 'u1', name: 'June', avatarUrl: null }, { id: 'u2', name: 'Ravi', avatarUrl: null }], faqs: [{ question: 'Do I need to bring anything?', answer: 'Your laptop and whatever you are working on.' }, { question: 'Does it cost anything?', answer: 'No. Every table is free to join.' }], reviews: { count: 0, average: 0, latest: [] }, profile: { email: 'hello@paperandpine.example', phone: null, address: null } }
  const live = { events: [], circles: [], offerings: [], memberships: [], chapters: [] }
  // The Website in both registers: Day, and Dusk (the owner's Register dial on Night) for the feature page's Night switch.
  for (const register of ['day', 'night'] as const) {
  const skin = { theme: 'cowork', season: 'fall', register, family: 'clay' }
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  const site = renderToStaticMarkup(
    h('div', { 'data-website-theme': 'CoWork', style: websiteThemeVars('CoWork' as never, clay as never) },
      h('style', null, WEBSITE_TOKEN_CSS),
      h(SiteChrome as never, {
        brandName: NAME, homeHref: '/', links: nav, cta: { label: 'Find a table', href: '/find' }, themeFonts: true, skin, logoUrl: null, logoMode: null, tagline: 'Work together, on purpose', footer: null,
        skinCss: skinCss(skin as never), credit: 'badge', spaceSlug: SLUG,
      } as never,
      h(WebsiteDocument as never, { doc: home.doc, theme: 'CoWork', config, metadata: { space }, live, links, origin: ORIGIN, title: home.label } as never)),
    ),
  )
  vi.useRealTimers()
  writeFileSync(`${out}/cowork-home${register === 'night' ? '-night' : ''}.html`, doc(site))
  }

  // ---- Spotlight: the Stack look for the same Space.
  const site0 = `https://${SLUG}.frequencylocal.com`
  const content = { name: NAME, tagline: LINE, logo: null, doors: { home: site0, find: `${site0}/find`, ways: `${site0}/ways`, join: `${site0}/join`, host: `${site0}/host`, start: `${site0}/host`, ask: `${site0}/find#ask` }, events: EVENTS.map((e) => ({ title: e.title, href: `${ORIGIN}/events/${e.slug}`, startsAt: e.startsAt, town: null })) }
  writeFileSync(`${out}/cowork-spot.html`, doc(renderToStaticMarkup(h(CoworkKitSpotlightLayout as never, { layout: 'cowork-kit:stack', content, accent: clay }))))

  // ---- Email: a new table, the letter a host sends most.
  const mail = coworkKitEmail('event', { name: NAME, accent: 'clay', postalLine: '123 Main Street, Your Town', siteUrl: site0, unsubscribeUrl: `${ORIGIN}/unsubscribe/s` }, { title: 'A new table opens at the library.', date: '2027-01-12T17:00:00Z', lead: 'Upstairs by the big windows, every Tuesday. Bring what you are working on and one ask. Your host shares the time.', ctaUrl: `${site0}/find` })
  writeFileSync(`${out}/cowork-email.html`, mail.html.replace('<head>', `<head><style>${FACES}html{scrollbar-width:none}</style>`))

  // ---- Space: a Space page inside the real member shell, in the Clay accent, with the theme's faces.
  const tabs = h('nav', { className: 'tabs' }, ['Home', 'Calendar', 'Offerings', 'About', 'Library'].map((n, i) => h('a', { key: n, href: '#', className: i === 0 ? 'on' : undefined }, n)))
  const page = h(
    AccentScope,
    { vars: null, fqAccent: frequencyAccentVars(clay), siteFaces: spacePageSiteFaces({ siteStyle: { theme: 'cowork', synced: true } } as never), theme: parseSpaceTheme('frequency') } as ComponentProps<typeof AccentScope>,
    h(FqSpaceChrome, {
      back: { href: '/spaces', label: 'Spaces' },
      coverImage: '/sites/cowork/illustrations/circle-table.svg',
      name: NAME,
      tagline: h('p', { className: 'fqs-tagline' }, LINE),
      actions: [h('button', { key: 'a', className: 'btn pa' }, 'Find a table'), h('button', { key: 'b', className: 'btn' }, 'Follow')],
      nav: tabs,
      children: [
        h('section', { key: 's1', className: 'stack' }, [
          h('h2', { key: 'h', className: 'font-display' }, 'Next table'),
          h('div', { key: 'p', className: 'panel' }, [h('span', { key: 'b', className: 'ev-badge feat' }, 'Free'), h('p', { key: 't', className: 'body' }, 'Tuesday table at the library, upstairs. Tuesdays, 5 PM. 7 going.')]),
        ]),
        h('section', { key: 's2', className: 'stack' }, [h('h2', { key: 'h', className: 'font-display' }, 'About'), h('p', { key: 'p', className: 'body' }, 'Bring your work and one ask. Two hours of quiet focus, then a round where everyone asks for one thing.')]),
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
        { key: 'b', label: 'Post your first table', blurb: 'Set the day and the place and people can save a seat.', cta: 'Add a table', href: '#', done: false },
        { key: 'c', label: 'Invite five people', blurb: 'Send your Space link to the people you already work beside.', cta: 'Copy the link', href: '#', done: false },
      ] })),
      sidebarMicro: null, banner: null, unreadCount: 0, messagesUnread: 0,
      myFrequency: { profileHref: '/people/yourname', drafts: 0, spaces: [], circles: [], total: 0 },
      operatesSpaces: false, staffRole: null, webRole: 'none', caps: [], availableContexts: [], skin: 'frequency', children: page,
    } as never,
  )
  writeFileSync(
    `${out}/cowork-spacedesk.html`,
    `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css"><style>${FACES}:root{--font-lexend:Lexend,system-ui,sans-serif}html{scrollbar-width:none}</style></head><body>${await html(shell)}</body></html>`,
  )
})
