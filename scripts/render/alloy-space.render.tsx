// FIXTURE RENDER: Alloy's Space page picture (LIVE-4293, public/brand/theme-pages/alloy/spacedesk.jpg). The Space sits inside the real member shell
// (Frequency's header and rails) and the page itself stays in the core Frequency theme: Alloy reaches it only through the Space's
// accent, the Gold plate, through the same resolvers the route calls (themes style websites only; the core theme is never changed).
// The business is the made-up fixture of scripts/render/alloy-showcase.render.tsx; no real maker, product or date is drawn.
// Run: node scripts/render/build-css.mjs $RENDER_OUT/app.css, then
// RENDER_OUT=<dir> pnpm exec vitest run -c scripts/render/vitest.render.config.ts scripts/render/alloy-space.render.tsx
// then node scripts/render/alloy-showcase-shots.mjs $RENDER_OUT (it takes alloy-spacedesk.html too)
import { createElement as h, type ComponentProps } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { writeFileSync } from 'node:fs'
import { it, vi } from 'vitest'

vi.mock('next/image', () => ({ default: (p: Record<string, unknown>) => h('img', { src: p.src as string, alt: p.alt as string }) }))
vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => h('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/spaces/the-quiet-athanor', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/theme/design', async (orig) => ({ ...(await orig<object>()), SITE_DESIGN: 'frequency' }))

const out = process.env.RENDER_OUT

async function html(el: unknown): Promise<string> {
  const { prelude } = await prerenderToNodeStream(el as never)
  const chunks: Buffer[] = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString()
}
const shellDoc = (body: string) =>
  `<!doctype html><html data-design="frequency" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="fonts.css"><style>:root{--font-lexend:Lexend,system-ui,sans-serif}html{scrollbar-width:none}</style></head><body>${body}</body></html>`


it('renders the Alloy Space page', async () => {
  if (!out) throw new Error('set RENDER_OUT')
  const { FqSpaceChrome } = await import('@/components/frequency/members/space/space-chrome')
  const { FrequencyMembersShell } = await import('@/components/frequency/members/shell/members-shell')
  const { GetStarted } = await import('@/components/frequency/members/shell/get-started')
  const { AccentScope } = await import('@/components/spaces/accent-scope')
  const { spacePageSiteFaces } = await import('@/lib/theme/site-style')
  const { frequencyAccentVars } = await import('@/lib/spaces/accent')
  const { parseSpaceTheme } = await import('@/lib/theme/space-themes')
  const { ALLOY_METALS } = await import('@/lib/theme/alloy')

  const prefs = { siteStyle: { theme: 'alloy', synced: true } }
  {
    const nav = h('nav', { className: 'tabs' }, ['Home', 'Calendar', 'Offerings', 'About', 'Library'].map((t, i) => h('a', { key: t, href: '#', className: i === 0 ? 'on' : undefined }, t)))
    const page = h(
      AccentScope,
      { vars: null, fqAccent: frequencyAccentVars(ALLOY_METALS[0].accent), siteFaces: spacePageSiteFaces(prefs), theme: parseSpaceTheme('frequency') } as ComponentProps<typeof AccentScope>,
      h(FqSpaceChrome, {
        back: { href: '/spaces', label: 'Spaces' },
        coverImage: '/sites/alloy/samples/athanor.svg',
        name: 'The Quiet Athanor',
        tagline: h('p', { className: 'fqs-tagline' }, 'Inner alchemy, made by hand'),
        actions: [h('button', { key: 'a', className: 'btn pa' }, 'Visit the study'), h('button', { key: 'b', className: 'btn' }, 'Follow')],
        nav,
        children: [
          h('section', { key: 's1', className: 'stack' }, [
            h('h2', { key: 'h', className: 'font-display' }, 'Coming up'),
            h('div', { key: 'p', className: 'panel' }, [h('span', { key: 'b', className: 'ev-badge feat' }, 'Featured'), h('p', { key: 't', className: 'body' }, 'New moon circle, in the evening.')]),
          ]),
          h('section', { key: 's2', className: 'stack' }, [h('h2', { key: 'h', className: 'font-display' }, 'About'), h('p', { key: 'p', className: 'body' }, 'A small study for the slow work: candles, vessels and seals made by hand, and quiet circles on the new moon.')]),
        ],
      } as never),
    )
    // The Space page sits in the real member shell (header, left rail, right rail, all Frequency); only the page wears the kit.
    const shell = h(
      FrequencyMembersShell,
      {
        profile: { id: 'p1', display_name: 'Your name', handle: 'yourname', avatar_url: null, community_role: 'member' },
        previewVisitor: false,
        crew: true,
        stats: Promise.resolve(null),
        sidebar: h('div', { className: 'fqm-r-stack' }, h(GetStarted, { steps: [
          { key: 'a', label: 'Pick your look', blurb: 'Alloy is on.', cta: 'Done', href: '#', done: true },
          { key: 'b', label: 'Add your first meetup', blurb: 'Post a date and your people can RSVP.', cta: 'Add a meetup', href: '#', done: false },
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
    writeFileSync(`${out}/alloy-spacedesk.html`, shellDoc(await html(shell)))
  }
})
