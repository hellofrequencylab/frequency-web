import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
type Row = { reserved?: boolean; reason?: string; blocking?: string[] | null }
const db = vi.hoisted(() => ({
  holds: [] as unknown[],
  error: null as { message: string } | null,
  calls: [] as { name: string; args: Record<string, unknown> }[],
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      db.calls.push({ name, args })
      if (db.error) return { data: null, error: db.error }
      return { data: name === 'hold_benefit_use' ? db.holds.shift() : true, error: null }
    },
  }),
}))

import { BENEFIT_HELD, BENEFIT_SPENT, holdUseForClaim, holdUseForSession } from './benefit-uses'

const use = { benefitId: 'b1', memberProfileId: 'm1', periodKey: '2026-12', amountCents: 8500 }
const answers = (...rows: Row[]) => { db.holds = rows }
const names = () => db.calls.map((c) => `${c.name}:${c.args._source_key}`)

beforeEach(() => {
  db.holds = []
  db.error = null
  db.calls = []
})

describe('holdUseForSession', () => {
  it('holds one use for the checkout, in the bucket the price was checked against', async () => {
    answers({ reserved: true })
    expect(await holdUseForSession(use, 'cs_1', async () => false)).toEqual({ ok: true })
    expect(db.calls[0].args).toMatchObject({ _benefit_id: 'b1', _member: 'm1', _period_key: '2026-12', _source_key: 'ticket:cs_1', _amount_cents: 8500 })
  })

  it('refuses when the limit is spent, and closes nothing', async () => {
    answers({ reserved: false, reason: 'used' })
    const close = vi.fn(async () => true)
    expect(await holdUseForSession(use, 'cs_1', close)).toEqual({ ok: false, error: BENEFIT_SPENT })
    expect(close).not.toHaveBeenCalled()
  })

  it('closes the member’s own earlier checkout, then takes its use', async () => {
    answers({ reserved: false, reason: 'held', blocking: ['ticket:cs_old'] }, { reserved: true })
    const close = vi.fn(async () => true)
    expect(await holdUseForSession(use, 'cs_new', close)).toEqual({ ok: true })
    expect(close).toHaveBeenCalledWith('cs_old')
    expect(names()).toEqual(['hold_benefit_use:ticket:cs_new', 'release_benefit_use:ticket:cs_old', 'hold_benefit_use:ticket:cs_new'])
  })

  it('refuses, and gives nothing back, when the earlier checkout may still be paid', async () => {
    answers({ reserved: false, reason: 'held', blocking: ['ticket:cs_paid', 'claim:e1:m1'] })
    expect(await holdUseForSession(use, 'cs_new', async () => false)).toEqual({ ok: false, error: BENEFIT_HELD })
    expect(names()).toEqual(['hold_benefit_use:ticket:cs_new'])
  })

  it('fails closed when the limit cannot be read', async () => {
    db.error = { message: 'down' }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await holdUseForSession(use, 'cs_1', async () => true)).ok).toBe(false)
  })
})

it('a free claim is keyed on the event and the member, so claiming again is the same use', async () => {
  answers({ reserved: true }, { reserved: true })
  await holdUseForClaim(use, 'e1')
  await holdUseForClaim(use, 'e1')
  expect(names()).toEqual(['hold_benefit_use:claim:e1:m1', 'hold_benefit_use:claim:e1:m1'])
})
