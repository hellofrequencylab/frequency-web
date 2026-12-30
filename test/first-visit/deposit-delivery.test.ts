import { randomUUID } from 'node:crypto'
import { it, expect, vi } from 'vitest'
import Stripe from 'stripe'
import { openWorld, FIXTURE_ENV } from './pg/world'

// Only local signature verification. The SDK has no working key or network transport.
const secret = vi.hoisted(() => 'whsec_fixture_only')
vi.mock('@/lib/billing/stripe', async () => {
  const { default: SDK } = await vi.importActual<typeof import('stripe')>('stripe')
  return {
    stripe: { webhooks: new SDK('sk_test_fixture_only').webhooks },
    STRIPE_WEBHOOK_SECRETS: [secret],
    tierForPrice: () => undefined,
  }
})

it.runIf(Boolean(process.env.PGFIX_DIR))(
  'recovers one hold when signed expiry delivery fails between order and booking, with replay and paid controls',
  async () => {
    for (const [key, value] of Object.entries(FIXTURE_ENV)) vi.stubEnv(key, value)
    const w = await openWorld()
    try {
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => w.network.fetch(input, init))
      const { POST } = await import('@/app/api/webhooks/stripe/route')
      const actor = await w.person('local-booker')
      const space = await w.space('local-seller', await w.person('local-host'))
      const pending = randomUUID(),
        paid = randomUUID()
      await w.db.sql(`
      create table stripe_webhook_events(event_id text primary key,type text);
      grant insert,select,delete on stripe_webhook_events to service_role;
      alter table commerce_orders add column stripe_checkout_session_id text,
        add column owner_space_id uuid, add column metadata jsonb default '{}'::jsonb;
      insert into commerce_orders(id,status,stripe_checkout_session_id)
        values ('${pending}','pending','cs_expiring'),('${paid}','paid','cs_paid');
      insert into space_bookings (space_id,member_profile_id,order_id,status,starts_at,ends_at)
        values ('${space}','${actor.id}','${pending}','pending',now()+interval '1 day',now()+interval '25 hours'),
               ('${space}','${actor.id}','${paid}','confirmed',now()+interval '2 days',now()+interval '49 hours');
      create function reject_release_fixture() returns trigger language plpgsql as $$
        begin raise exception 'Test interrupted release'; end; $$;
      create trigger interrupt before update of status on space_bookings for each row execute function reject_release_fixture();
    `)
      const status = () =>
        w.db.sql(
          'select o.status,b.status from commerce_orders o join space_bookings b on b.order_id=o.id order by o.stripe_checkout_session_id',
        )
      const send = (session: string, event: string, signed = true, type = 'checkout.session.expired') => {
        const payload = JSON.stringify({
          id: event,
          object: 'event',
          type,
          created: Math.floor(Date.now() / 1000),
          livemode: false,
          data: {
            object: {
              object: 'checkout.session',
              id: session,
              payment_status: 'unpaid',
              status: 'expired',
              metadata: { kind: 'commerce_order' },
            },
          },
        })
        const header = new Stripe('sk_test_fixture_only').webhooks.generateTestHeaderString({
          payload,
          secret: signed ? secret : 'whsec_other_fixture',
        })
        return POST(
          new Request('https://fixture.example.test/api/webhooks/stripe', {
            method: 'POST',
            body: payload,
            headers: { 'stripe-signature': header },
          }),
        )
      }
      const original = [
        ['pending', 'pending'],
        ['paid', 'confirmed'],
      ]
      expect((await send('cs_expiring', 'evt_expiry', false)).status).toBe(400)
      expect(await status()).toEqual(original)
      expect((await send('cs_expiring', 'evt_expiry')).status).toBe(500)
      expect(await status()).toEqual([
        ['cancelled', 'pending'],
        ['paid', 'confirmed'],
      ])
      expect(await w.db.one('select count(*) from stripe_webhook_events')).toBe('0')
      await w.db.sql('drop trigger interrupt on space_bookings')
      expect((await send('cs_expiring', 'evt_expiry')).status).toBe(200)
      expect(await status()).toEqual([
        ['cancelled', 'cancelled'],
        ['paid', 'confirmed'],
      ])
      expect(await (await send('cs_expiring', 'evt_expiry')).json()).toMatchObject({ duplicate: true })
      expect((await send('cs_paid', 'evt_late', true, 'checkout.session.async_payment_failed')).status).toBe(200)
      expect(await status()).toEqual([
        ['cancelled', 'cancelled'],
        ['paid', 'confirmed'],
      ])
      expect(await w.db.one('select count(*) from stripe_webhook_events')).toBe('2')
      expect(w.rest.refused).toEqual([])
      expect(w.rest.unsupported).toEqual([])
      expect([...w.rest.missing]).toEqual([])
      console.log(
        'PASS invalid signature denied, interrupted release retried, duplicate acknowledged and paid control preserved',
      )
    } finally {
      await w.close()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  },
  120000,
)
