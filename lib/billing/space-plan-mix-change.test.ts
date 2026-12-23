import { beforeEach, describe, expect, it, vi } from 'vitest'

// CHANGING A PAID PLAN MIX. A small stateful Stripe stands in, so a repeat sees what the first call did.
//   1. OFF BY DEFAULT: with the switch off, Stripe is never asked anything.
//   2. More starts now, paid before it is granted. Less, or any mixture, waits for the paid period to end.
//   3. The metadata the ledger reads only ever names the mix in force.
vi.mock('server-only', () => ({}))
type Row = Record<string, unknown>
const DAY = 86_400
const m = vi.hoisted(() => ({
  sellable: true, planOnSale: true, calls: [] as string[],
  sub: null as unknown as Record<string, unknown>, schedule: null as Record<string, unknown> | null,
  updateError: null as unknown, scheduleError: null as unknown, updates: [] as Record<string, unknown>[],
}))
vi.mock('./stripe', () => ({
  appUrl: () => 'https://app.test',
  stripe: {
    subscriptions: {
      retrieve: async () => { m.calls.push('read'); return { ...m.sub, schedule: m.schedule ? { id: m.schedule.id } : null } },
      update: async (_id: string, p: Row) => {
        m.calls.push('update')
        if (m.updateError) throw m.updateError
        m.updates.push(p)
        m.sub.metadata = p.metadata
        return m.sub
      },
    },
    invoices: { createPreview: async () => { m.calls.push('preview'); return { amount_due: 1234 } } },
    subscriptionSchedules: {
      retrieve: async () => m.schedule,
      create: async () => {
        m.calls.push('schedule')
        m.schedule = { id: 'sched_1', metadata: {}, phases: [{ start_date: 1000, end_date: 2000 }] }
        return m.schedule
      },
      update: async (_id: string, p: Row) => {
        m.calls.push('schedule-update')
        if (m.scheduleError) throw m.scheduleError
        const phases = p.phases as Row[]
        m.schedule = { ...m.schedule, metadata: p.metadata, phases: [phases[0], { ...phases[1], start_date: phases[0].end_date }] }
      },
      release: async () => { m.calls.push('release'); m.schedule = null },
    },
  },
}))
vi.mock('@/lib/pricing/settings', () => ({ planMixSellable: async () => m.sellable }))
vi.mock('./space-plan-checkout', () => ({ spaceLoadoutSellable: async () => m.planOnSale, spaceStripeSubscriptionId: async () => 'sub_1' }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('no database here') } }))

import { applySpacePlanMixChange, planMixChangeTiming, quoteSpacePlanMixChange, readSpacePlanMix } from './space-plan-mix-change'
import { encodePlanSelection, PLAN_MIX_METADATA_KEY } from '@/lib/pricing/allocation-plan'
import { presets, startPlan, type Plan } from '@/lib/apps/plan-preview'

const mix = (over: Partial<Plan> = {}): Plan => ({ ...startPlan(), price: 80, ...over })
const code = (plan: Plan) => encodePlanSelection(plan)!
const inForce = () => (m.sub.metadata as Row)[PLAN_MIX_METADATA_KEY]
const periodEnd = Math.floor(Date.now() / 1000) + 10 * DAY

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(m, { sellable: true, planOnSale: true, calls: [], schedule: null, updateError: null, scheduleError: null, updates: [] })
  m.sub = {
    id: 'sub_1', status: 'active', customer: 'cus_1', cancel_at_period_end: false, cancel_at: null, discounts: [],
    metadata: { kind: 'space_plan', space_id: 's1', plan: 'business', billing_interval: 'month', [PLAN_MIX_METADATA_KEY]: code(mix()) },
    items: { data: [{ id: 'si_1', current_period_end: periodEnd, price: { id: 'price_1', currency: 'usd', product: 'prod_1' } }] },
  }
})

describe('the switch', () => {
  it('asks Stripe nothing and changes nothing while plan mixes are off', async () => {
    m.sellable = false
    expect(await readSpacePlanMix('s1')).toBeNull()
    expect((await quoteSpacePlanMixChange('s1', mix({ price: 149 }))).ok).toBe(false)
    expect((await applySpacePlanMixChange('s1', mix({ price: 149 }))).ok).toBe(false)
    expect(m.calls).toEqual([])
  })
})

describe('when a change starts', () => {
  it.each([
    ['a bigger budget', mix({ price: 99 }), 'now'],
    ['Business to Collective, which leaves two limits unlimited', mix({ price: 149 }), 'now'],
    ['an added expansion', mix({ selected: ['maps'] }), 'now'],
    ['monthly to yearly', mix({ annual: true }), 'now'],
    ['a smaller budget', mix({ price: 60 }), 'period_end'],
    ['the same budget shared differently', mix({ parts: [...presets.Studio] }), 'period_end'],
    ['a bigger budget that still lowers one allowance', mix({ price: 84, parts: [...presets.Educator] }), 'period_end'],
  ])('%s', (_name, next, when) => expect(planMixChangeTiming(mix(), next)).toBe(when))
  it('yearly to monthly waits', () => expect(planMixChangeTiming(mix({ annual: true }), mix({ price: 149 }))).toBe('period_end'))
})

describe('adding to a mix', () => {
  it('quotes the charge first, then charges it before the new mix is named', async () => {
    const next = mix({ price: 149 })
    expect(await quoteSpacePlanMixChange('s1', next)).toEqual({
      ok: true, quote: { when: 'now', dueNowCents: 1234, recurringCents: 14900, interval: 'month', startsAt: null },
    })
    expect(m.updates).toEqual([])
    expect((await applySpacePlanMixChange('s1', next)).ok).toBe(true)
    expect(m.updates[0]).toMatchObject({
      payment_behavior: 'error_if_incomplete', proration_behavior: 'always_invoice',
      items: [{ id: 'si_1', price_data: { product: 'prod_1', unit_amount: 14900, recurring: { interval: 'month' } } }],
      metadata: { kind: 'space_plan', space_id: 's1', plan: 'collective', [PLAN_MIX_METADATA_KEY]: code(next) },
    })
  })

  it('does not charge a second time when the same change is sent again', async () => {
    await applySpacePlanMixChange('s1', mix({ price: 99 }))
    expect(await applySpacePlanMixChange('s1', mix({ price: 99 }))).toEqual({ ok: false, error: 'You are already on this mix.' })
    expect(m.updates).toHaveLength(1)
  })

  it('leaves the mix alone on a declined card, and does not claim to know after an outage', async () => {
    m.updateError = { code: 'card_declined' }
    expect(await applySpacePlanMixChange('s1', mix({ price: 99 }))).toMatchObject({ ok: false, error: expect.stringContaining('has not changed') })
    m.updateError = new Error('socket hang up')
    expect(await applySpacePlanMixChange('s1', mix({ price: 99 }))).toMatchObject({ ok: false, error: expect.stringContaining('Reload') })
    expect(inForce()).toBe(code(mix()))
  })
})

describe('making a mix smaller', () => {
  const small = mix({ price: 60 })
  it('keeps everything until the paid period ends, then hands over by metadata', async () => {
    const r = await applySpacePlanMixChange('s1', small)
    expect(r).toMatchObject({ ok: true, quote: { when: 'period_end', dueNowCents: 0, startsAt: new Date(periodEnd * 1000).toISOString() } })
    expect(inForce()).toBe(code(mix()))
    expect(m.updates).toEqual([])
    const [paid, next] = m.schedule!.phases as Row[]
    expect(paid).toMatchObject({ items: [{ price: 'price_1' }], end_date: periodEnd, metadata: { [PLAN_MIX_METADATA_KEY]: code(mix()) } })
    expect(next).toMatchObject({
      items: [{ price_data: { unit_amount: 6000 } }], proration_behavior: 'none',
      metadata: { kind: 'space_plan', space_id: 's1', [PLAN_MIX_METADATA_KEY]: code(small) },
    })
    expect((await readSpacePlanMix('s1'))?.pending).toMatchObject({ plan: { price: 60 } })
  })

  it('can be replaced or dropped, and asks before adding on top of it', async () => {
    await applySpacePlanMixChange('s1', small)
    expect((await applySpacePlanMixChange('s1', small)).ok).toBe(false)
    expect(await applySpacePlanMixChange('s1', mix({ price: 149 }))).toMatchObject({ ok: false, error: expect.stringContaining('waiting to start') })
    await applySpacePlanMixChange('s1', mix({ price: 70 }))
    expect((await readSpacePlanMix('s1'))?.pending?.plan.price).toBe(70)
    expect(m.calls.filter((c) => c === 'schedule')).toHaveLength(1)
    expect(await applySpacePlanMixChange('s1', mix())).toMatchObject({ ok: true, quote: { when: 'keep' } })
    expect((await readSpacePlanMix('s1'))?.pending).toBeNull()
  })

  it('recovers when the first try stopped halfway', async () => {
    m.scheduleError = new Error('offline')
    await expect(applySpacePlanMixChange('s1', small)).rejects.toThrow('offline')
    expect(inForce()).toBe(code(mix()))
    m.scheduleError = null
    expect((await applySpacePlanMixChange('s1', small)).ok).toBe(true)
    expect((await readSpacePlanMix('s1'))?.pending?.plan.price).toBe(60)
  })

  it('lets a finished schedule go before the next change, so it cannot undo it', async () => {
    const past = Math.floor(Date.now() / 1000) - DAY
    m.schedule = { id: 'old', metadata: { purpose: 'plan_mix_change', next_plan_mix: code(mix()) }, phases: [{ start_date: 1 }, { start_date: past }] }
    expect((await readSpacePlanMix('s1'))?.pending).toBeNull()
    expect((await applySpacePlanMixChange('s1', mix({ price: 99 }))).ok).toBe(true)
    expect(m.calls.indexOf('release')).toBeLessThan(m.calls.indexOf('update'))
  })
})

describe('what is refused, with nothing written', () => {
  it.each<[string, () => void, unknown?]>([
    ['a mix that belongs to another Space', () => { (m.sub.metadata as Row).space_id = 's2' }],
    ['a plan with no mix', () => { delete (m.sub.metadata as Row)[PLAN_MIX_METADATA_KEY] }],
    ['a Founder plan', () => { (m.sub.metadata as Row).founding_year = 'prepay' }],
    ['a failed payment', () => { m.sub.status = 'past_due' }],
    ['a plan that ended unpaid', () => { m.sub.status = 'unpaid' }],
    ['a plan set to cancel', () => { m.sub.cancel_at_period_end = true }],
    ['a subscription with extra lines', () => { (m.sub.items as { data: unknown[] }).data.push({}) }],
    ['a schedule somebody else made', () => { m.schedule = { id: 'x', metadata: {}, phases: [{}, {}] } }],
    ['a plan that is not on sale', () => { m.planOnSale = false }],
    ['a standalone selection', () => {}, mix({ mode: 'solo' })],
    ['a made-up selection', () => {}, { price: 1 }],
  ])('%s', async (_name, arrange, selection = mix({ price: 99 })) => {
    arrange()
    expect((await applySpacePlanMixChange('s1', selection)).ok).toBe(false)
    expect(m.calls.filter((c) => c !== 'read')).toEqual([])
  })

  it('a smaller mix on a discounted plan, which a schedule would strip', async () => {
    m.sub.discounts = ['di_1']
    expect(await applySpacePlanMixChange('s1', mix({ price: 60 }))).toMatchObject({ ok: false, error: expect.stringContaining('discount') })
    expect(m.schedule).toBeNull()
  })
})
