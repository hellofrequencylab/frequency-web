// FIXTURE RENDER: the rebuilt About page (JRN-050, components/journey/v3/about-body.tsx) on the
// Business of Community 101's real copy, written to $RENDER_OUT/journey-about-v3-<state>.html.
// RENDER_STATE: visitor (default, sold, no reviews), free, enrolled.
import { createElement } from 'react'
import { it, vi } from 'vitest'
import { bocFixture, writePage } from './journey-fixture'

vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string, 'aria-current': p['aria-current'] as never }, p.children as never) }))
vi.mock('@/app/themes/active/kit-members', () => ({}))
vi.mock('@/app/themes/active/members-c', () => ({}))

it('renders the rebuilt About page', async () => {
  const state = process.env.RENDER_STATE ?? 'visitor'
  const f = await bocFixture(0)
  const { AboutBody } = await import('@/components/journey/v3/about-body')
  const free = state === 'free'
  const stepLine = Object.fromEntries(f.tree.phases.map((p) => [p.id, `${p.modules.flatMap((m) => m.lessons).length} steps · 30 min`]))
  const el = createElement(
    'div',
    { style: { width: '100%', maxWidth: Number(process.env.RENDER_MAX ?? 1200), margin: '0 auto' } },
    createElement(AboutBody, {
      slug: 'x', title: f.plan.title, eyebrow: 'Creator Lab · Core course',
      summary: 'Four weeks on running a community that lasts, for people with good intentions and no business training.',
      coverImage: process.env.RENDER_PHOTO === '0' ? null : `file://${process.cwd()}/public/images/site/nature-viewing-sunset.jpg`,
      coverFocus: null, tree: f.tree, unit: 'week', stepLine,
      price: free ? 'Free' : '$398',
      metaLine: free ? 'On your own time · 4 weeks' : 'On your own time · 4 weeks · 9 of 12 seats left',
      action: createElement('button', { className: 'btn pa lg' }, free ? 'Start this Journey' : 'Get access · $398'),
      enrolled: state === 'enrolled',
      includes: ['12 steps, about 120 minutes in all', 'Meets live: Thursdays 6pm ET', 'A certificate when you finish'],
      refundLine: free ? '' : 'Full refund through January 14, the end of Week 2.',
      leads: [{ href: '/people/danieltyack', name: 'Daniel Tyack', sub: 'Founder of Frequency. Somatic guide and facilitator.', avatarUrl: null }],
      outcomes: ['A half hour a week that runs the whole thing', 'Agreements people actually keep', 'A price that pays for the room'],
      reviewProps: null,
      faq: [
        { q: 'Do I have to do the steps in order?', a: 'No. Do them in any order. The count on the Course page shows what is left.' },
        { q: 'Do I get a certificate?', a: 'Yes. Finish every step and you are Certified, with a page you can share.' },
        ...(free ? [] : [{ q: 'Can I get my money back?', a: 'Full refund through January 14, the end of Week 2.' }]),
      ],
      qna: null, credits: createElement('span', { className: 't2' }, 'Hosted by Frequency'), manage: null, notice: null,
      showTabs: state === 'enrolled',
    } as never),
  )
  await writePage(`journey-about-v3-${state}`, el)
})
