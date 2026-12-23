import { expect, it, vi } from 'vitest'
import { getMemberJourneyProgress } from '@/lib/journeys/progress'
import { createMailSink } from './lib/mail-sink'
import { isSpacePaidMember } from '@/lib/circles/space-entry'
import { journeyTierGateError } from '@/lib/journeys/tier-gate'
import { spaceMembershipGateError } from '@/lib/billing/tickets'
import { routeSpaceSubscription } from '@/lib/billing/space-subscriptions'
import { resolveBenefit } from '@/lib/spaces/benefits'
import { mySpaceBenefit } from '@/lib/spaces/benefit-access'
import { proportionRefund } from '@/lib/commerce/split-refund'

type Row = Record<string, string>
const state = vi.hoisted(() => ({
  rows: [] as Row[], retrieve: vi.fn(), receipt: vi.fn(), circle: vi.fn(),
}))
vi.mock('@/lib/billing/stripe', () => ({ stripe: { subscriptions: { retrieve: state.retrieve } } }))
vi.mock('@/lib/billing/subscription-receipt', () => ({ sendSpaceMembershipReceipts: state.receipt }))
vi.mock('@/lib/spaces/tier-circle', () => ({ syncTierCircleAccess: state.circle }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, status: 'active' }) }))
vi.mock('@/lib/spaces/memberships', () => {
  const held = (space: string, who: string) => {
    const m = state.rows.find(row => row.space_id === space && row.member_profile_id === who && row.status === 'active')
    return m ? { source: 'own', status: m.status, tierId: m.tier_id } : null
  }
  return {
    getMyMembership: async (space: string) => held(space, 'local'),
    getMembershipOf: async (...ids: string[]) => ids.includes('local') ? held(ids.find(id => id !== 'local')!, 'local') : null,
  }
})
const testClient = vi.hoisted(() => ({
    from(table: string) {
      // Expose read-only enrolled progress to the real Journey progress reader.
      // Any attempt to write to those tables from reconciliation is a test failure.
      if (table.startsWith('journey_')) {
        const records: Record<string, Record<string, unknown>[]> = {
          journey_plans: [{ id:'program', space_id:'studio', space_tier_id:'blue', category:null }],
          journey_plan_adoptions: [{ profile_id:'local', plan_id:'program', active:true, order_id:null }],
          journey_enrollments: [{ profile_id:'local', plan_id:'program', started_at:'2026-03-15T00:00:00Z',
            completed_at:null, plan:{ id:'program', slug:'sample', title:'Sample Studio', visibility:'public' } }],
          journey_plan_items: [
            { id:'phase', plan_id:'program', block_type:'phase', sort_order:0 },
            { id:'one', plan_id:'program', block_type:'reading', sort_order:1, parent_id:'phase' },
            { id:'two', plan_id:'program', block_type:'reading', sort_order:2, parent_id:'phase' },
          ],
          journey_lesson_progress: [{ profile_id:'local', plan_id:'program', item_id:'one' }],
        }
        let data = records[table]
        const where = (key: string, value: unknown) => {
          data = data.filter(row => row[key] === value)
          return read
        }
        const read = { select: () => read, eq: where, is: where, order: () => read,
          in(key: string, values: unknown[]) {
            data = data.filter(row => values.includes(row[key]))
            return read
          },
          then: (done:(value:unknown)=>void) => done({ data }) }
        return read
      }
      if (table !== 'space_memberships') throw new Error('Unexpected write outside memberships')
      const filters: Row = {}
      const matches = () => state.rows.filter(row => Object.entries(filters).every(([key,val]) => row[key] === val))
      const query = {
        eq(key: string, value: string) { filters[key] = value; return query },
        then: (done: (result: unknown) => void) => done({ data: matches() }),
        limit: async (n: number) => ({ data: matches().slice(0,n) }),
        maybeSingle: async () => ({ data: matches()[0] ?? null }),
      }
      return {
        select: () => query,
        insert: async (rows: Row[]) => {
          for (const row of rows) state.rows.push({ id: 'purchased', ...row })
          return { error: null }
        },
        update: (patch: Row) => Object.assign(query, {
          select: async () => ({ data: matches().map(row => Object.assign(row,patch)) }),
        }),
      }
    },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => testClient }))
it('binds access and one follow-up to the current purchase, then reconciles a refunded and cancelled subscription', async () => {
  const sink = createMailSink()
  state.receipt.mockImplementation(async () => sink.record({ to:'member@example.test', subject:'Sample Studio membership' }))
  const metadata = { kind:'space_membership', space_id:'studio', member_id:'local', tier_id:'blue' }
  const sub = (status:string) => ({ id:'sub_demo', status, metadata }) as unknown as Parameters<typeof routeSpaceSubscription>[0]
  const deliver = async (current:string, incoming=current) => {
    state.retrieve.mockResolvedValue(sub(current))
    expect(await routeSpaceSubscription(sub(incoming), { created: 1, id:'evt', type:'customer.subscription.updated' })).toBe(true)
  }
  const gate = async (allowed:boolean) => {
    const client = testClient as unknown as Parameters<typeof isSpacePaidMember>[0]
    const rule = { spaceId:'studio', tierId:'blue', expiresAt:null }
    const membership = state.rows[0]
    expect((await mySpaceBenefit(rule)).allowed).toBe(allowed)
    expect((await mySpaceBenefit({ ...rule, spaceId:'other' })).allowed).toBe(false)
    expect(await isSpacePaidMember(client, 'studio', 'local')).toBe(allowed)
    expect(await isSpacePaidMember(client, 'other', 'local')).toBe(false)
    expect(journeyTierGateError('blue', membership ? { status:membership.status, tierId:membership.tier_id } : null,
      { spaceName:'Sample Studio', tierName:'Blue' }) === null).toBe(allowed)
    expect(spaceMembershipGateError({ space_members_only:true, space_tier_id:'blue' }, membership ?
      { status:membership.status, tier_id:membership.tier_id } : null, 'Sample Studio') === null).toBe(allowed)
    const price = resolveBenefit([{ id:'discount', spaceId:'studio', kind:'percent', value:2000, tierIds:['blue'],
      scope:'products', isActive:true, maxUses:null, period:null, label:'Local', startsAt:null, endsAt:null }],
      { listCents:1000, scope:'products', spaceId:'studio', tierId:(await mySpaceBenefit(rule)).allowed ? 'blue' : null,
        now:'2027-03-16T10:00:00Z' })
    expect(price?.discountCents ?? 0).toBe(allowed ? 200 : 0)
  }
  await deliver('incomplete')
  await gate(false)
  await deliver('trialing')
  await deliver('active')
  await deliver('active')
  await gate(true)
  await deliver('past_due')
  await gate(true)
  await deliver('active', 'past_due')
  expect(state.rows[0].payment_status).toBe('active')
  await gate(true)
  const progress = async () => (await getMemberJourneyProgress('local')).map(row => [row.planId, row.percent])
  expect(await progress()).toEqual([['program', 50]])
  expect((await getMemberJourneyProgress('local'))[0].nextLesson?.id).toBe('two')
  const parts = proportionRefund(1000, [
    { key:'studio', grossCents:700, transferCents:630 },
    { key:'other', grossCents:300, transferCents:270 },
  ])
  expect(parts.find(p => p.key === 'studio')).toMatchObject({ reversalCents:630, refundCents:700 })
  expect(parts.find(p => p.key === 'other')).toMatchObject({ reversalCents:270, refundCents:300 })
  // The refund calculation is independent. Only the subscription cancellation revokes the tier.
  await deliver('canceled')
  await deliver('canceled', 'active')
  await gate(false)
  expect(state.circle).toHaveBeenLastCalledWith(expect.objectContaining({action:'revoke', profileId:'local', spaceId:'studio'}))
  expect(await progress()).toEqual([['program', 50]])
  expect((await getMemberJourneyProgress('local'))[0].nextLesson).toBeNull()
  expect(state.rows).toHaveLength(1)
  expect(sink.messages).toHaveLength(1)
})
