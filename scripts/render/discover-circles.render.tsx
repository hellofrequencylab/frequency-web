// FIXTURE RENDER: the public Circles index (LIVE-3296) before any neighbor Circle exists, to
// $RENDER_OUT/discover-circles.html. Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then
// RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/discover-circles.render.tsx
import { prerenderToNodeStream } from 'react-dom/static'
import { createElement } from 'react'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => createElement('img', { src: p.src as string, alt: p.alt as string, className: p.className as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/discover/circles', useSearchParams: () => new URLSearchParams() }))

const out = process.env.RENDER_OUT
const starters = [['the-reading-room', 'Book Club', 'Read one book a month and talk about it over coffee.'], ['compound', 'Money Club', 'Honest talk about money with people you trust.'], ['game-night', 'Game Night', 'Board games, snacks and a standing weeknight.'], ['run-club', 'Run Club', 'Same time, all paces, coffee after.'], ['the-trailhead', 'Hiking Club', 'A standing plan to get outside together.'], ['pickup', 'MoFlow', 'Mindful movement, outside, together.'], ['still', 'Mindless', 'Sit quietly together, then talk.']].map(([slug, name, card]) => ({ slug, name, card, imageUrl: `images/starter-circles/${slug}.jpg` }))
const circle = (id: string, name: string, about: string, city: string | null) => ({ id, slug: id, name, about, city, type: 'in-person', member_count: 2, channel_name: null, channel_slug: null })
const circles = [circle('mindless', 'Mindless Carlsbad', 'We meet every Thursday morning in a garage. Show up at 6:15 to get settled. Bring a mat or cushion.', 'Carlsbad'), circle('moflow', 'MoFlow Encinitas', 'Move, play, feel alive.', 'Encinitas'), circle('craft', 'Craft Night', 'For makers, tinkerers, artists, and anyone who likes working with their hands.', null)]

it('renders the public circles index', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { FrequencyCircles } = await import('@/components/frequency/site/pages/discover/circles')
  const kinds = new Map([['mindless', 'frequency'], ['moflow', 'frequency'], ['craft', 'business']])
  const { prelude } = await prerenderToNodeStream(createElement(FrequencyCircles, { circles, kinds, starters, next: new Map([['mindless', 'Thu 6:15am']]) } as never))
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  writeFileSync(
    `${out}/discover-circles.html`,
    `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><div data-kit="site">${Buffer.concat(chunks).toString()}</div></body></html>`,
  )
})

it('renders one public circle page', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { FrequencyCircle } = await import('@/components/frequency/site/pages/discover/circles')
  const { prelude } = await prerenderToNodeStream(createElement(FrequencyCircle, { circle: circles[0], image: null, next: 'Thu 6:15am' } as never))
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  writeFileSync(
    `${out}/discover-circle.html`,
    `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><div data-kit="site">${Buffer.concat(chunks).toString()}</div></body></html>`,
  )
})
