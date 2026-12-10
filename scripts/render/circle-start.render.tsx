// FIXTURE RENDER: the Start a Circle first screen (LIVE-3292) inside a modal-width column, to
// $RENDER_OUT/circle-start.html. Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then
// RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/circle-start.render.tsx
import { prerenderToNodeStream } from 'react-dom/static'
import { createElement } from 'react'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => createElement('img', { src: p.src as string, alt: p.alt as string, className: p.className as string, style: { position: 'absolute', inset: 0, width: '100%', height: '100%' } }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/circles/new', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/app/(main)/circles/builder-actions', () => ({ sparkPreviewAction: async () => null, createDraftFromSparkAction: async () => ({ slug: 'x' }), createBlankDraftAction: async () => ({ slug: 'x' }) }))
vi.mock('@/lib/studio/spark-actions', () => ({ extractSourceTextAction: async () => ({ text: '' }) }))
vi.mock('@/components/studio/spark/draft/use-spark-draft', () => ({ useSparkDraft: () => ({ phase: 'idle', saveState: 'idle', restored: false, discard() {}, restore() {} }) }))

const out = process.env.RENDER_OUT
const S = [
  ['the-reading-room', 'Book Club', 'mind'], ['compound', 'Money Club', 'mind'], ['game-night', 'Game Night', 'mind'],
  ['run-club', 'Run Club', 'body'], ['the-trailhead', 'Hiking Club', 'body'], ['pickup', 'MoFlow', 'body'], ['still', 'Mindless', 'spirit'],
].map(([slug, name, primaryPillar]) => ({ slug, name, card: '', imageUrl: `images/starter-circles/${slug}.jpg`, primaryPillar })) as never

it('renders the start a circle screen', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { CircleWizard } = await import('@/components/circles/builder/circle-wizard')
  const { prelude } = await prerenderToNodeStream(createElement(CircleWizard, { starters: S }))
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  writeFileSync(
    `${out}/circle-start.html`,
    `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body style="background:#8a8f96"><div data-kit="members"><div class="bg-canvas" style="max-width:768px;margin:24px auto;border-radius:16px;overflow:hidden">${Buffer.concat(chunks).toString()}</div></div></body></html>`,
  )
})
