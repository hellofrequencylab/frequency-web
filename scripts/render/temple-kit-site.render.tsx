// FIXTURE RENDER: the Temple Theme Kit's starter Home (the real blocks, the real token block and sheets) in each of its
// thirteen profiles' accents, to $RENDER_OUT/<profile>-site.html. The pictures on /themes/temple
// (public/themes/temple-kit/shots/<profile>-site.jpg) are screenshots of these (scripts/render/temple-kit-site-shots.mjs).
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/temple-kit-site.render.tsx
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string, style: p.style as never }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))

const out = process.env.RENDER_OUT

it('renders the Temple Kit Home in every profile accent', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { BlockRender } = await import('@/lib/page-editor/block-render')
  const { config } = await import('@/lib/page-editor/config')
  const { TEMPLE_KIT_CSS } = await import('@/components/sites/temple-kit-css')
  const { TEMPLE_KIT_PROFILES, templeKitAccentVars } = await import('@/lib/theme/temple-kit')
  const { templeKitProfileKit } = await import('@/lib/sites/kits/temple-kit-profile-variants')
  for (const [id, p] of Object.entries(TEMPLE_KIT_PROFILES)) {
    // The starter Home the profile's kit publishes (the design's Home after the starter copy pass), not the design file's sample.
    const home = templeKitProfileKit(id as never).pages.find((pg) => pg.slug === 'home')
    if (!home) throw new Error(`no Home in temple-kit-${id}`)
    const doc = { root: { props: {} }, content: home.blocks.map((b, i) => ({ type: b.type, props: { id: `b${i}`, ...b.props } })) }
    const body = renderToStaticMarkup(h(BlockRender, { config, data: doc } as never))
    const vars = Object.entries(templeKitAccentVars(p.accent)).map(([k, v]) => `${k}:${v}`).join(';')
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="fonts.css"><style>${TEMPLE_KIT_CSS}*,*::before,*::after{box-sizing:border-box}body{margin:0}</style></head><body><div data-house-theme="temple-kit" style="${vars}"><main>${body}</main></div></body></html>`
    writeFileSync(`${out}/${id}-site.html`, html)
  }
})
