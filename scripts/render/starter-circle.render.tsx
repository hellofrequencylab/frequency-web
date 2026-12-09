// FIXTURE RENDER: the Starter Circle page (LIVE-3281) with one kit, to $RENDER_OUT/starter-circle.html.
// Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then RENDER_OUT=<dir> pnpm exec vitest run
// -c scripts/render/vitest.render.config.ts scripts/render/starter-circle.render.tsx
import { prerenderToNodeStream } from 'react-dom/static'
import { createElement } from 'react'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => createElement('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/circles/starter/the-trailhead', useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error('notFound') } }))
vi.mock('@/app/(main)/circles/remix-actions', () => ({ remixTemplateAction: async () => ({ slug: 'x' }) }))
vi.mock('@/lib/layout/detail-hero', () => ({ resolveDetailHero: async () => ({ coverImage: null, coverFocus: null, coverSize: 'short', coverOverlayStyle: undefined }) }))
vi.mock('@/lib/page-content', () => ({ pageContentMetadata: async () => ({}) }))
vi.mock('@/lib/circles/templates-data', () => ({
  templatesEnabled: async () => true,
  getTemplateBySlug: async () => ({
    id: 't', slug: 'the-trailhead', name: 'Hiking Club', primaryPillar: 'body', isActive: true, ownerSpaceId: null, imageUrl: null, about: null,
    identity: 'A hiking and walking club for people who feel better outside and want company doing it.',
    audience: 'People who keep meaning to get outdoors, anyone new to the area, anyone who goes quiet in nature.',
    card: 'A standing plan to get outside together.', oneLiner: 'Hikes and walks on a regular schedule. You move, you breathe, you make friends on the trail.',
    pillarsInside: {}, meetup: { text: 'One hike or walk together, with food or coffee after.', length: '2 to 3 hours' }, gathering: { text: '' }, thread: null, format: null,
    sizeLabel: '5 to 15', agreements: ['No one gets left behind on pace.', 'All levels welcome.', 'Leave no trace.'], recommendedJourneyPillar: 'body',
    remixOptions: ['a sunrise-walk version', 'a families-and-kids nature club', 'a tide-pools-and-beach version'], displayOrder: 5,
    callouts: [
      { anchor: 'launch', title: 'What you need', body: 'One easy trail with parking, a meeting spot at the trailhead, water, and a place to eat after.' },
      { anchor: 'launch', title: 'Your first meetup', body: 'Open (5 min): names at the trailhead, and agree on the turnaround time. Main (60 to 90 min): an easy trail at the pace of the slowest walker. Close (10 min): food or coffee, and pick the next trail.' },
      { anchor: 'launch', title: 'The invite', body: "Hey! I'm starting a small hiking club. Easy trails, all levels, food after. First hike is [day] at [time], meeting at [place]. Want in?" },
    ],
  }),
}))

const out = process.env.RENDER_OUT

it('renders the starter circle page', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { default: Page } = await import('@/app/(main)/circles/starter/[slug]/page')
  const el = await Page({ params: Promise.resolve({ slug: 'the-trailhead' }) })
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  writeFileSync(
    `${out}/starter-circle.html`,
    `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><div data-kit="members"><div style="max-width:1040px;margin:0 auto;padding:16px">${Buffer.concat(chunks).toString()}</div></div></body></html>`,
  )
})
