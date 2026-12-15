// FIXTURE RENDER: the rebuilt Course page (JRN-041, components/journey/v3/course-body.tsx) on the
// Business of Community 101's real copy, written to $RENDER_OUT/journey-course-v3-<state>.html.
// RENDER_DONE = steps done; RENDER_STATE: run (default: Run dates, week 3+ still to open),
// solo (no dates), caught (everything open is done), manager. RENDER_ORDER=in_order: steps in order.
import { createElement } from 'react'
import { it, vi } from 'vitest'
import { bocFixture, writePage } from './journey-fixture'

vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string, 'aria-current': p['aria-current'] as never }, p.children as never) }))
vi.mock('@/app/themes/active/kit-members', () => ({}))
vi.mock('@/app/themes/active/members-c', () => ({}))

it('renders the rebuilt Course page', async () => {
  const state = process.env.RENDER_STATE ?? 'run'
  const f = await bocFixture(Number(process.env.RENDER_DONE ?? 2))
  const { CourseBody } = await import('@/components/journey/v3/course-body')
  const { OnThisJourneyPanel, GuidePanel, MoreJourneysPanel } = await import('@/components/frequency/members/journey/journey-side')
  const day = 86_400_000
  const now = Date.now()
  const open = state === 'solo' ? f.tree.phases.length : state === 'caught' ? 1 : 2
  const locks = f.tree.phases.map((_, i) => ({ locked: i >= open, unlockAt: i >= open ? new Date(now + (i - open + 1) * 7 * day) : null }))
  const phaseEvents = state === 'solo' ? {} : Object.fromEntries(f.tree.phases.map((p, i) => [p.id, { meetup: { slug: `m${i}`, title: 'Live workshop', startsAt: new Date(now + (i - open + 1) * 7 * day + 3 * day).toISOString() }, gathering: null }]))
  const btn = (label: string) => createElement('button', { key: label, className: 'btn' }, label)
  const el = createElement(
    'div',
    { style: { width: '100%', maxWidth: Number(process.env.RENDER_MAX ?? 1200), margin: '0 auto' } },
    createElement(CourseBody, {
      slug: 'x', title: f.plan.title, summary: 'Four weeks to a community that pays its own way.', eyebrow: 'Creator Lab · Core Course',
      metaLine: state === 'solo' ? `On your own time · ${f.tree.phases.length} weeks` : 'Your Run runs Jan 7 through Jan 28.',
      stepOrder: process.env.RENDER_ORDER === 'in_order' ? 'in_order' : 'free',
      tree: f.tree, locks, unit: 'week', cycle: null, phaseFocusById: f.phaseFocusById, phaseEvents, kickoff: null,
      aboutHref: '/journeys/x?preview=1',
      manage: state === 'manager' ? [btn('Manage'), btn('$398'), btn('QR')] : null,
      side: [
        createElement(OnThisJourneyPanel, { key: 'on', friends: [], adoptCount: 14 }),
        createElement(GuidePanel, { key: 'g', guides: [{ handle: 'danieltyack', displayName: 'Daniel Tyack', avatarUrl: null }], host: { slug: 'hq', name: 'Frequency', logoUrl: null } }),
        createElement(MoreJourneysPanel, { key: 'm', more: [{ slug: 'a', title: 'Morning light', coverImage: null, adoptCount: 22 }, { slug: 'b', title: 'Cold water', coverImage: null, adoptCount: 9 }] }),
      ],
      details: null, leave: createElement('button', { className: 'btn txt' }, 'Leave this Journey'),
      coverImage: process.env.RENDER_PHOTO === '0' ? null : `file://${process.cwd()}/public/images/site/nature-viewing-sunset.jpg`,
    } as never),
  )
  await writePage(`journey-course-v3-${state}`, el)
})
