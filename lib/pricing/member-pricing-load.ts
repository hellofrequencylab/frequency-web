import { createClient } from '@/lib/supabase/server'
import { loadCatalogConfig } from '@/lib/pricing/catalog-config'
import { getPricingValues, billingLive, memberTierSellable } from '@/lib/pricing/settings'
import { resolvedNetworkRate } from '@/lib/billing/fees'
import { spaceBillingInterval, spaceLoadoutSellable, spaceStripeSubscriptionId } from '@/lib/billing/space-plan-checkout'
import { getSpaceVerification } from '@/lib/spaces/nonprofit-verification'
import { asSpacePlan } from '@/lib/pricing/plans'
import { founderSeatsTaken } from '@/lib/billing/founder-seats'
import { founderSeatsLeft } from '@/lib/billing/founding-year'
import {
  buildPricingBox,
  type PricingBoxData,
  type PricingPersonalContext,
  type PricingSpaceContext,
} from '@/lib/pricing/member-pricing'

// THE MEMBER PRICING BOX, its server loader. It resolves the only IO the box needs (the Crew amounts, the
// trial length, the operator's network fee, which plans sell) and hands plain data to the client box, so the
// client never computes a price. Every read fails safe: a failure shows the catalog prices and disables the
// buy buttons rather than quoting a number the checkout would not take.

/** The catalog half of the box: prices, copy, the comparison and the Crew amounts. */
export async function loadPricingBoxData(): Promise<PricingBoxData> {
  const [catalog, values, takeRate, seatsTaken] = await Promise.all([
    loadCatalogConfig(),
    getPricingValues(),
    resolvedNetworkRate(),
    founderSeatsTaken(),
  ])
  return buildPricingBox({
    crew: catalog.pwyw,
    trialDays: values.trial.days,
    takeRate,
    founderSeatsLeft: seatsTaken === null ? null : founderSeatsLeft(seatsTaken),
  })
}

/** Which Space plans sell right now. */
export async function loadSellable(): Promise<PricingSpaceContext['sellable']> {
  const [business, collective, network, nonprofit, nonprofit_collective] = await Promise.all([
    spaceLoadoutSellable('business'),
    spaceLoadoutSellable('collective'),
    spaceLoadoutSellable('network'),
    spaceLoadoutSellable('nonprofit'),
    spaceLoadoutSellable('nonprofit_collective'),
  ])
  return { business, collective, network, nonprofit, nonprofit_collective }
}

/** The viewer's personal tier and whether Crew is on sale. */
export async function loadPersonalContext(membershipTier: string | null | undefined): Promise<PricingPersonalContext> {
  const [crewSellable, live] = await Promise.all([memberTierSellable('crew'), billingLive()])
  return {
    tier: (membershipTier ?? 'free') !== 'free' ? 'crew' : 'member',
    crewSellable,
    betaOpen: !live,
  }
}

/** The first Space a member owns, as the box's buying context, or null when they own none. */
export async function loadOwnedSpaceContext(profileId: string): Promise<PricingSpaceContext | null> {
  const db = await createClient()
  const { data } = (await db
    .from('spaces')
    .select('id, slug, name, plan')
    .eq('owner_profile_id', profileId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()) as { data: { id: string; slug: string; name: string; plan: string | null } | null }
  if (!data) return null
  const [verification, sellable, billing, interval] = await Promise.all([
    getSpaceVerification(data.id),
    loadSellable(),
    // LIVE-3250: whether the Space bills through a Stripe subscription, and on which interval (LIVE-3251).
    spaceStripeSubscriptionId(data.id),
    spaceBillingInterval(data.id),
  ])
  const plan = asSpacePlan(data.plan)
  return {
    slug: data.slug,
    name: data.name,
    plan,
    canBuy: true,
    // Paying means a Stripe subscription: a comped or cash plan may still buy a bigger one (LIVE-3250).
    paid: plan !== 'free' && Boolean(billing),
    interval: billing ? interval : null,
    verified: verification?.status === 'verified',
    inherited: false,
    sellable,
  }
}
