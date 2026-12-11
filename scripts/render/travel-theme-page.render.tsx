// FIXTURE RENDER: the Spotlight, Space and Email pictures for the Travel theme page (/themes/travel), as bare HTML pages (Spotlight and
// Email in Day and in Night, the Space once). The Website picture is the kit's own Home from scripts/render/travel-site.render.tsx (run it first, once
// plain and once with REGISTER=night, into the same folder). Same real components as the other theme pages
// (theme-pages-shots.render.tsx): the Spotlight is the Travel story layout with seven doors, the Space is a Space page inside
// the real member shell in the Lagoon accent (Frequency keeps its frame, ADR-1906), the Email is the Travel "new dates" mail.
// Run: RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/travel-theme-page.render.tsx
// then node scripts/render/travel-theme-page-shots.mjs <dir>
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
// TV_ACCENT (lagoon, coral, gold or a hex): the owner's accent on the Spotlight and the email (LIVE-3570).
const TV_ACCENT = process.env.TV_ACCENT || null
const NAME = 'Longtable'
const LINE = 'Small trips with good people. Come as you are.'
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@400;500;600;700&family=Funnel+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap">'
const photo = (n: string) => `/sites/travel/photos/${n}.webp`
const bare = (body: string, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FONTS}<style>html{scrollbar-width:none}body{margin:0;background:${bg}}</style></head><body>${body}</body></html>`

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}

it('renders the Travel theme page surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { TravelKitSpotlightLayout } = await import('@/components/spotlight/travel-kit-layouts')
  const { TRAVEL_SPOTLIGHT_HEADLINE, travelSpotlightDoors } = await import('@/lib/spotlight/travel-kit-content')
  const { travelKitEmail } = await import('@/lib/theme/travel-kit-email')
  const { TRAVEL_ACCENTS } = await import('@/lib/theme/travel')
  const { FqSpaceChrome } = await import('@/components/frequency/members/space/space-chrome')
  const { FrequencyMembersShell } = await import('@/components/frequency/members/shell/members-shell')
  const { GetStarted } = await import('@/components/frequency/members/shell/get-started')
  const { AccentScope } = await import('@/components/spaces/accent-scope')
  const { spacePageSiteFaces } = await import('@/lib/theme/site-style')
  const { frequencyAccentVars } = await import('@/lib/spaces/accent')
  const { parseSpaceTheme } = await import('@/lib/theme/space-themes')
  const lagoon = TRAVEL_ACCENTS[0].accent
  const at = (fn: { id: string; href: string }) => (fn.id === 'letter' ? '#letter' : `/spaces/longtable${fn.href}`)

  for (const mode of ['day', 'night'] as const) {
    const tag = mode === 'night' ? '-night' : ''
    // ---- Spotlight: the story layout (the photo first) with every door open.
    const content = {
      name: NAME, line: LINE, initial: 'L', logo: null, cover: photo('hero'), headline: TRAVEL_SPOTLIGHT_HEADLINE, mode,
      about: 'We keep it to 12 because that is how many fit at the table.',
      doors: travelSpotlightDoors(() => true, () => true, at),
      trips: [
        { id: 'coast', title: 'Seven slow days on the coast', mon: 'Apr', day: '12', status: 'open', left: 4, group: 12, href: '/events/coast' },
        { id: 'desert', title: 'Clay, fire and the long table', mon: 'Jun', day: '07', status: 'few', left: 2, group: 10, href: '/events/desert' },
      ],
      hosts: [{ name: 'Marisol', init: 'M', photo: photo('host'), guide: false }, { name: 'Dev', init: 'D', photo: null, guide: false }, { name: 'Tomas', init: 'T', photo: null, guide: true }],
      gift: { amount: '$100', href: '/spaces/longtable/shop' },
      shop: [{ id: 'guide', name: 'Coast path field guide', image: photo('cove'), href: '/spaces/longtable/shop' }, { id: 'cup', name: 'Clay cup from the pottery', image: photo('table'), href: '/spaces/longtable/shop' }],
      letterSlug: null,
    }
    writeFileSync(`${out}/travel-spot${tag}.html`, bare(renderToStaticMarkup(h(TravelKitSpotlightLayout as never, { layout: 'travel-kit:story', content, accent: TV_ACCENT }))))

    // ---- Email: the "new dates" mail, the one a trip leader sends most.
    const mail = travelKitEmail(
      'event',
      mode,
      { name: NAME, postalLine: `${NAME}, San Diego`, siteUrl: 'https://example.com', unsubscribeUrl: 'https://example.com/unsubscribe', accent: TV_ACCENT },
      {
        photo: { url: `https://frequencylocal.com${photo('cove')}`, alt: 'A small group walking down to a cove at golden hour' },
        trips: [
          { title: 'Seven slow days on the coast', dates: 'Apr 12 to 18, 2027', place: 'Pacific coast', left: 4, group: 12 },
          { title: 'Clay, fire and the long table', dates: 'Jun 7 to 12, 2027', place: 'High desert', left: 7, group: 10 },
        ],
        ctaUrl: 'https://example.com/trips',
      },
    )
    writeFileSync(`${out}/travel-email${tag}.html`, mail.html.replaceAll('https://frequencylocal.com/sites/', '/sites/').replace('</head>', `${FONTS}<style>html{scrollbar-width:none}</style></head>`))

    // ---- Space: a Space page inside the real member shell, in the Lagoon accent. One picture: Night is the kit's own
    // register, and the Space page keeps Frequency's frame.
    if (mode === 'night') continue
    const nav = h('nav', { className: 'tabs' }, ['Home', 'Calendar', 'Offerings', 'About', 'Library'].map((n, i) => h('a', { key: n, href: '#', className: i === 0 ? 'on' : undefined }, n)))
    const page = h(
      AccentScope,
      { vars: null, fqAccent: frequencyAccentVars(lagoon), siteFaces: spacePageSiteFaces({ siteStyle: { theme: 'travel', synced: true } } as never), theme: parseSpaceTheme('frequency') } as ComponentProps<typeof AccentScope>,
      h(FqSpaceChrome, {
        back: { href: '/spaces', label: 'Spaces' },
        coverImage: photo('cove'),
        name: NAME,
        tagline: h('p', { className: 'fqs-tagline' }, LINE),
        actions: [h('button', { key: 'a', className: 'btn pa' }, 'See the trips'), h('button', { key: 'b', className: 'btn' }, 'Follow')],
        nav,
        children: [
          h('section', { key: 's1', className: 'stack' }, [
            h('h2', { key: 'h', className: 'font-display' }, 'Next trip'),
            h('div', { key: 'p', className: 'panel' }, [h('span', { key: 'b', className: 'ev-badge feat' }, 'Featured'), h('p', { key: 't', className: 'body' }, 'Seven slow days on the coast. Apr 12 to 18, 4 places left.')]),
          ]),
          h('section', { key: 's2', className: 'stack' }, [h('h2', { key: 'h', className: 'font-display' }, 'About'), h('p', { key: 'p', className: 'body' }, 'We keep it to 12 because that is how many fit at the table.')]),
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
          { key: 'b', label: 'Add your first trip', blurb: 'Post the dates and people can save a place.', cta: 'Add a trip', href: '#', done: false },
          { key: 'c', label: 'Invite five people', blurb: 'Send your Space link to the people who came last time.', cta: 'Copy the link', href: '#', done: false },
        ] })),
        sidebarMicro: null, banner: null, unreadCount: 0, messagesUnread: 0,
        myFrequency: { profileHref: '/people/yourname', drafts: 0, spaces: [], circles: [], total: 0 },
        operatesSpaces: false, staffRole: null, webRole: 'none', caps: [], availableContexts: [], skin: 'frequency', children: page,
      } as never,
    )
    writeFileSync(
      `${out}/travel-spacedesk.html`,
      `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css"><style>:root{--font-lexend:Lexend,system-ui,sans-serif}html{scrollbar-width:none}</style></head><body>${await html(shell)}</body></html>`,
    )
  }
})
