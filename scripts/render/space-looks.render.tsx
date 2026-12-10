// FIXTURE RENDER: the Space page in each of its four looks (ADR-2019), both trees (signed out share page and the
// member column), plus the Identity & Branding picker. Writes $RENDER_OUT/look-<look>-<tree>.html and picker.html.
// The look's attributes come from the SAME resolver the routes call (spaceLookAttrs). Copy any photo to <dir>/cover.jpg.
// Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then
// RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/space-looks.render.tsx,
// then node scripts/render/space-looks-shots.mjs <dir> <shots dir>
import { createElement as h } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/spaces/table-nine', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))
vi.mock('@/lib/spaces/profile-settings', () => ({ updateSpaceProfile: async () => ({ ok: true }) }))
vi.mock('@/app/(main)/spaces/copilot-actions', () => ({ suggestTaglineAction: async () => ({ ok: true, data: '' }) }))

const out = process.env.RENDER_OUT
const FONT_VARS =
  ':root{--font-unbounded:Unbounded;--font-hanken:"Hanken Grotesk";--font-instrument-serif:"Instrument Serif";--font-fraunces:Fraunces;--font-playfair:"Playfair Display";--font-sofia-xc:"Sofia Sans Extra Condensed";--font-nunito:Nunito;--font-pt-serif:"PT Serif";--font-barlow:Barlow;--font-lexend:system-ui}'

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}
const doc = (body: string) =>
  `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css"><style>${FONT_VARS}</style></head><body>${body}</body></html>`

it('renders the four Space page looks', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { FqSpaceChrome } = await import('@/components/frequency/members/space/space-chrome')
  const { AccentScope } = await import('@/components/spaces/accent-scope')
  const { SPACE_LOOKS, spaceLookAttrs } = await import('@/lib/theme/space-looks')
  const { SpaceBrandingForm } = await import('@/components/spaces/space-branding-form')

  const nav = h('nav', { className: 'tabs' }, ['Home', 'Calendar', 'Offerings', 'Membership', 'Library'].map((t, i) => h('a', { key: t, href: '#', className: i === 0 ? 'on' : undefined }, t)))
  const card = (k: string, t: string, p: string) =>
    h('div', { key: k, className: 'rounded-card border border-border bg-surface p-5' }, [h('h3', { key: 'h', className: 'font-section text-text' }, t), h('p', { key: 'p', className: 'mt-2 text-body-sm text-muted' }, p)])
  const offering = (k: string, t: string, price: string) =>
    h('div', { key: k, 'data-fq': 'offering', className: 'p-5' }, [h('p', { key: 't', 'data-fq': 'offering-title' }, t), h('span', { key: 'p', 'data-fq': 'offering-price' }, price), h('p', { key: 'b', 'data-fq': 'offering-blurb' }, 'Two hours at the table, a short lesson and an ask round.')])
  const body = [
    h('section', { key: 's1', className: 'flex flex-col gap-4' }, [
      h('p', { key: 'e', className: 'font-eyebrow text-primary-strong' }, 'Who this is for'),
      h('h2', { key: 'h', className: 'font-display text-text' }, 'Work on your own, not alone'),
      h('p', { key: 'p', className: 'max-w-prose text-body text-muted' }, 'For people who run their own thing: solo owners, remote workers and small teams. A table, a few neighbors and a reason to show up.'),
      h('div', { key: 'b', className: 'flex flex-wrap gap-3' }, [
        h('a', { key: 'a', href: '#', className: 'inline-flex rounded-control bg-primary px-5 py-2.5 font-semibold text-on-primary' }, 'Save a seat'),
        h('a', { key: 'b', href: '#', className: 'inline-flex rounded-control border border-border bg-surface px-5 py-2.5 font-semibold text-text' }, 'See the calendar'),
      ]),
    ]),
    h('section', { key: 's2', className: 'flex flex-col gap-4' }, [
      h('h2', { key: 'h', className: 'font-display text-text' }, 'One table, three parts'),
      h('div', { key: 'g', className: 'grid gap-4 sm:grid-cols-3' }, [card('a', 'Arrive', 'Coffee, a seat and a hello.'), card('b', 'Work', 'Heads down for ninety minutes.'), card('c', 'Ask', 'Everyone asks the table for one thing.')]),
    ]),
    h('section', { key: 's3', className: 'flex flex-col gap-4' }, [
      h('h2', { key: 'h', className: 'font-display text-text' }, 'Offerings'),
      h('div', { key: 'g', className: 'grid gap-4 sm:grid-cols-2' }, [offering('a', 'Weekly table', 'Free'), offering('b', 'Founder session', '$45')]),
    ]),
    h('section', { key: 's4', 'data-fq': 'band', className: 'flex flex-col gap-3 p-8' }, [h('h2', { key: 'h', className: 'font-display text-text' }, 'Join the table'), h('p', { key: 'p', className: 'text-body text-muted' }, 'Members get the dates first.')]),
  ]
  const chrome = (look: Record<string, string>, isPublic: boolean) =>
    h(
      FqSpaceChrome,
      {
        public: isPublic,
        look,
        back: { href: '/spaces', label: 'Spaces' },
        coverImage: '/cover.jpg',
        name: 'Table Nine',
        logo: h('span', { className: 'grid h-20 w-20 place-items-center rounded-full bg-surface font-display text-text shadow' }, 'T9'),
        tagline: h('p', { className: 'fqs-tagline' }, 'Working together on purpose. Weekly tables in North County.'),
        actions: [h('button', { key: 'a', className: 'btn pa' }, 'Join'), h('button', { key: 'b', className: 'btn' }, 'Follow')],
        nav,
        children: body,
      } as never,
    )

  for (const l of SPACE_LOOKS) {
    const look = spaceLookAttrs(l.id)
    const scope = (child: unknown) => h(AccentScope, { vars: null, theme: 'frequency' } as never, child as never)
    writeFileSync(`${out}/look-${l.id}-public.html`, doc(await html(h('div', { 'data-kit': 'site' }, scope(chrome(look, true))))))
    const member = h('div', { 'data-kit': 'members', 'data-energy': 'still' }, h('div', { className: 'fq-members', style: { maxWidth: 1040, margin: '0 auto', padding: 16 } }, scope(chrome(look, false))))
    writeFileSync(`${out}/look-${l.id}-member.html`, doc(await html(member)))
  }

  const form = h(SpaceBrandingForm, { spaceId: 'a', slug: 'table-nine', brandName: 'Table Nine', tagline: '', coverScrim: 'shade', accent: '', defaultCtaLabel: 'Join', pageTheme: 'frequency', siteStyle: { theme: 'meld', fonts: 'frequency', synced: true, spaceFonts: 'frequency', look: { corners: null, spacing: null, header: null, footer: null } }, spaceLook: null, themeLook: 'warm' } as never)
  const panel = h('div', { 'data-kit': 'members' }, h('div', { style: { maxWidth: 420, margin: '0 auto', padding: 16 } }, form))
  writeFileSync(`${out}/picker.html`, doc(await html(panel)))
})
