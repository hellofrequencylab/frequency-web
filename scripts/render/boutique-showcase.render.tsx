// FIXTURE RENDER: the Spotlight, Email and Space page pictures for Boutique on /themes (its showcase card and the slots of
// /themes/boutique, LIVE-4282), as bare HTML pages. The Website pictures are the kit's own pages from
// scripts/render/boutique-site.render.tsx (run once per accent family with BTQ_FAMILY into the same folder).
// Same real components a live Boutique Space draws: the Boutique Spotlight (stack look) for the sample studio "Linden House", the
// Boutique welcome mail, and the Frequency Space page in the member shell wearing the theme's sage accent (the Space page keeps the
// core Frequency look; only the accent changes, ADR-1906).
// Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then
// RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/boutique-showcase.render.tsx
// then node scripts/render/boutique-showcase-shots.mjs <dir>
import { createElement as h, type ComponentProps } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string, className: p.className as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/spaces/linden-house', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))

const out = process.env.RENDER_OUT
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair:ital,opsz,wdth,wght@0,5..1200,87.5..112.5,300..900;1,5..1200,87.5..112.5,300..900&family=Mona+Sans:wdth,wght@75..125,200..900&display=swap"><style>:root{--font-btq-display:"Playfair";--font-btq-sans:"Mona Sans"}</style>'
const bare = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FONTS}<style>html{scrollbar-width:none}body{margin:0}</style></head><body>${body}</body></html>`
const shellDoc = (body: string) =>
  `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css"><style>:root{--font-lexend:Lexend,system-ui,sans-serif}html{scrollbar-width:none}</style></head><body>${body}</body></html>`

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}

it('renders the Boutique showcase surfaces', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { BoutiqueKitSpotlightLayout } = await import('@/components/spotlight/boutique-kit-layouts')
  const { boutiqueSpacePage } = await import('@/lib/spotlight/boutique-space-page')
  const { boutiqueKitEmail } = await import('@/lib/theme/boutique-kit-email')
  const { BOUTIQUE_ACCENTS } = await import('@/lib/theme/boutique')

  // Spotlight: the stack look, nothing on the calendar (no dates in a sample), the Space's initial in the ring.
  const space = { slug: 'linden-house', name: 'Linden House', preferences: { siteStyle: { theme: 'boutique' } } } as never
  const c = boutiqueSpacePage(space, 'Salon, spa and wellness, under one roof.', 'https://frequencylocal.com', 'https://lindenhouse.example')
  if (!c) throw new Error('Boutique is not offered to the sample Space')
  writeFileSync(`${out}/boutique-spot.html`, bare(renderToStaticMarkup(h(BoutiqueKitSpotlightLayout as never, { layout: 'boutique-kit:stack', content: c }))))

  // Email: the welcome mail, its photograph served from public/ like the live CDN path.
  const mail = boutiqueKitEmail('welcome', { name: 'Linden House', postalLine: 'Linden House, your town', address: '128 Linden Lane', hours: 'Tue to Sat, 10 to 6', siteUrl: 'https://example.com', unsubscribeUrl: 'https://example.com/unsubscribe' }, {
    image: '/sites/boutique/photos/hero-knit-portrait.webp',
    rows: [{ label: 'Hours', value: 'Tue to Sat, 10 to 6' }, { label: 'Parking', value: 'Free, behind the building' }],
  })
  writeFileSync(`${out}/boutique-email.html`, mail.html.replace('</head>', `${FONTS}<style>html{scrollbar-width:none}</style></head>`))

  // The Space page: the real member shell and Space chrome, wearing the sage accent only.
  const { FqSpaceChrome } = await import('@/components/frequency/members/space/space-chrome')
  const { FrequencyMembersShell } = await import('@/components/frequency/members/shell/members-shell')
  const { GetStarted } = await import('@/components/frequency/members/shell/get-started')
  const { AccentScope } = await import('@/components/spaces/accent-scope')
  const { spacePageSiteFaces } = await import('@/lib/theme/site-style')
  const { frequencyAccentVars } = await import('@/lib/spaces/accent')
  const { parseSpaceTheme } = await import('@/lib/theme/space-themes')
  const prefs = { siteStyle: { theme: 'boutique', synced: true } }
  const nav = h('nav', { className: 'tabs' }, ['Home', 'Calendar', 'Offerings', 'About', 'Library'].map((t, i) => h('a', { key: t, href: '#', className: i === 0 ? 'on' : undefined }, t)))
  const page = h(
    AccentScope,
    { vars: null, fqAccent: frequencyAccentVars(BOUTIQUE_ACCENTS.sage.day.accent), siteFaces: spacePageSiteFaces(prefs), theme: parseSpaceTheme('frequency') } as ComponentProps<typeof AccentScope>,
    h(FqSpaceChrome, {
      back: { href: '/spaces', label: 'Spaces' },
      coverImage: '/sites/boutique/photos/leaf-blades.webp',
      name: 'Linden House',
      tagline: h('p', { className: 'fqs-tagline' }, 'Salon · Spa · Wellness'),
      actions: [h('button', { key: 'a', className: 'btn pa' }, 'Book a visit'), h('button', { key: 'b', className: 'btn' }, 'Follow')],
      nav,
      children: [
        h('section', { key: 's1', className: 'stack' }, [
          h('h2', { key: 'h', className: 'font-display' }, 'Ways to book'),
          h('div', { key: 'p', className: 'panel' }, [h('span', { key: 'b', className: 'ev-badge feat' }, 'Featured'), h('p', { key: 't', className: 'body' }, 'Signature facial, 60 minutes. A quiet hour that ends with a few minutes to rest.')]),
        ]),
        h('section', { key: 's2', className: 'stack' }, [h('h2', { key: 'h', className: 'font-display' }, 'About'), h('p', { key: 'p', className: 'body' }, 'A small salon, spa and wellness studio. Cuts and color, facials and massage, and quiet sessions for rest, under one roof.')]),
      ],
    } as never),
  )
  const shell = h(
    FrequencyMembersShell,
    {
      profile: { id: 'p1', display_name: 'Your name', handle: 'yourname', avatar_url: null, community_role: 'member' },
      previewVisitor: false,
      crew: true,
      stats: Promise.resolve(null),
      sidebar: h('div', { className: 'fqm-r-stack' }, h(GetStarted, { steps: [
        { key: 'a', label: 'Pick your look', blurb: 'Boutique is on.', cta: 'Done', href: '#', done: true },
        { key: 'b', label: 'Add your services', blurb: 'List what you offer so people can book it.', cta: 'Add a service', href: '#', done: false },
        { key: 'c', label: 'Invite five people', blurb: 'Send your Space link to the people you already see.', cta: 'Copy the link', href: '#', done: false },
      ] })),
      sidebarMicro: null,
      banner: null,
      unreadCount: 0,
      messagesUnread: 0,
      myFrequency: { profileHref: '/people/yourname', drafts: 0, spaces: [], circles: [], total: 0 },
      operatesSpaces: false,
      staffRole: null,
      webRole: 'none',
      caps: [],
      availableContexts: [],
      skin: 'frequency',
      children: page,
    } as never,
  )
  writeFileSync(`${out}/boutique-space.html`, shellDoc(await html(shell)))
})
