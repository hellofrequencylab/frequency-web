// FIXTURE RENDER: the Spotlight and Email pictures for Celestial's card on the /themes showcase (kit-showcase, LIVE-4343), one pair per
// accent (gilt and the four seasons), as bare HTML pages. The Website picture is the kit's own Home from
// scripts/render/celestial-site.render.tsx, run once per accent with CL_SEASON into the same folder and saved as celestial-home-<accent>.html.
// Same real components a live Celestial Space draws: the house kit Spotlight story layout with the theme's sample content in the
// accent, and the Celestial "next gathering" mail in the same season.
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/celestial-showcase.render.tsx
// then node scripts/render/celestial-showcase-shots.mjs <dir>
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))

const out = process.env.RENDER_OUT
const bare = (body: string, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{scrollbar-width:none}body{margin:0;background:${bg}}</style></head><body>${body}</body></html>`

it('renders the Celestial showcase surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { HouseKitSpotlightLayout } = await import('@/components/spotlight/house-kit-layouts')
  const { houseKitSpotlightContent } = await import('@/lib/spotlight/house-kit-content')
  const { celestialKitEmail } = await import('@/lib/theme/celestial-kit-email')
  const { CELESTIAL_ACCENTS } = await import('@/lib/theme/celestial')
  const { CT_FACES } = await import('@/components/sites/celestial-table-faces')
  for (const a of CELESTIAL_ACCENTS) {
    const season = a.id === 'gilt' ? undefined : (a.id as 'spring' | 'summer' | 'autumn' | 'winter')
    const content = houseKitSpotlightContent('celestial', { accent: a.id === 'gilt' ? undefined : a.accent })
    writeFileSync(`${out}/celestial-spot-${a.id}.html`, bare(renderToStaticMarkup(h(HouseKitSpotlightLayout as never, { layout: 'celestial-kit:story', content }))))
    const mail = celestialKitEmail('event', { name: 'The Long Table', postalLine: 'The Long Table, your town', siteUrl: 'https://example.com', unsubscribeUrl: 'https://example.com/unsubscribe' }, { date: '2027-03-20T19:00:00Z', season })
    writeFileSync(`${out}/celestial-email-${a.id}.html`, mail.html.replace('</head>', `<style>${CT_FACES}html{scrollbar-width:none}</style></head>`))
  }
})
