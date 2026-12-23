import { randomUUID } from 'node:crypto'
import type Stripe from 'stripe'
import { stripe } from '@/lib/billing/stripe'
import { getCallerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { isChapterParentPlan, isNetworkPlan } from './member-spaces'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import { billingLive } from '@/lib/pricing/settings'
import { resolveStripePriceId } from '@/lib/billing/pricing-prices'
import { catalogPriceKey, type BillingInterval, type CatalogItemKey } from '@/lib/billing/pricing-keys'
import { reconciledItemsFromSubscription } from '@/lib/billing/space-subscription-items'
import { reconcileSpacePlanSubscription } from '@/lib/billing/space-subscriptions'
import { getSpaceVerification } from '@/lib/spaces/nonprofit-verification'
import { ok, fail, type ActionResult } from '@/lib/action-result'

/** The per-unit item a parent Space buys past what its plan includes: a Collective's extra member
 *  Spaces (collective_space, three included) or a Network's extra chapters (network_chapter, three
 *  included, SCAN-1008, repriced 2026-10-20). `maxQuantity` is null when the plan has no self-serve ceiling; a Network
 *  stops at NETWORK_PLAN.maxChapters and past that is a quote. */
type ExtraItemKey = 'collective_space' | 'network_chapter'
export interface ExtraSpaceQuote {
  quantity: number; minQuantity: number; maxQuantity: number | null; included: number; itemKey: ExtraItemKey
  priceId: string; unitCents: number; interval: BillingInterval
}
const BASE_ITEM_KEYS = ['collective', 'nonprofit_collective', 'network']
const INCLUDED_MEMBER_SPACES = 3
function extraItemFor(plan: string): { itemKey: ExtraItemKey; included: number; maxQuantity: number | null } {
  return isNetworkPlan(plan)
    ? { itemKey: 'network_chapter', included: NETWORK_PLAN.includedChapters, maxQuantity: NETWORK_PLAN.maxChapters - NETWORK_PLAN.includedChapters }
    : { itemKey: 'collective_space', included: INCLUDED_MEMBER_SPACES, maxQuantity: null }
}
interface OwnedCollective { owner_profile_id: string; stripe_subscription_id: string | null; plan: string; status: string; type: string; feature_roles?: unknown; entitlements?: unknown }

/** `ownerGated: false` skips only the "caller is the owner" test. For server code that has already authorized the
 *  caller another way, such as a client deleting the website a Network pays for. */
export async function ownedSubscription(spaceId: string, { ownerGated = true }: { ownerGated?: boolean } = {}): Promise<{ sub: Stripe.Subscription; ownerId: string; plan: string } | null> {
  const caller = await getCallerProfile()
  if (!caller || !stripe || !(await billingLive())) return null
  const result = await createAdminClient().from('spaces')
    .select('owner_profile_id, stripe_subscription_id, plan, status, type, feature_roles, entitlements').eq('id', spaceId).maybeSingle()
  const row = result.data as unknown as OwnedCollective | null
  if (result.error || !row || (ownerGated && row.owner_profile_id !== caller.id) || !isChapterParentPlan(row.plan)
    || row.status !== 'active' || row.type === 'root'
    || !spaceFunctionAccess({ ownerProfileId: row.owner_profile_id, featureRoles: row.feature_roles, entitlements: row.entitlements }, 'billing', 'admin')
    || !row.stripe_subscription_id) return null
  const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id, {}, { timeout: 20000, maxNetworkRetries: 0 })
  if (sub.metadata.space_id !== spaceId || sub.metadata.kind !== 'space_plan'
    || !['active', 'trialing', 'past_due'].includes(sub.status)) return null
  const base = reconciledItemsFromSubscription(sub).filter(i => BASE_ITEM_KEYS.includes(i.itemKey))
  if (base.length !== 1) return null
  return { sub, ownerId: caller.id, plan: row.plan }
}

/** Does the subscription carry the Network package coupon? Read defensively (a payload may hold the coupon
 *  as an id or an expanded object, and the singular `discount` or the `discounts` list). PURE. */
function carriesPackageCoupon(sub: unknown): boolean {
  const ids: string[] = [NETWORK_PLAN.couponPackage, NETWORK_PLAN.couponNonprofitPackage]
  const raw = sub as { discount?: unknown; discounts?: unknown }
  const entries = [...(Array.isArray(raw.discounts) ? raw.discounts : []), raw.discount]
  return entries.some(e => {
    const coupon = (e as { coupon?: unknown } | null)?.coupon
    const id = typeof coupon === 'string' ? coupon : (coupon as { id?: unknown } | null)?.id
    return typeof id === 'string' && ids.includes(id)
  })
}

async function quoteFor(sub: Stripe.Subscription, spaceId: string, plan: string): Promise<ExtraSpaceQuote | null> {
  if (!stripe) return null
  const { itemKey, included, maxQuantity } = extraItemFor(plan)
  const items = reconciledItemsFromSubscription(sub)
  const base = items.find(i => BASE_ITEM_KEYS.includes(i.itemKey))!
  const extras = items.filter(i => i.itemKey === itemKey)
  if (extras.length > 1 || (extras[0] && extras[0].interval !== base.interval)) return null
  const current = extras[0]
  // A verified non profit Network buys its chapters at the non profit price (its own catalog item and
  // Stripe price); the reconciled item key stays `network_chapter` for both.
  const priceItem: CatalogItemKey = itemKey === 'network_chapter'
    && (await getSpaceVerification(spaceId).catch(() => null))?.status === 'verified' ? 'nonprofit_network_chapter' : itemKey
  const priceId = current?.lockedPriceId ?? await resolveStripePriceId(catalogPriceKey(priceItem, base.interval, false))
  if (!priceId) return null
  const price = await stripe.prices.retrieve(priceId, {}, { timeout: 20000, maxNetworkRetries: 0 })
  if (!current && price.active !== true) return null
  const key = price.metadata.frequency_pricing_key
  if (price.currency !== 'usd' || price.unit_amount === null || price.unit_amount < 0
    || price.recurring?.interval !== base.interval || ![catalogPriceKey(priceItem, base.interval, false), catalogPriceKey(priceItem, base.interval, true), catalogPriceKey(itemKey, base.interval, false), catalogPriceKey(itemKey, base.interval, true)].includes(key)) return null
  const count = await createAdminClient().from('spaces').select('id', { count: 'exact', head: true }).eq('parent_id', spaceId)
  if (count.error || count.count === null) return null
  // The package is ten chapters, pay for eight: its coupon is a fixed two chapters off, so a package
  // holder keeps the package's seven paid chapters (the discount cannot outlive them).
  const packageFloor = itemKey === 'network_chapter' && carriesPackageCoupon(sub) ? NETWORK_PLAN.packageChapters - included : 0
  return { quantity: current?.quantity ?? 0, minQuantity: Math.max(packageFloor, count.count - included, 0), maxQuantity, included, itemKey, priceId,
    unitCents: price.unit_amount, interval: base.interval }
}

/** Exact live/locked price, not a duplicated catalog guess. Missing Stripe prices produce no CTA. */
export async function loadExtraSpaceQuote(spaceId: string): Promise<ExtraSpaceQuote | null> {
  try { const owned = await ownedSubscription(spaceId); return owned ? await quoteFor(owned.sub, spaceId, owned.plan) : null }
  catch { return null }
}

/** Only the plan's extra item (collective_space, or network_chapter for a Network) changes. Reservation
 *  serializes this and attach-capacity reads. */
export async function updateExtraCollectiveSpaces(spaceId: string, target: number, expectedPriceId: string, expectedUnitCents: number): Promise<ActionResult> {
  if (!Number.isSafeInteger(target) || target < 0 || target > 2147483642) return fail('Choose a valid number of extra Spaces.')
  let token: string | null = null
  let mutated = false
  const db = createAdminClient()
  try {
    const owned = await ownedSubscription(spaceId)
    if (!owned || !stripe) return fail('You must own an active, subscribed Collective or Network to change what it includes.')
    const quote = await quoteFor(owned.sub, spaceId, owned.plan)
    if (!quote) return fail('Extra-Space pricing is not available yet. Try again once billing is ready.')
    if (quote.priceId !== expectedPriceId || quote.unitCents !== expectedUnitCents) return fail('Pricing changed. Refresh this page before saving.')
    if (target < quote.minQuantity) return fail(quote.itemKey === 'network_chapter' ? 'Detach chapters before reducing the number you pay for.' : 'Detach member Spaces before reducing the number you pay for.')
    if (quote.maxQuantity !== null && target > quote.maxQuantity) return fail(`A Network past ${quote.included + quote.maxQuantity} chapters is a quote. Talk to us.`)
    if (target === quote.quantity) return ok()
    token = randomUUID()
    const reservation = (await db.rpc('begin_collective_space_change' as never,
      { p_parent_id: spaceId, p_owner_id: owned.ownerId, p_target: target, p_token: token } as never)) as unknown as { error: unknown; data: boolean | null }
    if (reservation.error) return fail('Could not reserve this change. Check your attached Spaces and try again.')
    if (reservation.data !== true) return fail('Another billing change is in progress. Try again shortly.')
    // A concurrent completed change may have landed between the first quote and reservation.
    const fresh = await ownedSubscription(spaceId)
    if (!fresh) return fail('Your subscription changed. Refresh before saving.')
    const freshQuote = await quoteFor(fresh.sub, spaceId, fresh.plan)
    if (!freshQuote || freshQuote.priceId !== expectedPriceId || freshQuote.unitCents !== expectedUnitCents) return fail('Pricing changed. Refresh before saving.')
    if (target === freshQuote.quantity) return ok()
    const current = reconciledItemsFromSubscription(fresh.sub).find(i => i.itemKey === quote.itemKey)
    const item = current?.stripeSubscriptionItemId
      ? target === 0 ? { id: current.stripeSubscriptionItemId, deleted: true } : { id: current.stripeSubscriptionItemId, quantity: target }
      : { price: quote.priceId, quantity: target }
    mutated = true // A network failure can leave the outcome uncertain; retain the reservation.
    const updated = await stripe.subscriptions.update(fresh.sub.id, {
      items: [item], proration_behavior: 'create_prorations', payment_behavior: 'error_if_incomplete',
    }, { idempotencyKey: token, timeout: 20000, maxNetworkRetries: 0 })
    await reconcileSpacePlanSubscription(updated)
    const settled = await db.from('space_subscription_items').select('quantity, status')
      .eq('space_id', spaceId).eq('item_key', quote.itemKey).maybeSingle()
    const actual = settled.data && ['active', 'trialing', 'past_due'].includes(settled.data.status) ? settled.data.quantity : 0
    if (settled.error || actual !== target) return fail('Your billing change is saved and capacity is still syncing. Refresh shortly.')
    await db.rpc('finish_collective_space_change' as never, { p_parent_id: spaceId, p_token: token } as never)
    token = null
    return ok()
  } catch { return fail('Could not update extra Spaces. Refresh before trying again.') }
  finally {
    // On uncertain reconciliation retain the restrictive reservation until its bounded expiry.
    if (token && !mutated) await db.rpc('finish_collective_space_change' as never, { p_parent_id: spaceId, p_token: token } as never)
  }
}
