// FIXTURE RENDER: Alloy's pictures (LIVE-4293) for its theme page (public/brand/theme-pages/alloy) and its card on the /themes
// showcase (public/themes-index/s/themes/alloy/shots/<metal>-{site,spot,email}.webp), one set per metal (gold, silver, black gold, rose gold),
// as bare HTML pages. Same real components a live Alloy Space draws: the kit's Home (components/sites/alloy-site.tsx), the
// Spotlight Story look (components/spotlight/alloy-kit-layouts.tsx) and the booking confirmation mail (lib/theme/alloy-kit-email.ts).
// The fixture business is made up ("Ember and Ash", a small workshop in "your town"); its pieces wear Alloy's own sample pictures
// (public/sites/alloy/samples), so no real maker, product, price list or calendar date is drawn.
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/alloy-showcase.render.tsx
// then node scripts/render/alloy-showcase-shots.mjs <dir>
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/font/google', () => ({ Oswald: () => ({ variable: 'f-display' }), Roboto_Condensed: () => ({ variable: 'f-body' }), Cinzel: () => ({ variable: 'f-al-display' }), Cinzel_Decorative: () => ({ variable: 'f-al-title' }), Spectral: () => ({ variable: 'f-al-body' }) }))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: async () => ({ ok: true }) }))

const out = process.env.RENDER_OUT
const NAME = 'Ember and Ash'
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel+Decorative&family=Cinzel:wght@500;600&family=Spectral:ital,wght@0,300;0,400;0,500;1,300;1,400&display=swap"><style>:root{--font-al-title:"Cinzel Decorative";--font-al-display:"Cinzel";--font-al-body:"Spectral"}html{scrollbar-width:none}body{margin:0}</style>'
const page = (body: string, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FONTS}<style>body{background:${bg}}</style></head><body>${body}</body></html>`
const S = '/sites/alloy/samples/'

it('renders the Alloy showcase surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { AlloySite } = await import('@/components/sites/alloy-site')
  const { ALLOY_KIT_CSS } = await import('@/components/sites/alloy-css')
  const { AlloyKitSpotlightLayout } = await import('@/components/spotlight/alloy-kit-layouts')
  const { alloyKitEmail } = await import('@/lib/theme/alloy-kit-email')
  const { ALLOY_METALS } = await import('@/lib/theme/alloy')
  const product = (id: string, name: string, category: string, description: string, priceCents: number, image: string, stock: number | null = null) => ({ id, name, description, category, priceCents, images: [S + image], stock, href: '#', payable: true })
  for (const m of ALLOY_METALS) {
    const site = (page: string) => renderToStaticMarkup(h('div', null, h('style', null, ALLOY_KIT_CSS), h(AlloySite as never, {
      page, slug: 'ember-and-ash', siteBase: '', metal: m.id, corners: 'forged', spacing: 'standard', header: 'bar', footer: 'full',
      brand: { name: NAME, logo: null, tagline: 'Slow craft. Old magic.', about: 'Candles, blades, books and bowls, made by hand in a small workshop that smells of beeswax and smoke.\n\nEvery piece is worked start to finish by one pair of hands. Nothing is rushed, and no two come out the same.' },
      products: [product('p1', 'Midnight Candle', 'Candles', 'Black beeswax, poured on the new moon.', 3200, 'candles.webp'), product('p2', 'Thornwood Knife', 'Blades', 'A kitchen blade with a fire-darkened handle.', 18000, 'knife.webp', 2), product('p3', 'The Blank Grimoire', 'Books', 'Hand-sewn pages in tooled leather.', 9400, 'grimoire.webp'), product('p4', 'Gilded Moon Bowl', 'Vessels', 'Stoneware with a hand-laid rim.', 8800, 'gilding-ceramic.webp', 0), product('p5', 'Tincture Bottle', 'Vessels', 'Dark glass, wax sealed.', 2600, 'bottle.webp')],
      events: [{ id: 'e1', day: 'Sat', date: 'Dec 19', time: '10:00 AM', title: 'Open Workshop', place: 'Your town', href: '#' }, { id: 'e2', day: 'Thu', date: 'Jan 7', time: '6:30 PM', title: 'Candle Night', place: 'Your town', href: '#' }],
      plans: [{ id: 'a', name: 'Friend', price: '$12', per: '/ month', blurb: 'Hear first, come often.', features: ['First pick of every batch', 'Open workshop days'], href: '#' }, { id: 'b', name: 'Apprentice', price: '$48', per: '/ month', blurb: 'Learn at the bench.', features: ['Everything in Friend', 'A bench night every month'], href: '#' }],
      groups: [{ id: 'g', name: 'Bench Night', place: 'Your town', body: 'Bring what you are making.', image: S + 'bench.webp', href: '#' }], library: [{ id: 'l', title: 'How to Cut a Wick', kind: 'Journey', meta: '3 parts', image: S + 'candles.webp', href: '#' }],
      services: [{ id: 's1', name: 'A Custom Piece', line: 'We talk it through, then make it.', price: 'From $120', length: '45 min' }, { id: 's2', name: 'Candle Pouring', line: 'Pour your own, take it home.', price: '$60', length: '2 hours' }],
      questions: [{ title: 'How long does an order take?', body: 'Most pieces leave the bench within two weeks.' }, { title: 'Can I ask for something custom?', body: 'Yes. Send a message and tell us what you have in mind.' }],
      reviews: [{ id: 'r1', quote: 'The candle sits on my desk every morning. It changed how I start the day.', name: 'A customer', rating: 5 }, { id: 'r2', quote: 'You can feel the hours in it.', name: 'A customer', rating: 5 }],
      bookHref: '#', cta: { label: 'Book a visit', href: '#' }, join: { label: 'Join us on Frequency', href: '#' },
      contact: { place: 'Your town', email: 'hello@example.com', phone: null, hours: 'Thursday to Sunday' },
    })))
    writeFileSync(`${out}/alloy-home-${m.id}.html`, page(site('home')))
    // Every other address, for looking over a change; the shots script takes only Home.
    for (const p of ['about', 'product', 'checkout', 'contact', 'whats-on', 'join', 'book', 'membership', 'groups', 'library']) writeFileSync(`${out}/alloy-${p}-${m.id}.html`, page(site(p)))
    for (const look of ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile']) {
      const spot = renderToStaticMarkup(h(AlloyKitSpotlightLayout as never, { layout: `alloy-kit:${look}`, content: {
        name: NAME, line: 'Slow craft. Old magic.', mark: null, cover: S + 'candles.webp', main: { label: 'Shop the Work', href: '#' },
        doors: [{ title: 'Open Workshop', meta: 'Saturdays, from ten', href: '#', style: 'card' }, { title: 'Ask for something custom', meta: 'A person answers', href: '#', style: 'card' }, { title: 'About the work', meta: 'Who makes it and how', href: '#', style: 'card' }],
        metal: m.id,
      } }))
      writeFileSync(`${out}/alloy-spot-${look === 'story' ? '' : `${look}-`}${m.id}.html`, page(spot))
    }
    const mail = alloyKitEmail('booking-confirmation', m.id, { name: NAME, postalLine: 'Your town', siteUrl: 'https://example.com', unsubscribeUrl: 'https://example.com/unsubscribe' }, {
      rows: [{ label: 'Session', value: 'Candle pouring' }, { label: 'Length', value: 'Two hours' }, { label: 'When', value: 'Saturday, 10:00am' }, { label: 'Where', value: 'The workshop, your town' }],
      ctaUrl: 'https://example.com/booking',
    })
    writeFileSync(`${out}/alloy-email-${m.id}.html`, mail.html.replace('</head>', `${FONTS}</head>`))
  }
})
