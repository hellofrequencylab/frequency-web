// OWN THIS THEME! (LIVE-4202, owner 2026-12-16: "a one time impulse promo. Own This Theme! Promote it as be the first and
// only user with this theme. Once it's claimed, it cannot be used or purchased", and "The theme buyout upgrade should be a
// one button upsell"). The server half of the $997 buyout: is a theme on offer, start the on-page checkout, settle it.
// Design: docs/THEME-EXCLUSIVES.md. The record is public.theme_exclusives (LIVE-4200); lib/theme/exclusives.ts reads it.
//
// THE MONEY: a platform charge on Frequency's own Stripe account (no Connect transfer), one time, $997, priced in code
// with price_data like every other one-off door (docs/CHECKOUT.md section 9). Refunds are an operator action (LIVE-4203).
//
// OFF BY DEFAULT. Nothing sells unless themeExclusivesOpen(): THEME_EXCLUSIVES_ENABLED, billing live and Stripe keys.
//
// ONE BUYER. The partial unique index theme_exclusives_one_live_idx allows one held or sold row per theme, so two buyers
// racing for the same theme get one hold and one refusal. A hold lapses after HOLD_MINUTES; the session lapses first, so
// nobody can pay against a hold that is gone. If a payment still lands on a lapsed hold, the settle takes the theme when
// it is free and refunds in full under a fixed key when another buyer got there first.
//
// authz-delegated: every caller authorizes first. The checkout creator runs only behind the Space editor gate in
// lib/theme/exclusive-sale-actions.ts; the settle and abandon paths are keyed on a Checkout Session that Stripe itself
// reports as a paid (or expired) `theme_exclusive`, the same authority the webhook uses.
import 'server-only'
import type Stripe from 'stripe'
import { revalidatePath } from 'next/cache'
import { stripe, appUrl } from '@/lib/billing/stripe'
import { checkoutReturnFields, resolveCheckoutSession, type CheckoutUi } from '@/lib/billing/checkout-ui'
import { receiptEmailFor } from '@/lib/billing/receipt-address'
import { envFlag } from '@/lib/env/string'
import { createAdminClient } from '@/lib/supabase/admin'
import { SITE_THEMES } from '@/lib/theme/site-style'
import { themePagePath } from '@/lib/themes/library'

const KIND = 'theme_exclusive'
const TABLE = 'theme_exclusives'
const START_FAILED = 'Could not start checkout for this theme. Try again.'

/** The one price (owner card 2026-12-16: "$997 (recommended)"). */
const THEME_EXCLUSIVE_PRICE_CENTS = 99700
/** How long a started checkout keeps the theme for its buyer. Stripe's shortest session is 30 minutes. */
const HOLD_MINUTES = 32
const SESSION_MINUTES = 31

/** The themes on offer. Owner 2026-12-16: "Bold: Not for Sale (Hearts on Fire parent)"; 22:05Z "None of the program sites can be
 *  for sale, but people can use a version of them"; 22:06Z "go" on the list Cyber Witch, Temple and Travel; 22:06:37Z "Honey can be for
 *  sale". Network is off (The Group wears the kit). Craftsman joined when it was offered (owner 2026-12-16: "For Sale: Craftsman",
 *  LIVE-4332). Boutique joined when it was offered (owner 2026-12-16: "For Sale: Craftsman Boutique", LIVE-4374). Every other theme stays free to use. */
const SELLABLE_THEMES: readonly string[] = ['boutique', 'craftsman', 'cyberwitch', 'free-human', 'temple-kit', 'travel']

/** Spaces that wear a sellable theme without counting as its user (owner 2026-12-16 22:01Z: "Royal temple doesn't count as
 *  using it for now"; Longtable Trips is the Travel demo). */
const WEARERS_THAT_DO_NOT_COUNT: Readonly<Record<string, readonly string[]>> = {
  travel: ['longtabletrips'],
  'temple-kit': ['royaltemple'],
  // Free Human Movement (Frequency's own site) keeps Honey after a sale and does not block one: the owner put Honey on sale
  // (2026-12-16 22:06Z) while it wears it, the same call as Royal Temple.
  'free-human': ['freehumanmovement'],
}

/** Travel's only wearer is Frequency's own demo; on a Travel sale it moves to New World (owner card 2026-12-16). */
const TRAVEL_DEMO_SLUG = 'longtabletrips'

/** May anyone buy a theme right now? */
async function themeExclusivesOpen(): Promise<boolean> {
  if (!envFlag('THEME_EXCLUSIVES_ENABLED') || !stripe) return false
  const { billingLive } = await import('@/lib/pricing/settings')
  return billingLive()
}

type Offer = { sellable: true } | { sellable: false; reason: 'closed' | 'not_for_sale' | 'worn' | 'claimed' | 'unreadable' }

/** Is `themeId` on offer to `spaceId`? Not when the sale is closed, the theme is not one of the five, another Space wears it
 *  ("if nobody is using the theme yet", owner 2026-12-16), or another buyer holds or owns it. Every read failure refuses. */
export async function themeOffer(spaceId: string, themeId: string): Promise<Offer> {
  if (!(await themeExclusivesOpen())) return { sellable: false, reason: 'closed' }
  if (!SELLABLE_THEMES.includes(themeId)) return { sellable: false, reason: 'not_for_sale' }
  const db = createAdminClient()
  // A hold whose time ran out is let go first, so an abandoned checkout never keeps a theme off sale.
  await db.from(TABLE).update({ status: 'expired', updated_at: new Date().toISOString() }).eq('theme_id', themeId).eq('status', 'held').lt('held_until', new Date().toISOString())
  const [{ data: live, error: liveErr }, { data: wearers, error: wornErr }] = await Promise.all([
    db.from(TABLE).select('space_id, status').eq('theme_id', themeId).in('status', ['held', 'sold']),
    db.from('spaces').select('id, slug').filter('preferences->siteStyle->>theme', 'eq', themeId).neq('id', spaceId).limit(5),
  ])
  if (liveErr || wornErr) return { sellable: false, reason: 'unreadable' }
  if ((live ?? []).length) return { sellable: false, reason: 'claimed' }
  const others = (wearers ?? []).filter((s) => !(WEARERS_THAT_DO_NOT_COUNT[themeId] ?? []).includes(s.slug))
  if (others.length) return { sellable: false, reason: 'worn' }
  return { sellable: true }
}

interface ThemeExclusiveCheckout {
  url?: string
  clientSecret?: string
  sessionId?: string
  error?: string
}

/** Hold `themeId` for `spaceId` and start its $997 checkout. The caller has authorized an editor of `spaceId`. */
export async function createThemeExclusiveCheckout(opts: { spaceId: string; themeId: string; ui?: CheckoutUi }): Promise<ThemeExclusiveCheckout> {
  if (!stripe) return { error: 'Owning a theme is coming soon.' }
  const ui: CheckoutUi = opts.ui === 'elements' ? 'elements' : 'hosted'
  const offer = await themeOffer(opts.spaceId, opts.themeId)
  if (!offer.sellable) {
    if (offer.reason === 'closed') return { error: 'Owning a theme is coming soon.' }
    if (offer.reason === 'unreadable') return { error: START_FAILED }
    return { error: 'This theme is not available to own.' }
  }
  const db = createAdminClient()
  const { data: space, error: spaceErr } = await db.from('spaces').select('id, slug, owner_profile_id').eq('id', opts.spaceId).maybeSingle()
  if (spaceErr || !space) return { error: START_FAILED }
  const label = SITE_THEMES.find((t) => t.id === opts.themeId)?.label ?? opts.themeId

  // THE HOLD. The unique index lets one live row per theme exist, so a second buyer is refused here, before Stripe.
  const now = Date.now()
  const { data: held, error: holdErr } = await db
    .from(TABLE)
    .insert({ theme_id: opts.themeId, space_id: space.id, buyer_profile_id: space.owner_profile_id, status: 'held', amount_cents: THEME_EXCLUSIVE_PRICE_CENTS, currency: 'usd', held_until: new Date(now + HOLD_MINUTES * 60_000).toISOString() })
    .select('id')
    .single()
  if (holdErr || !held) return { error: holdErr?.code === '23505' ? 'Someone is buying this theme right now. Try again in half an hour.' : START_FAILED }

  try {
    const metadata = { kind: KIND, exclusive_id: held.id, theme_id: opts.themeId, space_id: space.id }
    const receiptEmail = await receiptEmailFor(space.owner_profile_id)
    const back = `${appUrl()}/spaces/${space.slug ?? space.id}`
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: THEME_EXCLUSIVE_PRICE_CENTS, product_data: { name: `${label} theme, yours alone`, description: 'The first and only Space with this theme. It leaves the library for everyone else.' } } }],
      metadata,
      client_reference_id: space.id,
      expires_at: Math.floor(now / 1000) + SESSION_MINUTES * 60,
      payment_intent_data: { metadata, ...(receiptEmail ? { receipt_email: receiptEmail } : {}) },
      ...(receiptEmail ? { customer_email: receiptEmail } : {}),
      ...checkoutReturnFields(ui, { successUrl: `${back}?theme=owned&session_id={CHECKOUT_SESSION_ID}`, cancelUrl: back }),
    })
    const { error: linkErr } = await db.from(TABLE).update({ stripe_checkout_session_id: session.id, updated_at: new Date().toISOString() }).eq('id', held.id)
    if (linkErr) {
      // A payable session with no row behind it would take the money and record nothing. Expire it and free the theme.
      console.error('[theme-exclusive] could not link the session to its hold', linkErr.message)
      await stripe.checkout.sessions.expire(session.id).catch(() => null)
      await release(held.id)
      return { error: START_FAILED }
    }
    const handed = resolveCheckoutSession(session, ui, 'theme-exclusive')
    return handed.error ? { error: START_FAILED } : handed
  } catch (err) {
    console.error('[theme-exclusive] checkout failed', err instanceof Error ? err.message : String(err))
    await release(held.id)
    return { error: START_FAILED }
  }
}

async function release(id: string): Promise<void> {
  await createAdminClient().from(TABLE).update({ status: 'expired', updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'held')
}

async function refundLateBuyer(paymentIntentId: string | null, exclusiveId: string): Promise<boolean> {
  if (!stripe || !paymentIntentId) return false
  try {
    await stripe.refunds.create({ payment_intent: paymentIntentId, metadata: { theme_exclusive_id: exclusiveId } }, { idempotencyKey: `theme-exclusive-refund:${exclusiveId}` })
    return true
  } catch (err) {
    console.error('[theme-exclusive] refund failed', { exclusiveId, message: err instanceof Error ? err.message : '' })
    return false
  }
}

/** After a sale: the theme leaves every public list now, not at the next hourly refresh, and Travel's demo moves. */
async function afterSale(themeId: string): Promise<void> {
  for (const path of ['/themes', themePagePath(themeId), '/sitemap.xml']) {
    try {
      revalidatePath(path)
    } catch {
      // Outside a request (a script, a test) there is nothing to revalidate; the pages refresh within the hour.
    }
  }
  if (themeId !== 'travel') return
  const { data: demo } = await createAdminClient().from('spaces').select('id').eq('slug', TRAVEL_DEMO_SLUG).maybeSingle()
  if (!demo) return
  const { applyMegaTheme } = await import('@/lib/theme/apply-mega-theme')
  const moved = await applyMegaTheme(demo.id, 'new-world')
  if (!moved.ok) console.error('[theme-exclusive] Travel sold but the demo could not move to New World', moved.error)
}

/** Settle a paid `theme_exclusive` session once: the hold becomes the sale. Returns the theme's status, or null when the
 *  session is not a paid theme sale or another delivery already settled it. */
export async function recordThemeExclusiveFromSession(session: Stripe.Checkout.Session): Promise<'sold' | 'refunded' | null> {
  if (session.metadata?.kind !== KIND) return null
  if (session.payment_status !== 'paid') return null
  const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null
  const db = createAdminClient()
  const at = new Date().toISOString()

  // THE CLAIM. One conditional update; only the delivery that flips the row gets it back. A hold that lapsed while the buyer
  // paid is still theirs when nobody else took the theme: the unique index refuses the flip when someone did.
  const { data: claimed, error } = await db
    .from(TABLE)
    .update({ status: 'sold', sold_at: at, stripe_payment_intent_id: paymentIntentId, updated_at: at })
    .eq('stripe_checkout_session_id', session.id)
    .in('status', ['held', 'expired'])
    .select('id, theme_id')
  if (error?.code === '23505') {
    const { data: row } = await db.from(TABLE).select('id').eq('stripe_checkout_session_id', session.id).maybeSingle()
    if (!row) return null
    const refunded = await refundLateBuyer(paymentIntentId, row.id)
    if (refunded) await db.from(TABLE).update({ status: 'refunded', sold_at: at, refunded_at: at, stripe_payment_intent_id: paymentIntentId, refund_note: 'Another Space bought this theme first.', updated_at: at }).eq('id', row.id)
    else console.error(`[theme-exclusive] paid after another sale and the refund failed; refund by hand (session=${session.id})`)
    return refunded ? 'refunded' : null
  }
  // A paid session the database refused to claim must not be acked: throwing makes Stripe redeliver.
  if (error) throw new Error(`[theme-exclusive] claim failed (session=${session.id}): ${error.message}`)
  const row = (claimed ?? [])[0]
  if (!row) return null
  await afterSale(row.theme_id)
  return 'sold'
}

/** Webhook-independent settle, for the on-page form's success handler. */
export async function recordThemeExclusiveFromSessionId(sessionId: string): Promise<'sold' | 'refunded' | null> {
  if (!stripe) return null
  let session: Stripe.Checkout.Session
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId)
  } catch {
    return null
  }
  if (session.metadata?.kind !== KIND || session.payment_status !== 'paid') return null
  return recordThemeExclusiveFromSession(session)
}

/** Let the theme go when its checkout expired or its delayed payment failed (held -> expired only). */
export async function abandonThemeExclusiveFromSession(session: Stripe.Checkout.Session): Promise<void> {
  if (session.metadata?.kind !== KIND) return
  await createAdminClient().from(TABLE).update({ status: 'expired', updated_at: new Date().toISOString() }).eq('stripe_checkout_session_id', session.id).eq('status', 'held')
}
