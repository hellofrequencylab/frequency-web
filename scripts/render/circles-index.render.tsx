// FIXTURE RENDER: the Circles index body (SCAN-1582) with fixture data shaped like production on
// 2026-12-09, to $RENDER_OUT/circles-index-<view>.html. Run: node scripts/render/build-css.mjs
// $RENDER_OUT/app.css, then RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts
// scripts/render/circles-index.render.tsx
import { createElement } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/circles', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))
vi.mock('@/components/compose/new-circle-compose', () => ({ NewCircleCompose: (p: { buttonLabel: string; buttonClass: string }) => createElement('button', { className: p.buttonClass, type: 'button' }, p.buttonLabel) }))
vi.mock('@/lib/circles/templates-data', () => ({ templatesEnabled: async () => true }))
vi.mock('@/components/circles/circles-map', () => ({ MapZone: (p: { children: unknown }) => p.children }))
vi.mock('@/components/frequency/members/circles/circles-map', () => ({ FqCirclesMapBanner: () => null, FqFindNearMe: () => null }))

const out = process.env.RENDER_OUT
const P = '/brand/frequency/photos/'

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}
const page = (body: string) =>
  `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><div style="max-width:1040px;margin:0 auto;padding:16px">${body}</div></body></html>`

const circle = (slug: string, name: string, o: Record<string, unknown> = {}) => ({
  id: slug, slug, name, about: null, type: 'in-person', member_count: 1, member_cap: 12, status: 'active', context: null,
  imageUrl: `${P}gathering-0${(slug.length % 7) + 2}.jpg`, kind: 'frequency', hostName: 'Daniel', ...o,
})
const real = [
  circle('mindless-carlsbad', 'Mindless Carlsbad', { context: 'Carlsbad', nextMeetup: 'Thu 6:15am' }),
  circle('moflow-encinitas', 'MoFlow Encinitas', { member_count: 3, context: 'Movement / Fitness' }),
  circle('meld-royal-temple', 'Meld Coworking - Royal Temple', { member_count: 2 }),
  circle('heart-on-fire', 'Hearts on Fire Primary Circle'),
  circle('wildheart-primary-circle', 'Wildheart', { context: 'Central' }),
  circle('temple-craft-night', 'Craft Night', { kind: 'business', spaceName: 'Royal Temple', hostName: 'Sachi' }),
  circle('temple-moon', 'Temple Moon', { kind: 'business', spaceName: 'Royal Temple', hostName: null }),
]
const starters = ([['the-reading-room', 'Book Club', 'Read one book a month and talk about it over coffee.'], ['compound', 'Money Club', 'Honest talk about money with people you trust.'], ['game-night', 'Game Night', 'Board games, snacks and a standing weeknight.'], ['run-club', 'Run Club', 'Same time, all paces, coffee after.'], ['the-trailhead', 'Hiking Club', 'A standing plan to get outside together.'], ['pickup', 'MoFlow', 'Mindful movement, outside, together.'], ['still', 'Mindless', 'Sit quietly together, then talk.'], ['the-table', 'Supper Club', 'Cook, eat and linger at a shared table.']] as const).map(([slug, name, about]) => ({
  id: `starter-${slug}`, slug, name, about, imageUrl: `images/starter-circles/${slug}.jpg`, type: 'in-person', member_count: 0, member_cap: 0, status: 'active', isStarter: true,
}))

const data = (cards: unknown[], mine: string[], listedCount: number) => ({
  content: { title: 'Circles', description: '', body: null, heroImage: null, ctaLabel: null, ctaHref: null },
  signedIn: true, canCreate: true, interests: [], cards, listedCount, myCircleIds: mine, locatable: [], starterSeeds: [], showMap: false,
  channelLinks: [{ href: '/circles', label: 'All', count: listedCount, active: true }, { href: '/circles?channel=mind', label: 'Mind', count: 2, active: false }],
  nearlyFullCount: 0, hitFetchCap: false, fetchLimit: 500, filtering: false, interestChips: [], nexuses: [], selectedInterest: null, selectedChannel: null,
})

it('renders the circles index', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { FqCirclesBody } = await import('@/components/frequency/members/circles/circles-body')
  const views: Record<string, ReturnType<typeof data>> = {
    // A new member: no Circles of their own, seven real ones, twelve ideas.
    new: data([...starters, ...real], [], 7),
    // The owner's own view: three of the House Circles are theirs.
    member: data([...real.slice(0, 3), ...starters, ...real.slice(3)], real.slice(0, 3).map((c) => c.id), 7),
    // Nothing listed at all.
    empty: data([...starters], [], 0),
    // Past the floor: the shelved layout with its tools.
    big: data([...starters, ...real, ...Array.from({ length: 8 }, (_, i) => circle(`neighbor-${i}`, `Neighbor Circle ${i + 1}`, { kind: 'community', hostName: 'Toni', member_count: i + 2 }))], [], 15),
  }
  for (const [view, d] of Object.entries(views)) {
    const el = createElement(FqCirclesBody, { data: d as never, params: {}, nextMeetups: new Map(view === 'member' ? [['mindless-carlsbad', 'Thu 6:15am']] : []) })
    writeFileSync(`${out}/circles-index-${view}.html`, page(await html(el)))
  }
})
