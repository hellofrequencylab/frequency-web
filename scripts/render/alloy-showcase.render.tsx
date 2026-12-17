// FIXTURE RENDER: Alloy's pictures (LIVE-4293) for its theme page (public/brand/theme-pages/alloy) and its card on the /themes
// showcase (public/themes-index/s/themes/alloy/shots/<metal>-{site,spot,email}.webp), one set per metal (copper, brass, steel),
// as bare HTML pages. Same real components a live Alloy Space draws: the kit's Home (components/sites/alloy-site.tsx), the
// Spotlight Story look (components/spotlight/alloy-kit-layouts.tsx) and the booking confirmation mail (lib/theme/alloy-kit-email.ts).
// The fixture business is made up ("Anvil & Ash", a small metal shop in "your town"); its pieces wear Alloy's own sample art
// (public/sites/alloy/samples), so no real maker, product, price list or calendar date is drawn.
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/alloy-showcase.render.tsx
// then node scripts/render/alloy-showcase-shots.mjs <dir>
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/font/google', () => ({ Oswald: () => ({ variable: 'f-display' }), Roboto_Condensed: () => ({ variable: 'f-body' }) }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))

const out = process.env.RENDER_OUT
const NAME = 'Anvil & Ash'
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=Roboto+Condensed:wght@300;400;500;700&display=swap"><style>:root{--font-ca-display:"Oswald";--font-ca-body:"Roboto Condensed"}html{scrollbar-width:none}body{margin:0}</style>'
const page = (body: string, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FONTS}<style>body{background:${bg}}</style></head><body>${body}</body></html>`
const S = '/sites/alloy/samples/'

it('renders the Alloy showcase surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { AlloySite } = await import('@/components/sites/alloy-site')
  const { ALLOY_KIT_CSS } = await import('@/components/sites/alloy-css')
  const { AlloyKitSpotlightLayout } = await import('@/components/spotlight/alloy-kit-layouts')
  const { alloyKitEmail } = await import('@/lib/theme/alloy-kit-email')
  const { ALLOY_METALS } = await import('@/lib/theme/alloy')
  const product = (id: string, name: string, category: string, priceCents: number, image: string) => ({ id, name, description: 'Hand-forged and finished at the bench, one at a time.', category, priceCents, images: [S + image], stock: 3, href: '#', payable: true })
  for (const MODE of ['night', 'day'] as const) for (const m of ALLOY_METALS) {
    const tail = `${m.id}${MODE === 'day' ? '-day' : ''}`
    const site = renderToStaticMarkup(h('div', null, h('style', null, ALLOY_KIT_CSS), h(AlloySite as never, {
      page: 'home', slug: 'anvil-and-ash', siteBase: '', mode: MODE, metal: m.id, corners: 'forged', spacing: 'standard', header: 'bar', footer: 'full',
      brand: { name: NAME, logo: null, tagline: 'Small-batch metalwork, made by hand', about: 'A two-person shop working copper, brass and steel into rings, bowls and pieces that last a lifetime.' },
      products: [product('p1', 'Hammered ring', 'Rings', 4800, 'piece-ring.svg'), product('p2', 'Raised bowl', 'Homeware', 12000, 'piece-bowl.svg'), product('p3', 'Disc pendant', 'Pendants', 6500, 'piece-pendant.svg')],
      events: [], plans: [], groups: [], library: [], services: [], questions: [],
      reviews: [{ id: 'r1', quote: 'It feels like it was made for my hand. Because it was.', name: 'A customer', rating: 5 }],
      bookHref: null, cta: { label: 'Explore the Shop', href: '#shop' }, join: { label: 'Join', href: '#' },
      contact: { place: 'Your town', email: 'hello@example.com', phone: null, hours: 'Open Saturdays' },
    })))
    writeFileSync(`${out}/alloy-home-${tail}.html`, page(site))
    const spot = renderToStaticMarkup(h(AlloyKitSpotlightLayout as never, { layout: 'alloy-kit:story', content: {
      name: NAME, line: 'Small-batch metalwork, made by hand', mark: null, cover: S + 'workbench.svg', main: { label: 'Visit the shop', href: '#' },
      doors: [{ title: 'About us', meta: 'Who makes it and how', href: '#', style: 'card' }, { title: 'Ask a question', meta: 'A person answers', href: '#', style: 'card' }, { title: 'Workshop days', meta: 'Saturdays, 10 to 4', href: '#', style: 'card' }],
      mode: MODE, metal: m.id,
    } }))
    writeFileSync(`${out}/alloy-spot-${tail}.html`, page(spot))
    const mail = alloyKitEmail('booking-confirmation', MODE, m.id, { name: NAME, postalLine: 'Your town', siteUrl: 'https://example.com', unsubscribeUrl: 'https://example.com/unsubscribe' }, {
      rows: [{ label: 'Service', value: 'Ring sizing at the bench' }, { label: 'Length', value: '30 minutes' }, { label: 'When', value: 'Saturday, 10:00am' }, { label: 'Where', value: 'The workshop, your town' }],
      ctaUrl: 'https://example.com/booking',
    })
    writeFileSync(`${out}/alloy-email-${tail}.html`, mail.html.replace('</head>', `${FONTS}</head>`))
  }
})
