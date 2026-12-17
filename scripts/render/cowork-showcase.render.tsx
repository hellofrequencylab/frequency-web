// FIXTURE RENDER: the three pictures of Co-Work's card on the /themes showcase (LIVE-4287), from the real theme code: the
// website is the `cowork-general` kit Home inside the real SiteChrome and skin, the Spotlight is the real Stack look
// (components/spotlight/cowork-kit-layouts.tsx) and the email is the real New near you letter (lib/theme/cowork-kit-email.ts), all for a
// fixture Space, "Paper & Pine". CW_ACCENT=<clay|sea|sun> paints all three in that family. Writes $RENDER_OUT/cowork-{home,spot,email}.html;
// the stylesheet is $RENDER_OUT/app.css from scripts/render/build-css.mjs. Then node scripts/render/cowork-showcase-shots.mjs <dir> <accent>.
// Run: RENDER_OUT=<dir> CW_ACCENT=clay pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/cowork-showcase.render.tsx
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))
vi.mock('@/components/sites/meld-fonts', () => ({ MELD_FONT_CLASS: '' }))

const out = process.env.RENDER_OUT
const ACCENT = (['clay', 'sea', 'sun'] as const).find((a) => a === process.env.CW_ACCENT) ?? 'clay'
const ORIGIN = 'https://frequencylocal.com'
const SLUG = 'paper-and-pine'
const NAME = 'Paper & Pine'
const FACES = '@font-face{font-family:"Bricolage Grotesque";src:url(/fonts/bricolage-grotesque/bricolage-grotesque.woff2) format("woff2");font-weight:200 800}@font-face{font-family:"Hanken Grotesk";src:url(/fonts/hanken-grotesk/hanken-grotesk.woff2) format("woff2");font-weight:100 900}'
const doc = (body: string, bg = '#FBF5EC') => `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href="app.css"><style>${FACES}body{margin:0;background:${bg}}</style></head><body>${body}</body></html>`
const NOW = new Date('2027-01-10T12:00:00Z')
const event = (id: string, title: string, startsAt: string, location: string) => ({ id, slug: id, title, startsAt, endsAt: startsAt, timeZone: 'UTC', description: 'Bring what you are working on.', location, addressHidden: false, capacity: 12, going: 7, coverUrl: null, coverFocus: null, priceLabel: 'Free', ticketsMode: false, ticketsOnSale: false, isCancelled: false, hostingSpaceId: 'fixture' })
const EVENTS = [
  event('tue-table', 'Tuesday table', '2027-01-12T17:00:00Z', 'The library, upstairs'),
  event('coffee', 'Coffee and show and tell', '2027-01-15T16:00:00Z', 'Corner cafe'),
  event('thu-table', 'Thursday table', '2027-01-14T17:00:00Z', 'The studio on Elm'),
]

it('renders the Co-Work showcase pictures', async () => {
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
  const hex = COWORK_ACCENT_LIST.find((a) => a.id === ACCENT)!.accent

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
  const skin = { theme: 'cowork', season: 'fall', register: 'day', family: ACCENT }
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  const site = renderToStaticMarkup(
    h('div', { 'data-website-theme': 'CoWork', style: websiteThemeVars('CoWork' as never, hex as never) },
      h('style', null, WEBSITE_TOKEN_CSS),
      h(SiteChrome as never, {
        brandName: NAME, homeHref: '/', links: nav, cta: { label: 'Find a table', href: '/find' }, themeFonts: true, skin, logoUrl: null, logoMode: null, tagline: 'Work together, on purpose', footer: null,
        skinCss: skinCss(skin as never), credit: 'badge', spaceSlug: SLUG,
      } as never,
      h(WebsiteDocument as never, { doc: home.doc, theme: 'CoWork', config, metadata: { space }, live, links, origin: ORIGIN, title: home.label } as never)),
    ),
  )
  vi.useRealTimers()
  writeFileSync(`${out}/cowork-home.html`, doc(site))

  // ---- Spotlight: the Stack look for the same Space.
  const site0 = `https://${SLUG}.frequencylocal.com`
  const content = { name: NAME, tagline: 'Coworking, three tables in town', logo: null, doors: { home: site0, find: `${site0}/find`, ways: `${site0}/ways`, join: `${site0}/join`, host: `${site0}/host`, start: `${site0}/host`, ask: `${site0}/find#ask` }, events: EVENTS.map((e) => ({ title: e.title, href: `${ORIGIN}/events/${e.slug}`, startsAt: e.startsAt, town: null })) }
  const spot = renderToStaticMarkup(h(CoworkKitSpotlightLayout as never, { layout: 'cowork-kit:stack', content, accent: hex }))
  writeFileSync(`${out}/cowork-spot.html`, doc(spot))

  // ---- Email: a new gathering, in the same family.
  const mail = coworkKitEmail('event', { name: NAME, accent: ACCENT, postalLine: '123 Main Street, Your Town', siteUrl: site0, unsubscribeUrl: `${ORIGIN}/unsubscribe/s` }, { title: 'A new table opens at the library.', date: '2027-01-12T17:00:00Z', lead: 'Upstairs by the big windows, every Tuesday. Bring what you are working on and one ask. Your host shares the time.', rows: [{ label: 'When', value: 'Every Tuesday, from January 12' }, { label: 'Where', value: 'The town library, upstairs room' }, { label: 'Bring', value: 'Your laptop and one ask' }, { label: 'Seats', value: '5 of 8 still open' }], quote: 'Ten quiet minutes to start, two focus blocks, then the ask round. Come as you are.', ctaUrl: `${site0}/find` })
  writeFileSync(`${out}/cowork-email.html`, mail.html.replace('<head>', `<head><style>${FACES}</style>`))
})
