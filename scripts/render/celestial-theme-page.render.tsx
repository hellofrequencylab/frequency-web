// FIXTURE RENDER: the Spotlight, Space and Email pictures for the Celestial theme page (/themes/celestial, LIVE-4345), as bare HTML pages
// (Email in Day and in Night, the Spotlight and the Space once). The Website picture is the kit's own Home from
// scripts/render/celestial-site.render.tsx (run it first, once plain and once with REGISTER=night, into the same folder). Same real
// components as the other theme pages: the Spotlight is the Celestial house kit Story layout, the Space is a Space page inside the real
// member shell in the gilt accent (Frequency keeps its frame, ADR-1906), the Email is the Celestial "next gathering" mail by day and its
// seasonal letter (the night panel) by night.
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/celestial-theme-page.render.tsx
// then node scripts/render/celestial-theme-page-shots.mjs <dir>
import { createElement as h, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string, style: (p.fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', ...(p.style as object) } : p.style) as never }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/spaces/longtable', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))

const out = process.env.RENDER_OUT
const NAME = 'The Long Table'
const LINE = 'A small table that gathers as the seasons turn.'
const photo = (n: string) => `/sites/celestial-table/photos/${n}.jpg`
const bare = (body: string, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{scrollbar-width:none}body{margin:0;background:${bg}}</style></head><body>${body}</body></html>`

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}

it('renders the Celestial theme page surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { HouseKitSpotlightLayout } = await import('@/components/spotlight/house-kit-layouts')
  const { houseKitSpotlightContent } = await import('@/lib/spotlight/house-kit-content')
  const { celestialKitEmail } = await import('@/lib/theme/celestial-kit-email')
  const { CELESTIAL_ACCENTS } = await import('@/lib/theme/celestial')
  const { CT_FACES } = await import('@/components/sites/celestial-table-faces')
  const { FqSpaceChrome } = await import('@/components/frequency/members/space/space-chrome')
  const { FrequencyMembersShell } = await import('@/components/frequency/members/shell/members-shell')
  const { GetStarted } = await import('@/components/frequency/members/shell/get-started')
  const { AccentScope } = await import('@/components/spaces/accent-scope')
  const { spacePageSiteFaces } = await import('@/lib/theme/site-style')
  const { frequencyAccentVars } = await import('@/lib/spaces/accent')
  const { parseSpaceTheme } = await import('@/lib/theme/space-themes')
  const gilt = CELESTIAL_ACCENTS[0].accent

  // ---- Spotlight: the Story layout (the photo first) in the theme's own sample words. One register: the Spotlight is parchment.
  writeFileSync(`${out}/celestial-spot.html`, bare(renderToStaticMarkup(h(HouseKitSpotlightLayout as never, { layout: 'celestial-kit:story', content: houseKitSpotlightContent('celestial', { name: NAME }) }))))

  // ---- Email: the "next gathering" mail by day, the seasonal letter (the design's night panel) by night.
  const brand = { name: NAME, postalLine: `${NAME}, your town`, siteUrl: 'https://example.com', unsubscribeUrl: 'https://example.com/unsubscribe' }
  const fix = (m: string) => m.replace('</head>', `<style>${CT_FACES}html{scrollbar-width:none}</style></head>`)
  writeFileSync(`${out}/celestial-email.html`, fix(celestialKitEmail('event', brand, { date: '2027-03-20T19:00:00Z' }).html))
  writeFileSync(`${out}/celestial-email-night.html`, fix(celestialKitEmail('newsletter', brand, { season: 'winter' }).html))

    // ---- Space: a Space page inside the real member shell, in the gilt accent. One picture: the Space page keeps Frequency's frame.
    const nav = h('nav', { className: 'tabs' }, ['Home', 'Calendar', 'Offerings', 'About', 'Library'].map((n, i) => h('a', { key: n, href: '#', className: i === 0 ? 'on' : undefined }, n)))
    const page = h(
      AccentScope,
      { vars: null, fqAccent: frequencyAccentVars(gilt), siteFaces: spacePageSiteFaces({ siteStyle: { theme: 'celestial', synced: true } } as never), theme: parseSpaceTheme('frequency') } as ComponentProps<typeof AccentScope>,
      h(FqSpaceChrome, {
        back: { href: '/spaces', label: 'Spaces' },
        coverImage: photo('solstice-table'),
        name: NAME,
        tagline: h('p', { className: 'fqs-tagline' }, LINE),
        actions: [h('button', { key: 'a', className: 'btn pa' }, 'Save a seat'), h('button', { key: 'b', className: 'btn' }, 'Follow')],
        nav,
        children: [
          h('section', { key: 's1', className: 'stack' }, [
            h('h2', { key: 'h', className: 'font-display' }, 'Next gathering'),
            h('div', { key: 'p', className: 'panel' }, [h('span', { key: 'b', className: 'ev-badge feat' }, 'Featured'), h('p', { key: 't', className: 'body' }, 'Spring garden lunch. Sat Mar 20, 5 of 12 seats left.')]),
          ]),
          h('section', { key: 's2', className: 'stack' }, [h('h2', { key: 'h', className: 'font-display' }, 'About'), h('p', { key: 'p', className: 'body' }, 'Twelve seats, one long table, four seasons a year.')]),
        ],
      } as never),
    )
    const shell = h(
      FrequencyMembersShell,
      {
        profile: { id: 'p1', display_name: 'Your name', handle: 'yourname', avatar_url: null, community_role: 'member' },
        previewVisitor: false, crew: true, stats: Promise.resolve(null),
        sidebar: h('div', { className: 'fqm-r-stack' }, h(GetStarted, { steps: [
          { key: 'a', label: 'Pick your look', blurb: 'Your theme is on.', cta: 'Done', href: '#', done: true },
          { key: 'b', label: 'Add your next gathering', blurb: 'Post the date and people can save a seat.', cta: 'Add a gathering', href: '#', done: false },
          { key: 'c', label: 'Invite five people', blurb: 'Send your Space link to the people who sat with you last time.', cta: 'Copy the link', href: '#', done: false },
        ] })),
        sidebarMicro: null, banner: null, unreadCount: 0, messagesUnread: 0,
        myFrequency: { profileHref: '/people/yourname', drafts: 0, spaces: [], circles: [], total: 0 },
        operatesSpaces: false, staffRole: null, webRole: 'none', caps: [], availableContexts: [], skin: 'frequency', children: page,
      } as never,
    )
    writeFileSync(
      `${out}/celestial-spacedesk.html`,
      `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css"><style>:root{--font-lexend:Lexend,system-ui,sans-serif}html{scrollbar-width:none}</style></head><body>${await html(shell)}</body></html>`,
    )
})
