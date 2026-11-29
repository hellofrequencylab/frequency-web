// FIXTURE RENDER (BLD-214D): the staff New World checks page (app/(main)/admin/appearance/conformance) in the admin page frame,
// for the Night and Day registers, in Frequency's light and dark modes. Writes $RENDER_OUT/conformance-<register>-<mode>.html.
// Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then
//   RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/new-world-conformance.render.tsx
// then screenshot each html (scripts/render/shot.mjs). The page body is the shipped component; only requireAdmin is left out.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { copyFileSync, writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string, 'aria-current': p['aria-current'] as string }, p.children as never) }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))

const FONTS = [
  ['unbounded/unbounded.woff2', 'Unbounded', '200 900', 'normal'],
  ['hanken-grotesk/hanken-grotesk.woff2', 'Hanken Grotesk', '100 900', 'normal'],
  ['instrument-serif/instrument-serif.woff2', 'Instrument Serif', '400', 'normal'],
  ['instrument-serif/instrument-serif-italic.woff2', 'Instrument Serif', '400', 'italic'],
  ['geist-mono/geist-mono.woff2', 'Geist Mono', '100 900', 'normal'],
] as const

it('renders the New World checks page', async () => {
  const out = process.env.RENDER_OUT
  if (!out) throw new Error('set RENDER_OUT')
  const faces = FONTS.map(([path, family, weight, style]) => {
    const file = path.split('/').at(-1)!
    copyFileSync(`app/fonts/${path}`, `${out}/${file}`)
    return `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};src:url('./${file}') format('woff2')}`
  }).join('') + ':root{--font-geist-mono:\'Geist Mono\',ui-monospace,monospace}'
  const { AdminSection, AdminTemplate } = await import('@/components/templates')
  const { SegmentedLinks } = await import('@/components/ui/segmented-control')
  const { NewWorldConformanceReport } = await import('@/components/admin/new-world-conformance-report')
  const { newWorldConformanceReport } = await import('@/lib/theme/new-world-conformance')
  const base = '/admin/appearance/conformance'
  for (const register of ['night', 'day'] as const) {
    const page = createElement(AdminTemplate, {
      title: 'New World checks', eyebrow: 'Theme Studio',
      description: 'The ten rules every theme has to hold before an owner gets its settings, run live against New World\'s code each time this page loads.',
      actions: createElement(SegmentedLinks, { label: 'Register under test', activeHref: register === 'day' ? `${base}?register=day` : base, links: [{ href: base, label: 'Night' }, { href: `${base}?register=day`, label: 'Day' }] }),
    } as never, createElement(AdminSection, {} as never, createElement(NewWorldConformanceReport, { report: newWorldConformanceReport(register) })))
    const body = renderToStaticMarkup(page)
    for (const mode of ['light', 'dark'] as const) {
      writeFileSync(`${out}/conformance-${register}-${mode}.html`,
        `<!doctype html><html data-design="frequency" data-theme="${mode}"${mode === 'dark' ? ' class="dark"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><style>${faces}body{margin:0;background:var(--fq-bg-canvas)}</style></head><body><div data-kit="members" data-energy="still"><div data-kit="admin" style="padding:32px clamp(16px,3vw,40px) 96px">${body}</div></div></body></html>`)
    }
  }
})
