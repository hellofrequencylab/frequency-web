// FIXTURE RENDER: the six Travel Spotlight layouts (components/spotlight/travel-kit-layouts.tsx) and the Travel Space page band,
// for a design check against the export's ui_kits/spotlight/index.html. Each layout is written with seven doors, with three and
// for an empty Space, in Day and in Night. The rows below stand in for a Space's live read; nothing here ships. Run:
// RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/travel-spotlight.render.tsx
// then open each travel__<layout>__<doors7|doors3|empty>__<day|night>.html (any Playwright pass reads the folder).
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'

const ROOT = process.cwd()
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@400;500;600;700&family=Funnel+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap">'
const page = (body: string, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FONTS}<style>body{margin:0;background:${bg}}</style></head><body>${body}</body></html>`.replaceAll('/sites/travel/', `file://${ROOT}/public/sites/travel/`)

it('renders the Travel Spotlight layouts and the Space page band', async () => {
  const out = process.env.RENDER_OUT
  if (!out) throw new Error('set RENDER_OUT')
  const { TravelKitSpotlightLayout, TravelSpaceBand } = await import('@/components/spotlight/travel-kit-layouts')
  const { TRAVEL_SPOTLIGHT_HEADLINE, travelSpotlightDoors } = await import('@/lib/spotlight/travel-kit-content')
  type Content = import('@/lib/spotlight/travel-kit-content').TravelSpotlightContent
  const at = (fn: { id: string; href: string }) => (fn.id === 'letter' ? '#letter' : `/spaces/travel${fn.href}`)
  const photo = (n: string) => `/sites/travel/photos/${n}.webp`
  const base: Content = {
    name: 'Travel', line: 'Small trips with good people. Come as you are.', initial: 'T', logo: null, cover: photo('hero'), headline: TRAVEL_SPOTLIGHT_HEADLINE, mode: 'day',
    about: 'We keep it to 12 because that is how many fit at the table.',
    doors: travelSpotlightDoors(() => true, () => true, at),
    trips: [
      { id: 'coast', title: 'Seven slow days on the coast', mon: 'Mar', day: '14', status: 'open', left: 4, group: 12, href: '/events/coast' },
      { id: 'desert', title: 'Clay, fire and the long table', mon: 'May', day: '02', status: 'few', left: 2, group: 10, href: '/events/desert' },
    ],
    hosts: [{ name: 'Marisol', init: 'M', photo: photo('host'), guide: false }, { name: 'Dev', init: 'D', photo: null, guide: false }, { name: 'Tomás', init: 'T', photo: null, guide: true }],
    gift: { amount: '$100', href: '/spaces/travel/shop' },
    shop: [{ id: 'guide', name: 'The coast field guide', image: photo('table'), href: '/spaces/travel/shop' }, { id: 'kit', name: 'Trip kit', image: photo('room'), href: '/spaces/travel/shop' }],
    letterSlug: null,
  }
  const states: Record<string, Content> = {
    doors7: base,
    doors3: { ...base, doors: travelSpotlightDoors(() => false, () => false, at), gift: null, shop: [] },
    empty: { ...base, cover: null, about: '', trips: [], hosts: [], gift: null, shop: [], doors: travelSpotlightDoors(() => false, () => false, at).filter((d) => d.id === 'letter') },
  }
  for (const [state, c] of Object.entries(states)) {
    for (const mode of ['day', 'night'] as const) {
      for (const k of ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile']) {
        const body = renderToStaticMarkup(h(TravelKitSpotlightLayout as never, { layout: `travel-kit:${k}`, content: { ...c, mode } }))
        writeFileSync(`${out}/travel__${k}__${state}__${mode}.html`, page(body))
      }
    }
  }
  for (const mode of ['day', 'night'] as const) {
    const band = renderToStaticMarkup(h(TravelSpaceBand as never, { name: 'Travel', line: base.line, cover: photo('cove'), logo: null, mode }))
    writeFileSync(`${out}/travel__space-band__${mode}.html`, page(`<div style="padding:16px 24px">${band}</div>`, mode === 'night' ? 'Canvas' : 'transparent'))
  }
})
