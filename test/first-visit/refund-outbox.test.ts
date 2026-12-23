import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { FIXTURE_ENV, openWorld } from './pg/world'

vi.mock('@/lib/observability/cron-heartbeat', () => ({
  CRON_SLO_BREACH_HEADER: 'x-cron-slo-breach',
  withCronHeartbeat: (_job: string, handler: unknown) => handler,
}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))
const provider = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), ledger: vi.fn() }))
vi.mock('@/lib/billing/stripe', () => ({ stripe: { refunds: provider } }))
vi.mock('@/lib/finance/record', () => ({ recordFinancialTransaction: provider.ledger }))
vi.mock('@/lib/commerce/journey-fulfilment', () => ({ revokeJourneyByOrder: vi.fn() }))
vi.mock('@/lib/spaces/booking-meeting', () => ({ releaseOrderMeetings: vi.fn() }))
vi.mock('@/lib/billing/sale-refund-notify', () => ({ notifyOrderRefund: vi.fn(), runOrderRefundNotice: vi.fn() }))

it.runIf(Boolean(process.env.PGFIX_DIR))('persists a payment instruction atomically and recovers an interrupted cancellation through the real queue', async () => {
  for (const [key, value] of Object.entries(FIXTURE_ENV)) vi.stubEnv(key, value)
  const secret = randomUUID()
  vi.stubEnv('CRON_SECRET', secret)
  const w = await openWorld()
  try {
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => w.network.fetch(input, init))
    const { processQueue } = await import('@/lib/queue/outbox')
    const { queueHandlers } = await import('@/lib/queue/handlers')
    expect(queueHandlers.commerce_order_refund).toBeTypeOf('function')
    const { settleBookingRefund } = await import('@/lib/commerce/booking-refund')
    const booker = await w.person('booking-refund-member')
    const space = await w.space('booking-refund', await w.person('booking-refund-host'))
    const booking = randomUUID(), sale = randomUUID(), product = randomUUID()
    const { db } = w
    await db.sql(`
      create table commerce_products (id uuid primary key, product_kind text, metadata jsonb);
      grant select on commerce_products to service_role;
      alter table commerce_orders add column amount_cents integer, add column buyer_profile_id uuid,
        add column owner_kind text, add column owner_space_id uuid, add column funds_flow text,
        add column stripe_payment_intent_id text, add column metadata jsonb, add column refunded_at timestamptz,
        add column currency text default 'usd', add column platform_fee_cents integer default 125,
        add column entity_id uuid default gen_random_uuid();
      insert into commerce_products values ('${product}','service','{"service":{"noShowFeePct":75,"cancellationWindowHours":72}}');
      insert into commerce_orders(id,status,amount_cents,buyer_profile_id,owner_kind,owner_space_id,funds_flow,stripe_payment_intent_id,metadata)
        values ('${sale}','paid',2500,'${booker.id}','space','${space}','destination','pi_local','{}');
      insert into space_bookings(id,space_id,member_profile_id,starts_at,ends_at,order_id,product_id,status)
        values ('${booking}','${space}','${booker.id}',now()+interval '1 day',now()+interval '25 hours','${sale}','${product}','confirmed');
      alter table notification_queue add constraint simulate_queue_outage check(kind <> 'booking_refund');
    `)
    await db.migration('restore_commerce_stock_atomic')
    await db.migration('order_refund_notice')
    await db.migration('claim_delivery_jobs')
    await db.migration('membership_billing_reviews')
    await db.sql('create table if not exists public.contacts(id uuid primary key)')
    await db.migration('relay_pending_inquiries')
    await expect(db.request('authenticated',booker.authId,'select * from claim_delivery_jobs(10)')).rejects.toMatchObject({code:'42501'})
    await expect(db.request('authenticated',booker.authId,'select * from membership_billing_reviews')).rejects.toMatchObject({code:'42501'})
    const cancel = `update space_bookings set status='cancelled',cancelled_at=now(),refund_by_space=true
      where id='${booking}' and status='confirmed'`
    await expect(db.request('service_role', null, cancel)).rejects.toMatchObject({code:'23514'})
    expect(await db.one('select status from space_bookings')).toBe('confirmed')
    await db.sql('alter table notification_queue drop constraint simulate_queue_outage')
    await Promise.all([db.request('service_role', null, cancel), db.request('service_role', null, cancel)])
    expect(await db.one("select count(*) from notification_queue where kind='booking_refund'")).toBe('1')
    await expect(db.request('authenticated', booker.authId, 'select * from claim_outbox_jobs(25)')).rejects.toMatchObject({code:'42501'})
    const receipt = { status:'succeeded', amount:2500, payment_intent:'pi_local' }
    provider.list.mockResolvedValueOnce({data:[], has_more:false}).mockResolvedValue({data:[receipt], has_more:false})
    provider.create.mockRejectedValueOnce(Error('reply lost after acceptance'))
    await expect(settleBookingRefund(booking, sale, true)).rejects.toThrow('reply lost')
    const due = () => db.sql("update notification_queue set run_after=now()-interval '1 minute' where kind='booking_refund'")
    const drain = () => processQueue(queueHandlers)
    expect((await drain()).processed).toBe(0)
    await due()
    provider.ledger.mockRejectedValueOnce(Error('interrupted ledger')).mockResolvedValue(undefined)
    expect(await drain()).toMatchObject({retried:1,done:0})
    expect(await db.one('select status from commerce_orders')).toBe('refunded')
    expect(await db.one("select (run_after>now())::text from notification_queue where kind='booking_refund'")).toBe('true')
    await due()
    const runs = await Promise.all([drain(),drain()])
    expect(runs.map(r=>r.done).sort()).toEqual([0,1])
    expect(provider.ledger).toHaveBeenCalledTimes(2)
    expect(provider.ledger.mock.calls[0][0].idempotencyKey).toBe('commerce_order-refund:'+sale)
    expect(provider.ledger.mock.calls[1]).toEqual(provider.ledger.mock.calls[0])
    expect(provider.create).toHaveBeenCalledTimes(1)
    expect(await db.one("select status from notification_queue where kind='booking_refund'")).toBe('done')
    expect((await drain()).processed).toBe(0)
    // Change the product after a buyer cancellation. The worker must honor
    // the original 75% fee even if the interactive path never started.
    const next = randomUUID(), partial = randomUUID()
    await db.sql(`
      insert into commerce_orders(id,status,amount_cents,buyer_profile_id,owner_kind,owner_space_id,funds_flow,stripe_payment_intent_id,metadata)
        values ('${partial}','paid',2500,'${booker.id}','space','${space}','destination','pi_partial','{}');
      insert into space_bookings(id,space_id,member_profile_id,starts_at,ends_at,order_id,product_id,status)
        values ('${next}','${space}','${booker.id}',now()+interval '2 days',now()+interval '49 hours','${partial}','${product}','confirmed');
    `)
    await db.request('service_role', null, `update space_bookings set status='cancelled', cancelled_at=now(), refund_by_space=false where id='${next}'`)
    await db.sql(`update commerce_products set metadata='{}' where id='${product}'`)
    provider.list.mockResolvedValue({data:[], has_more:false})
    provider.create.mockResolvedValue({status:'succeeded', amount:625, payment_intent:'pi_partial'})
    await due()
    const { NextRequest } = await import('next/server')
    const { GET } = await import('@/app/api/cron/process-queue/route')
    const url = 'http://localhost/api/cron/process-queue'
    const tick = () => GET(new NextRequest(url, { headers: { authorization: 'Bearer ' + secret } }))
    expect((await GET(new NextRequest(url))).status).toBe(401)
    expect(provider.create).toHaveBeenCalledTimes(1)
    const response = await tick()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ done:1, failed:0, breaches:[], health:{ measured:true } })
    expect(await (await tick()).json()).toMatchObject({processed:0})
    expect(provider.create).toHaveBeenCalledTimes(2)
    expect(provider.create.mock.calls[1][0]).toMatchObject({amount:625, payment_intent:'pi_partial'})
    expect(await db.one(`select status from commerce_orders where id='${partial}'`)).toBe('paid')
    expect(await db.one(`select metadata->'refund'->>'refunded_cents' from commerce_orders where id='${partial}'`)).toBe('625')
    expect((await drain()).processed).toBe(0)
    console.log('PASS unauthorized tick rejected, authorized route honored the saved 75% fee, second tick idle')
    expect(await db.one("select count(*) from notification_queue where kind='order_refund_notice'")).toBe('1')
    const queue = await import('@/lib/queue/outbox')
    const email = vi.fn().mockResolvedValue(undefined)
    await db.sql(`
      insert into notification_queue(kind,payload,dedupe_key,run_after)
      select k, '{}', 'separation-'||k, now()-interval '1 hour' from unnest(array['email','booking_refund','ticket_refund','commerce_order_refund','space-donation-refund','future_kind']) as k`)
    const drains = await Promise.all([processQueue({ email },10,'delivery'),processQueue({ email },10,'delivery')])
    expect(drains.map(d => d.done).sort()).toEqual([0,1])
    expect(email).toHaveBeenCalledTimes(1)
    expect(await db.one("select count(*) from notification_queue where dedupe_key like 'separation-%' and status='pending'")).toBe('5')
    await db.sql("update notification_queue set status='failed' where dedupe_key like 'separation-%'")
    expect((await queue.listDeadLettered()).map(row=>row.kind)).toEqual(['email'])
    expect((await queue.summarizeDeadLettered()).map(row=>row.kind)).toEqual(['email'])
    await expect(queue.requeueDeadLettered({kind:'booking_refund'})).rejects.toThrow('delivery')
    await expect(queue.discardDeadLettered({kind:'future_kind'})).rejects.toThrow('delivery')
    expect(await queue.requeueDeadLettered()).toBe(1)
    await db.sql("update notification_queue set status='failed' where kind='email'")
    expect(await queue.discardDeadLettered()).toBe(1)
    expect(await db.one("select count(*) from notification_queue where status='failed'")).toBe('5')
    expect(w.rest.refused).toEqual([])
    expect(w.rest.unsupported).toEqual([])
    expect([...w.rest.missing]).toEqual([])
    console.log('PASS rollback on queue outage, one cancellation, lost refund response, failed ledger, two workers, one debit and one stable reversal key')
  } finally {
    console.log('Fixture boundaries', JSON.stringify({errors:w.rest.errors, unsupported:w.rest.unsupported, missing:[...w.rest.missing]}))
    await w.close()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
},120000)
