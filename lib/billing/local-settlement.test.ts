// Local application-level rehearsal. The SDK, identities and mail transport stay offline.
// A temporary SQLite ledger retains records across a connection restart. PostgreSQL
// authorization and provider settlement are intentionally outside this fixture.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'
import { getMemberJourneyProgress } from '@/lib/journeys/progress'
import { journeyTierGateError } from '@/lib/journeys/tier-gate'
import { isSpacePaidMember } from '@/lib/circles/space-entry'
import { processQueue } from '@/lib/queue/outbox'
import { queueHandlers } from '@/lib/queue/handlers'
import { routeSpaceSubscription } from './space-subscriptions'
import {
  refundSpaceDonation,
  runDonationRefund,
  recordSpaceDonationFromSession,
  retryDonationReceipt,
} from './space-donation-checkout'

type Row = Record<string, unknown>
const local = vi.hoisted(() => {
  vi.stubEnv('RESEND_API_KEY', 'fixture-only')
  vi.stubEnv('EMAIL_PROVIDER_ACCEPTANCE_ENABLED', 'off')
  return {
    history: vi.fn(),
    refund: vi.fn(),
    notifyRefund: vi.fn(),
    send: vi.fn(),
    retrieve: vi.fn(),
    circle: vi.fn(),
    membershipReceipt: vi.fn(),
    session: vi.fn(),
  }
})
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: local.send }
  },
}))
vi.mock('@/lib/suppression', () => ({ isSuppressed: async (to: string) => to === 'blocked@example.test' }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/profiles/account-email', () => ({
  profileAccountEmail: async (id: string) => (id === 'owner' ? 'owner@example.test' : null),
}))
vi.mock('./stripe', () => ({
  appUrl: () => 'https://example.test',
  stripe: {
    refunds: { list: local.history, create: local.refund },
    subscriptions: { retrieve: local.retrieve },
    checkout: { sessions: { retrieve: local.session } },
  },
}))
vi.mock('./sale-refund-notify', () => ({ notifyDonationRefund: local.notifyRefund }))
vi.mock('./connect', () => ({ payoutsLive: async () => true }))
vi.mock('@/lib/spaces/tier-circle', () => ({ syncTierCircleAccess: local.circle }))
vi.mock('./subscription-receipt', () => ({ sendSpaceMembershipReceipts: local.membershipReceipt }))
vi.mock('@/lib/finance/record', () => ({
  ENTITY_ID: { labs: 'labs' },
  recordFinancialTransaction: async (e: Row) => {
    insert('ledger', { ...e, dedupe_key: e.idempotencyKey })
  },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, rpc }) }))

let folder: string
let sql: DatabaseSync
let refuseOwner = false
function restart() {
  sql.close()
  sql = new DatabaseSync(join(folder, 'test.sqlite'))
}
function insert(table: string, row: Row) {
  if (refuseOwner && row.dedupe_key === 'space-donation:donation:owner:email')
    return { error: { code: '08006', message: 'offline' } }
  const defaults = table === 'notification_queue' ? { attempts: 0, status: 'pending' } : {}
  const result = sql
    .prepare('insert or ignore into records(t,doc) values(?,?)')
    .run(table, JSON.stringify({ id: randomUUID(), ...defaults, ...row }))
  return { error: result.changes ? null : { code: '23505' } }
}
function rows(table: string): Row[] {
  return sql
    .prepare('select doc from records where t=? order by rowid')
    .all(table)
    .map((r) => JSON.parse(String(r.doc)) as Row)
}
function save(table: string, row: Row) {
  sql
    .prepare("update records set doc=? where t=? and json_extract(doc,'$.id')=?")
    .run(JSON.stringify(row), table, String(row.id))
}
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let patch: Row | undefined
  const by = (k: string, v: unknown) => {
    filters.push((r) => r[k] === v)
    return q
  }
  function read() {
    const data = rows(table).filter((r) => filters.every((f) => f(r)))
    if (patch) for (const row of data) save(table, Object.assign(row, patch))
    return { data, error: null }
  }
  const q = {
    eq: by,
    is: by,
    select: () => q,
    order: () => q,
    in: (k: string, values: unknown[]) => {
      filters.push((r) => values.includes(r[k]))
      return q
    },
    update: (v: Row) => {
      patch = v
      return q
    },
    insert: async (v: Row | Row[]) => insert(table, Array.isArray(v) ? v[0] : v),
    limit: async (n: number) => ({ data: read().data.slice(0, n), error: null }),
    maybeSingle: async () => ({ data: read().data[0] ?? null, error: null }),
    then: (done: (result: unknown) => unknown) => done(read()),
  }
  return q
}
async function rpc(fn: string) {
  if (fn !== 'claim_outbox_jobs') throw Error(fn)
  const data = rows('notification_queue').filter(
    (r) => r.status === 'pending' && Date.parse(String(r.run_after)) <= Date.now(),
  )
  for (const job of data) save('notification_queue', { ...job, status: 'processing' })
  return { data, error: null }
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', () => {
    throw Error('unexpected network request')
  })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T00:00:00Z'))
  refuseOwner = false
  folder = mkdtempSync(join(tmpdir(), 'frequency-money-'))
  sql = new DatabaseSync(join(folder, 'test.sqlite'))
  sql.exec(`
    create table records(t text,doc text);
    create unique index one_notice on records(t,json_extract(doc,'$.dedupe_key'));
    create unique index one_membership on records(json_extract(doc,'$.space_id'),json_extract(doc,'$.member_profile_id'))
      where t='space_memberships' and json_extract(doc,'$.status') in ('active','waitlist');
  `)
  local.circle.mockResolvedValue(undefined)
  local.membershipReceipt.mockResolvedValue(undefined)
})
afterAll(() => {
  vi.unstubAllEnvs()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  sql.close()
  rmSync(folder, { recursive: true, force: true })
})

it('drains both donation notices after a partial enqueue, database restart and one transport failure', async () => {
  insert('spaces', { id: 'studio', owner_profile_id: 'owner', slug: 'sample', name: 'Sample Studio' })
  insert('space_donations', {
    id: 'donation',
    space_id: 'studio',
    status: 'pending',
    amount_cents: 2200,
    currency: 'usd',
    platform_fee_cents: 100,
    donor_profile_id: null,
    stripe_checkout_session_id: 'cs_demo',
  })
  const paid = {
    id: 'cs_demo',
    metadata: { kind: 'space_donation', space_id: 'studio' },
    payment_status: 'paid',
    payment_intent: 'pi_demo',
    customer_details: { email: 'visitor@example.test' },
  } as unknown as Stripe.Checkout.Session
  const inbox: Row[] = []
  local.session.mockResolvedValue(paid)
  local.send.mockRejectedValueOnce(Error('temporary failure')).mockImplementation(async (p: Row) => {
    if (!['visitor@example.test', 'owner@example.test'].includes(String(p.to))) throw Error('unrecognized recipient')
    inbox.push(p)
    return { data: { id: 'mail-' + inbox.length }, error: null }
  })
  refuseOwner = true
  await recordSpaceDonationFromSession(paid)
  expect(rows('space_donations')[0].receipt_state).toBe('failed')
  expect(rows('notification_queue')).toHaveLength(1)
  restart()
  refuseOwner = false
  expect(await retryDonationReceipt('studio', 'donation')).toBe(true)
  await recordSpaceDonationFromSession(paid)
  expect(rows('notifications')).toHaveLength(1)
  expect(rows('ledger')).toHaveLength(1)
  expect(rows('notification_queue')).toHaveLength(2)
  expect(await processQueue(queueHandlers)).toMatchObject({ done: 1, retried: 1 })
  restart()
  expect((await processQueue(queueHandlers)).processed).toBe(0)
  vi.setSystemTime(new Date('2026-12-18T00:10:00Z'))
  expect((await processQueue(queueHandlers)).done).toBe(1)
  expect((await processQueue(queueHandlers)).processed).toBe(0)
  expect(inbox.map((r) => r.to).sort()).toEqual(['owner@example.test', 'visitor@example.test'])
  for (const letter of inbox) {
    expect(letter.text).toContain('Sample Studio')
    expect(letter.text).toContain('$22')
    expect(letter.html).toContain('Sample Studio')
  }
})

it('keeps one subscription, one receipt and independent account access through cancellation without losing progress', async () => {
  const sub = (id: string, member: string, tier: string, status = 'active') =>
    ({
      id,
      status,
      metadata: { kind: 'space_membership', member_id: member, space_id: 'studio', tier_id: tier },
    }) as unknown as Stripe.Subscription
  const blue = sub('first', 'member', 'blue'),
    gold = sub('second', 'member', 'gold'),
    other = sub('third', 'other', 'blue')
  const live = new Map([blue, gold, other].map((s) => [s.id, s]))
  local.retrieve.mockImplementation(async (id: string) => live.get(id))
  const deliver = (s: Stripe.Subscription) =>
    routeSpaceSubscription(s, { type: 'customer.subscription.updated', created: 1 })
  await Promise.all([deliver(blue), deliver(gold), deliver(other)])
  const mine = () => rows('space_memberships').filter((r) => r.member_profile_id === 'member' && r.status === 'active')
  expect(mine()).toHaveLength(1)
  const winner = mine()[0].stripe_subscription_id === blue.id ? blue : gold
  const loser = winner === gold ? blue : gold
  restart()
  await deliver(loser)
  expect(rows('membership_billing_reviews')).toEqual([expect.objectContaining({
    space_id: 'studio', member_profile_id: 'member', linked_subscription: winner.id, other_subscription: loser.id,
  })])
  expect(local.membershipReceipt).toHaveBeenCalledTimes(2)
  expect(local.circle).not.toHaveBeenCalledWith(
    expect.objectContaining({ profileId: 'member', tierId: loser.metadata.tier_id }),
  )
  const cancel = (s: Stripe.Subscription) => {
    live.set(s.id, { ...s, status: 'canceled' })
    return deliver(s)
  }
  await cancel(loser)
  const client = { from, rpc } as unknown as Parameters<typeof isSpacePaidMember>[0]
  expect(await isSpacePaidMember(client, 'studio', 'member')).toBe(true)
  expect(await isSpacePaidMember(client, 'other', 'member')).toBe(false)
  const tier = winner.metadata.tier_id
  const gate = () =>
    journeyTierGateError(tier, mine().length ? { status: 'active', tierId: String(mine()[0].tier_id) } : null, {
      spaceName: 'Sample Studio',
      tierName: tier,
    })
  expect(gate()).toBeNull()
  insert('journey_enrollments', {
    profile_id: 'member',
    plan_id: 'program',
    started_at: '2026-12-01T00:00:00Z',
    completed_at: null,
    plan: { id: 'program', slug: 'sample', title: 'Sample' },
  })
  insert('journey_plan_items', { plan_id: 'program', id: 'phase', block_type: 'phase', sort_order: 0 })
  for (const id of ['one', 'two'])
    insert('journey_plan_items', { plan_id: 'program', id, parent_id: 'phase', block_type: 'reading', sort_order: 1 })
  insert('journey_lesson_progress', { plan_id: 'program', profile_id: 'member', item_id: 'one' })
  const progress = async () => (await getMemberJourneyProgress('member')).map((p) => p.percent)
  expect(await progress()).toEqual([50])
  restart()
  await cancel(winner)
  await deliver(winner)
  expect(await isSpacePaidMember(client, 'studio', 'member')).toBe(false)
  expect(await isSpacePaidMember(client, 'studio', 'other')).toBe(true)
  expect(gate()).not.toBeNull()
  expect(await progress()).toEqual([50])
  expect(mine()).toHaveLength(0)
})

function refundable() {
  insert('space_donations', {
    id: 'donation',
    space_id: 'studio',
    ask_id: 'ask',
    status: 'succeeded',
    amount_cents: 2200,
    currency: 'usd',
    receipt_state: 'queued',
    platform_fee_cents: 0,
    donor_profile_id: null,
    stripe_checkout_session_id: 'cs_demo',
    stripe_payment_intent_id: 'pi_demo',
  })
  local.session.mockResolvedValue({
    id: 'cs_demo',
    metadata: { kind: 'space_donation', space_id: 'studio', ask_id: 'ask' },
    payment_status: 'paid',
    payment_intent: 'pi_demo',
    currency: 'usd',
    amount_total: 2200,
  })
  local.history.mockResolvedValue({ data: [], has_more: false })
  return { id: 're_demo', payment_intent: 'pi_demo', currency: 'usd', amount: 2200, status: 'succeeded' }
}

it('recovers a lost gift refund response after restart without moving money twice', async () => {
  const refund = refundable()
  local.refund.mockImplementationOnce(async () => {
    local.history.mockResolvedValue({ data: [refund], has_more: false })
    throw Error('lost reply')
  })
  expect(await refundSpaceDonation('donation', 'other')).toHaveProperty('error')
  expect(local.session).not.toHaveBeenCalled()
  expect(rows('notification_queue')).toHaveLength(0)
  expect(await refundSpaceDonation('donation', 'studio')).toHaveProperty('error')
  expect(rows('space_donations')[0].status).toBe('succeeded')
  expect(rows('notification_queue')).toHaveLength(1)
  restart()
  vi.setSystemTime(new Date('2026-12-18T00:05:00Z'))
  expect(await processQueue(queueHandlers)).toMatchObject({ done: 1, failed: 0 })
  expect(await refundSpaceDonation('donation', 'studio')).toEqual({ ok: true })
  expect(local.refund).toHaveBeenCalledTimes(1)
  expect(local.notifyRefund).toHaveBeenCalledTimes(1)
  expect(rows('ledger')).toHaveLength(1)
  expect(rows('space_donations')[0]).toMatchObject({ status: 'refunded', refund_ledger_pending: false })
})
it('reuses the same key after an outage and waits for provider confirmation before releasing the ledger', async () => {
  const refund = refundable()
  local.refund.mockRejectedValueOnce(Error('unavailable')).mockResolvedValueOnce({ ...refund, status: 'pending' })
  expect(await refundSpaceDonation('donation', 'studio')).toHaveProperty('error')
  vi.setSystemTime(new Date('2026-12-18T00:05:00Z'))
  expect((await processQueue(queueHandlers)).retried).toBe(1)
  expect(local.refund.mock.calls[0]).toEqual(local.refund.mock.calls[1])
  expect(local.refund.mock.calls[0][1].idempotencyKey).toBe('space-donation-refund:donation')
  local.history.mockResolvedValue({ data: [{ ...refund, status: 'pending' }], has_more: false })
  vi.setSystemTime(new Date('2026-12-18T00:10:00Z'))
  expect((await processQueue(queueHandlers)).retried).toBe(1)
  expect(rows('space_donations')[0].status).toBe('succeeded')
  expect(rows('ledger')).toHaveLength(0)
  local.history.mockResolvedValue({ data: [refund], has_more: false })
  vi.setSystemTime(new Date('2026-12-18T00:15:00Z'))
  expect((await processQueue(queueHandlers)).done).toBe(1)
  expect(local.refund).toHaveBeenCalledTimes(2)
  expect(local.notifyRefund).toHaveBeenCalledTimes(1)
})
it.each(['partial', 'failed', 'wrong Space', 'wrong amount', 'unread history'])(
  'holds donation for review when the case is %s',
  async (scenario) => {
    const refund = refundable()
    if (scenario === 'wrong Space')
      local.session.mockResolvedValue({
        id: 'cs_demo',
        metadata: { kind: 'space_donation', space_id: 'other', ask_id: 'ask' },
        payment_status: 'paid',
        payment_intent: 'pi_demo',
        amount_total: 2200,
        currency: 'usd',
      })
    if (scenario === 'partial') local.history.mockResolvedValue({ data: [{ ...refund, amount: 100 }], has_more: false })
    if (scenario === 'failed')
      local.history.mockResolvedValue({ data: [{ ...refund, status: 'failed' }], has_more: false })
    if (scenario === 'unread history') local.history.mockResolvedValue({ data: [], has_more: true })
    if (scenario === 'wrong amount') local.refund.mockResolvedValue({ ...refund, amount: 1200 })
    expect(await refundSpaceDonation('donation', 'studio')).toHaveProperty('error')
    expect(rows('space_donations')[0].status).toBe('succeeded')
    expect(rows('ledger')).toHaveLength(0)
    if (scenario !== 'wrong amount') expect(local.refund).not.toHaveBeenCalled()
    vi.setSystemTime(new Date('2026-12-18T00:10:00Z'))
    await processQueue(queueHandlers)
    expect(rows('notification_queue')[0].status).toBe('failed')
    expect(local.refund).toHaveBeenCalledTimes(scenario === 'wrong amount' ? 1 : 0)
  },
)
it('rejects an unrecorded donation refund instruction', async () => {
  refundable()
  await expect(
    runDonationRefund({
      donationId: 'donation',
      spaceId: 'studio',
      intent: 'pi_demo',
      amount: 2200,
      currency: 'usd',
      session: 'cs_demo',
    }),
  ).rejects.toThrow()
  expect(local.refund).not.toHaveBeenCalled()
})

it('buffers two simultaneous admin clicks once, then closes the job without repeating payment or notice', async () => {
  const refund = refundable()
  local.refund.mockResolvedValue(refund)
  await Promise.all([refundSpaceDonation('donation', 'studio'), refundSpaceDonation('donation', 'studio')])
  expect(rows('notification_queue')).toHaveLength(1)
  expect(rows('space_donations')[0]).toMatchObject({ status: 'refunded', refund_ledger_pending: false })
  vi.setSystemTime(new Date('2026-12-18T00:05:00Z'))
  expect((await processQueue(queueHandlers)).done).toBe(1)
  expect(local.refund).toHaveBeenCalledTimes(1)
  expect(local.notifyRefund).toHaveBeenCalledTimes(1)
})
it('holds a charge that changes between the original attempt and the worker', async () => {
  refundable()
  local.refund.mockRejectedValueOnce(Error('offline'))
  await refundSpaceDonation('donation', 'studio')
  save('space_donations', { ...rows('space_donations')[0], stripe_payment_intent_id: 'pi_replaced' })
  vi.setSystemTime(new Date('2026-12-18T00:05:00Z'))
  expect((await processQueue(queueHandlers)).failed).toBe(1)
  expect(local.refund).toHaveBeenCalledTimes(1)
  expect(rows('ledger')).toHaveLength(0)
})

it('never projects a refund onto a different Space sharing an inconsistent intent reference', async () => {
  const refund = refundable()
  insert('space_donations', {
    id: 'other',
    space_id: 'other',
    stripe_payment_intent_id: 'pi_demo',
    status: 'succeeded',
    amount_cents: 1100,
  })
  local.refund.mockResolvedValue(refund)
  expect(await refundSpaceDonation('donation', 'studio')).toEqual({ ok: true })
  expect(rows('space_donations').map(row => row.status)).toEqual(['refunded', 'succeeded'])
  expect(local.notifyRefund).toHaveBeenCalledExactlyOnceWith('donation')
})
