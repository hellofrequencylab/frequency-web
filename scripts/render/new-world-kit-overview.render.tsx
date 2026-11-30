// FIXTURE RENDER: the staff Kit Overview page (app/(main)/admin/appearance/kit-overview, BLD-214A) as bare HTML pages, one per
// kit state and register, inside the real admin shell so the columns are the widths a staff member gets.
// THE ONE STAND-IN: the page's frames are a client component (an iframe filled through a portal after load), which a
// static render leaves empty. Here each frame is written as an iframe whose document holds the same children, the app's
// compiled CSS and the website sheet the page prints inert; new-world-kit-overview-shots.mjs then sizes each frame with the
// same sums the component uses. So the pictures show the real page markup and the real sheets, not the real frame code.
// Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then
// RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/new-world-kit-overview.render.tsx
// then node scripts/render/new-world-kit-overview-shots.mjs $RENDER_OUT <shots dir>
import { createElement as h, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string, 'aria-current': p['aria-current'] as never }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/admin/appearance/kit-overview', useSearchParams: () => new URLSearchParams() }))
vi.mock('next/font/local', () => ({ default: (o: { variable?: string }) => ({ variable: (o.variable ?? '').replace(/^--/, 'v-'), className: '' }) }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: async () => ({}) }))

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
const FRAME_HEAD = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css">'
let siteSheet = ''
vi.mock('@/components/admin/theme-studio/kit-overview-frame', () => ({
  KitOverviewFrame: (p: { width: number; phoneWidth?: number; title: string; children?: ReactNode; srcDoc?: string; crop?: number }) => {
    const doc = p.srcDoc ?? `<!doctype html><html lang="en" data-design="frequency" data-theme="light"><head>${FRAME_HEAD}<style>${siteSheet}</style></head><body style="margin:0">${renderToStaticMarkup(p.children as never)}</body></html>`
    return h('div', { 'data-kit-overview-frame': p.width, 'data-crop': p.crop, 'data-phone': p.phoneWidth, className: 'w-full overflow-hidden', dangerouslySetInnerHTML: { __html: `<iframe title="${esc(p.title)}" width="${p.width}" height="120" style="display:block;border:0;transform-origin:0 0" srcdoc="${esc(doc)}"></iframe>` } })
  },
}))

const out = process.env.RENDER_OUT

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}

it('renders the Kit Overview page for both kit states and both registers', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { siteSkinCss } = await import('@/components/sites/site-skin-css')
  siteSheet = siteSkinCss('new-world')
  const { default: Page } = await import('@/app/(main)/admin/appearance/kit-overview/page')
  const { AdminShell } = await import('@/components/frequency/admin/admin-shell')
  const { kitOverviewPresets } = await import('@/lib/theme/new-world-kit-overview')
  const presets = kitOverviewPresets()
  for (const [state, kit] of [['all-on', presets.allOn], ['some-off', presets.someOff]] as const) {
    if (!kit) throw new Error(`no kit for the ${state} state`)
    for (const register of ['night', 'day'] as const) {
      const page = await Page({ searchParams: Promise.resolve({ kit, register }) })
      const shell = h(AdminShell, {
        homeHref: '/admin', crumbRoot: 'Frequency', navLabel: 'Admin', space: { name: 'Frequency', role: 'Frequency · Staff', avatarUrl: null, switchTo: [] },
        items: [], search: { href: '/admin/search', label: 'Search' }, alerts: { href: '/admin/notifications', unread: 0 }, me: { name: 'Staff', avatarUrl: null, href: '/me' }, children: page,
      } as never)
      writeFileSync(`${out}/kit-overview-${state}-${register}.html`, `<!doctype html><html lang="en" data-design="frequency" data-theme="light"><head>${FRAME_HEAD}<style>:root{--font-lexend:Lexend,system-ui,sans-serif}html{scrollbar-width:none}</style></head><body>${await html(shell)}</body></html>`)
    }
  }
})
