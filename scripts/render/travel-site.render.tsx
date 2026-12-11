// FIXTURE RENDER: every page of the Travel kit (`travel-general`, LIVE-3234) inside the real SiteChrome, drawn the way a published
// Travel site draws them: WebsiteDocument with a filled fixture Space in the metadata and the travel bag built by the real mapper
// (lib/sites/travel-live-from.ts) from fixture events, ticket tiers, products, plans and posts, so every price on the page comes
// from a tier or a product row. Writes $RENDER_OUT/travel-<slug>.html (and -night with REGISTER=night); the stylesheet is
// $RENDER_OUT/app.css from scripts/render/build-css.mjs. Photos load from /sites/travel/..., so serve $RENDER_OUT over http with
// public/sites linked in (scripts/render/travel-site-shots.mjs does both and takes the screenshots).
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/travel-site.render.tsx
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
// TV_ACCENT (lagoon, coral, gold or a hex): the owner's accent, as a live site passes it to websiteThemeVars (LIVE-3570).
const TV_ACCENT = process.env.TV_ACCENT || null
const ORIGIN = 'https://frequencylocal.com'
const SLUG = 'longtable'
const NAME = 'Longtable'
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@400;500;600;700&family=Funnel+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap">'
const PHOTO = (name: string) => `/sites/travel/photos/${name}.webp`
/** The fixture clock: the trips below are ahead of it and the past trips behind it. */
const NOW = new Date('2027-01-10T12:00:00Z')

const event = (id: string, slug: string, title: string, startsAt: string, endsAt: string, location: string, description: string, cover: string, capacity: number, going: number, priceLabel: string) => ({
  id, slug, title, startsAt, endsAt, timeZone: 'UTC', description, location, addressHidden: false, capacity, going, coverUrl: PHOTO(cover), coverFocus: null, priceLabel, ticketsMode: true, ticketsOnSale: true, isCancelled: false, hostingSpaceId: 'fixture',
})
const EVENTS = [
  event('e1', 'coast-week-april', 'Coast week', '2027-04-12T15:00:00Z', '2027-04-18T14:00:00Z', 'Pacific coast', 'Seven slow days in a house above a cove.', 'cove', 12, 8, 'From $1450'),
  event('e2', 'desert-week-june', 'High desert week', '2027-06-07T15:00:00Z', '2027-06-12T14:00:00Z', 'High desert', 'Clay, big skies and long dinners in a potter\'s yard.', 'arrival', 10, 3, 'From $1290'),
  event('e3', 'island-week-september', 'Island shore week', '2027-09-13T15:00:00Z', '2027-09-19T14:00:00Z', 'Island shore', 'A quiet beach an hour by boat.', 'fire', 12, 12, 'From $1650'),
  event('e4', 'coast-week-october', 'Autumn coast week', '2027-10-11T15:00:00Z', '2027-10-17T14:00:00Z', 'Pacific coast', 'The cove again, with the light turning gold.', 'table', 12, 0, 'From $1450'),
]
const tier = (id: string, name: string, description: string, cents: number, quantity: number | null, sold: number, extra: Record<string, unknown> = {}) => ({
  id, name, description, pricing_mode: 'fixed', price_cents: cents, min_cents: null, suggested_cents: null, quantity, sold, sales_start_at: null, sales_starts_days_before: null, sales_end_at: null, active: true, ...extra,
})
const TIERS = [
  tier('t1', 'Shared room', 'Two beds, garden side', 145000, 6, 4),
  tier('t2', 'Own room', 'A double bed and a door that shuts', 189000, 4, 3),
  tier('t3', 'Sea room', 'The one with the balcony', 229000, 2, 2),
  tier('t4', 'Deposit', 'Holds your bed', 30000, null, 0),
  tier('t5', 'Balance', 'The rest', 115000, null, 0, { sales_end_at: '2027-03-29T12:00:00Z' }),
]
const past = (id: string, slug: string, title: string, startsAt: string, endsAt: string, location: string, cover: string, going: number) => ({ id, slug, title, startsAt, endsAt, location, going, coverUrl: PHOTO(cover), coverFocus: null })
const PAST = [
  past('p1', 'coast-week-2026', 'Autumn coast week', '2026-10-05T15:00:00Z', '2026-10-11T14:00:00Z', 'Pacific coast', 'table', 11),
  past('p2', 'desert-week-2026', 'High desert week', '2026-06-08T15:00:00Z', '2026-06-13T14:00:00Z', 'High desert', 'arrival', 9),
  past('p3', 'island-week-2025', 'Island shore week', '2025-09-15T15:00:00Z', '2025-09-21T14:00:00Z', 'Island shore', 'fire', 12),
]
const product = (id: string, title: string, description: string, cents: number, kind: 'physical' | 'digital', image: string | null, gift = false) => ({
  id, productKind: kind, title, description, images: image ? [image] : [], priceCents: cents, currency: 'usd', category: gift ? null : 'Keepsakes', status: 'active', metadata: gift ? { delivery: { mode: 'gift_card' } } : {},
})
const PRODUCTS = [
  product('g1', 'Gift card', 'Toward any trip', 10000, 'digital', null, true),
  product('g2', 'Gift card', 'Toward any trip', 25000, 'digital', null, true),
  product('g3', 'Gift card', 'Toward any trip', 50000, 'digital', null, true),
  product('s1', 'The packing list print', 'A3, on heavy paper', 3800, 'physical', PHOTO('room')),
  product('s2', 'Clay cup from the pottery', 'Made in the next town', 4200, 'physical', PHOTO('table')),
  product('s3', 'Coast path field guide', 'Nine easy miles, mapped', 1800, 'digital', PHOTO('cove')),
]
const PLANS = [
  { id: 'm1', name: 'Alumni', description: 'New dates a week early and the group chat that never closes.', priceCents: 900, interval: 'month', benefits: [], capacity: null, isActive: true },
  { id: 'm2', name: 'Alumni, yearly', description: 'The same, paid once a year.', priceCents: 9000, interval: 'year', benefits: [], capacity: null, isActive: true },
]
const POSTS = [
  { id: 'n1', body: 'What we learned from six coast weeks\nFewer plans, longer dinners, and why the do nothing day is staying.', created_at: '2026-11-20T10:00:00Z' },
  { id: 'n2', body: 'The packing list, honestly\nSwim things, something warm and shoes you can walk in. That is most of it.', created_at: '2026-10-28T10:00:00Z' },
  { id: 'n3', body: 'Meet Tomas, who grew up down the road\nHe meets every train and knows which cove is calm that day.', created_at: '2026-09-30T10:00:00Z' },
]
const review = (id: string, name: string, body: string, createdAt: string) => ({ id, rating: 5, body, createdAt, author: { displayName: name, avatarUrl: null } })
/** What a real owner adds in the editor: photos for the gallery, the business facts and what the trip group opens with. */
const OWNER: Record<string, Record<string, unknown>> = {
  TravelGallery: { images: ['cove', 'table', 'fire', 'arrival', 'room', 'host', 'cove', 'table'].map((n, i) => ({ image: PHOTO(n), alt: `A frame from a past trip, ${i + 1}`, crop: '' })) },
  TravelBusiness: { rows: [{ label: 'Seller of travel', value: 'CST 2150000-40' }, { label: 'Based in', value: '' }, { label: 'Running trips since', value: '2022' }, { label: 'Group size', value: '8 to 12' }] },
  TravelHosts: { hosts: [{ name: 'Marisol', role: 'Host', bio: 'Rented the first house in 2022 and has not stopped.', image: PHOTO('host'), guide: false }, { name: 'Dev', role: 'Host', bio: 'Cooks most of the dinners and all of the breakfasts.', image: '', guide: false }, { name: 'Tomas', role: 'Local guide', bio: 'Grew up down the road. Meets every train.', image: '', guide: true }] },
}

it('renders the Travel kit pages', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { SiteChrome, skinCss } = await import('@/components/sites/site-chrome')
  const { WebsiteDocument } = await import('@/components/sites/website-document')
  const { config } = await import('@/lib/page-editor/config')
  const { applyKit } = await import('@/lib/sites/kits/apply')
  const { loadKit } = await import('@/lib/sites/kits/registry')
  const { travelChromeOf } = await import('@/lib/sites/travel-chrome')
  const { travelLiveFrom } = await import('@/lib/sites/travel-live-from')
  const { websiteThemeVars, WEBSITE_TOKEN_CSS } = await import('@/lib/sites/editor/theme')
  const kit = (await loadKit('travel-general'))!
  const r = applyKit({ theme: 'Travel', pages: [] } as never, kit, 'replace', (type) => config.components[type]?.defaultProps as Record<string, unknown> | undefined)
  if (!r.ok) throw new Error(r.error)
  // The live site publishes the kit's words as the owner's own (sample cleared), with the owner's photos and facts beside them.
  const pages = r.snapshot.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.map((b) => ({ ...b, props: { ...b.props, ...OWNER[b.type], sample: false } })) } }))
  const links = { origin: ORIGIN, slug: SLUG, siteBase: '', pages: pages.map((p) => p.slug), contactHref: '/contact', bookHref: `${ORIGIN}/spaces/${SLUG}/book`, email: null }
  const nav = (current: string) => pages.map((p) => ({ label: p.label, href: p.slug === 'home' ? '/' : `/${p.slug}`, current: p.slug === current }))
  const travel = travelLiveFrom({ slug: SLUG, now: NOW, switches: { memberships: true, shop: true, qr: true }, events: EVENTS as never, past: PAST, tiers: TIERS as never, questions: 3, membershipTiers: PLANS as never, products: PRODUCTS as never, posts: POSTS })
  const space = {
    spaceId: 'fixture', slug: SLUG, identity: { name: NAME }, events: EVENTS, travel,
    team: [{ id: 'u1', name: 'Marisol', avatarUrl: PHOTO('host') }, { id: 'u2', name: 'Dev', avatarUrl: null }, { id: 'u3', name: 'Tomas', avatarUrl: null }],
    reviews: { count: 3, average: 5, latest: [
      review('r1', 'Priya', 'I came alone and left with eleven friends. I have not slept that well in years.', '2026-10-14T10:00:00Z'),
      review('r2', 'Jonah', 'Nobody rushed me once. Day four was my favorite and nothing happened in it.', '2026-06-16T10:00:00Z'),
      review('r3', 'Ana', 'The price on the page was the price. Dinner went on until the candles gave up.', '2025-09-24T10:00:00Z'),
    ] },
    faqs: [
      { question: 'Can I come alone?', answer: 'Most people do. By the second dinner nobody remembers who came with whom.' },
      { question: 'How fit do I need to be?', answer: 'If you can walk for an hour and climb stairs, you are fine. The van follows the long walk.' },
      { question: 'What if I have to cancel?', answer: 'Tell us as early as you can. Your receipt says exactly what comes back and when.' },
      { question: 'Is the food all right for me?', answer: 'Tell us on the traveler form and the kitchen has you covered.' },
    ],
    booking: { enabled: true, href: `/spaces/${SLUG}/book` },
    community: [{ id: 'c1', name: 'Coast week travelers', slug: 'coast-week-travelers', memberCount: 7 }],
    practices: { journeys: [{ id: 'j1', slug: 'ease-in', title: 'Ease in', summary: 'Five quiet minutes a day.', adoptCount: 7 }], practices: [] },
    profile: { email: 'hello@longtable.example', phone: '(555) 010-2030', address: 'Santa Cruz, California' },
  }
  const live = { events: [], circles: [], offerings: [], memberships: [], chapters: [] }
  const footer = { columns: [{ title: 'Contact', links: [{ label: 'hello@longtable.example', href: 'mailto:hello@longtable.example' }, { label: '(555) 010-2030', href: 'tel:+15550102030' }, { label: 'Instagram', href: 'https://instagram.com/' }], lines: [] }], blurb: null, line: null, note: null, suffix: null, copyright: null, logo: null, band: null, subscribe: null, utility: null }
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  for (const page of pages) {
    const skin = { theme: 'travel', season: 'fall', register: REGISTER, travel: travelChromeOf(page.doc) }
    const body = renderToStaticMarkup(
      h('div', { 'data-website-theme': 'Travel', style: websiteThemeVars('Travel' as never, TV_ACCENT as never) },
        h('style', null, WEBSITE_TOKEN_CSS),
        h(SiteChrome as never, {
          brandName: NAME, homeHref: '/', links: nav(page.slug), cta: null, themeFonts: true, skin, logoUrl: null, logoMode: null, tagline: null, footer,
          skinCss: skinCss(skin as never), credit: 'badge', spaceSlug: SLUG,
        } as never,
        h(WebsiteDocument as never, { doc: page.doc, theme: 'Travel', config, metadata: { space }, live, links, origin: ORIGIN, title: page.label } as never)),
      ),
    )
    const html = `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${page.label} · ${NAME}</title>${FONTS}<link rel=stylesheet href="app.css"></head><body>${body}</body></html>`
    writeFileSync(`${out}/travel-${page.slug}${REGISTER === 'night' ? '-night' : ''}.html`, html)
  }
  vi.useRealTimers()
})
