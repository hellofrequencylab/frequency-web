// A SUSPENDED SPACE'S MEMBERSHIP JOURNEY SAYS IT IS CLOSED, AT THE PAGE AND AT THE FORM POST.
//
// The lesson door (lib/journeys/access-boundaries.ts) refuses a membership Journey whose Space is
// not active. The enrol gate did not ask about the Space, so the Journey page offered "Start
// Journey" to a member of a suspended Space, enrolled them, and the door then turned them away.
// These pin that the two answers agree: the page shows a closed line and no Start, the form POST is
// refused, and a member the gate lets in is one the door lets in.
//
// MOCKED: the database (an in-memory table fake), the Space read and the tier list.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

type Row = Record<string, unknown>
const t = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, space: null as { id: string; slug: string; name: string; status: string } | null }))

function query(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const rows = () => (t.tables[table] ?? []).filter((r) => tests.every((f) => f(r)))
  const answer = () => ({ data: rows(), error: null, count: rows().length })
  const api = {
    select: () => api,
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
    in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), api),
    is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), api),
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (r: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => query(table) }) }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => (t.space && t.space.id === id ? t.space : null),
  loadRootSpaceId: async () => 'root-space',
}))
vi.mock('@/lib/spaces/memberships', async (original) => ({ ...(await original<typeof import('@/lib/spaces/memberships')>()), listMembershipTiers: async () => [{ id: 'tier-gold', name: 'Gold' }] }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkJourneyPeopleMeter: async () => ({ ok: true }) }))
vi.mock('./paid', () => ({ getJourneySaleState: async () => 'free' }))
vi.mock('@/lib/core/load-capabilities', () => ({ getJourneyCapabilities: async () => new Set<string>() }))

import { checkJourneyTier, JOURNEY_SPACE_CLOSED_MESSAGE } from './tier-gate'
import { checkFreeEnrol } from './free-enrol-gate'
import { closedJourneyIds } from './access-boundaries'
import { EnrollCta } from '@/components/journey/discovery-widgets'

const MEMBER = 'local-member'
const plan = { id: 'plan-1', space_id: 'space-1', space_tier_id: 'tier-gold', category: null, enroll_cap: null }

function seed(status: string | null) {
  t.space = status ? { id: 'space-1', slug: 'sample-studio', name: 'Sample Studio', status } : null
  t.tables = {
    journey_plans: [plan],
    space_memberships: [{ space_id: 'space-1', member_profile_id: MEMBER, tier_id: 'tier-gold', status: 'active' }],
    journey_plan_adoptions: [],
    journey_enrollments: [],
  }
}

beforeEach(() => seed('active'))

describe('the enrol gate asks about the Space', () => {
  it('lets a current member of an active Space in', async () => {
    expect(await checkJourneyTier('plan-1', MEMBER)).toEqual({ ok: true })
  })

  it.each([['suspended'], ['archived'], [null]])('refuses a current member when the Space is %s, with a closed line and no join link', async (status) => {
    seed(status)
    expect(await checkJourneyTier('plan-1', MEMBER)).toEqual({ ok: false, error: JOURNEY_SPACE_CLOSED_MESSAGE, href: null })
  })

  it('refuses the plain form POST for a member of a suspended Space', async () => {
    seed('suspended')
    expect(await checkFreeEnrol('plan-1', MEMBER)).toEqual({ ok: false, error: JOURNEY_SPACE_CLOSED_MESSAGE })
  })

  it('still lets the author or a manager walk their own Journey', async () => {
    seed('suspended')
    expect(await checkJourneyTier('plan-1', MEMBER, { isOwner: true })).toEqual({ ok: true })
  })

  it('leaves a Journey with no membership rule alone', async () => {
    seed('suspended')
    t.tables.journey_plans = [{ ...plan, space_tier_id: null }]
    expect(await checkJourneyTier('plan-1', MEMBER)).toEqual({ ok: true })
  })
})

describe('the gate and the door give one answer', () => {
  it.each([['active'], ['suspended'], ['archived'], [null]])('Space %s: a member the gate admits is a member the door admits', async (status) => {
    seed(status)
    const gate = await checkJourneyTier('plan-1', MEMBER)
    // What the door would say once the member is enrolled.
    t.tables.journey_plan_adoptions = [{ profile_id: MEMBER, plan_id: 'plan-1', active: true, order_id: null }]
    const doorOpen = !(await closedJourneyIds(MEMBER, ['plan-1'])).has('plan-1')
    expect(gate.ok).toBe(doorOpen)
  })
})

describe('the Journey page control', () => {
  const base = { planId: 'plan-1', slug: 'first-light', enrolled: false, canStart: true, isAuthor: false, enrollAction: async () => {} }

  it('offers Start when nothing gates the Journey', () => {
    expect(renderToStaticMarkup(<EnrollCta {...base} />)).toContain('Start Journey')
  })

  it.each([['block' as const], ['inline' as const]])('shows the closed line and no Start, Join or buy control (%s layout)', async (layout) => {
    seed('suspended')
    const check = await checkJourneyTier('plan-1', MEMBER)
    const tierGate = check.ok ? null : { reason: check.error, href: check.href }
    const html = renderToStaticMarkup(<EnrollCta {...base} layout={layout} tierGate={tierGate} buyControl={<button>Get access</button>} offer={{ productId: 'p', priceLabel: '$9', seatLine: null, soldOut: false }} />)
    expect(html).toContain(JOURNEY_SPACE_CLOSED_MESSAGE)
    expect(html).not.toContain('Start Journey')
    expect(html).not.toContain('Join the membership')
    expect(html).not.toContain('Get access')
    expect(html).not.toContain('<form')
  })
})
