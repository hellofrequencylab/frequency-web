// QUOTE TO ENTITLEMENT, THE WRITE HALF (Path B pricing answers 1, 4 and 7). Server-only.
//
// When a Space plan subscription settles, changes or ends, this records what it grants in the
// purchased-allowance ledger (`space_plan_allocations`, written only through the
// `apply_space_plan_allocation` function in 20270403010000_space_plan_allocations.sql).
//
// It runs from ONE place: routeSpaceSubscription (./space-subscriptions.ts), after the plan itself is
// reconciled and INSIDE that function's ordering and rollback guards. It adds no guard of its own to
// the webhook: an event the watermark calls stale never reaches this file, and a throw here rolls the
// watermark back exactly as a failed plan write does, so Stripe's retry runs the whole reconcile again.
//
// WHAT IS GRANTED IS RECOMPUTED, NEVER READ. The subscription carries only the compact SELECTION
// (metadata `plan_mix`, stamped by the gated checkout). The quantities come from the planner's own
// `quote` through allocationGrantsForPlan. No total, allowance or price from a browser is used.
//
// THE LIFECYCLE.
//   settled (active, trialing, past due)  the selection's rows become the Space's current allocation.
//   changed (a different selection)       the old rows are closed and the next version is written.
//   set to cancel at the end of the term  the rows carry the term end, and lapse then by themselves.
//   cancelled or expired                  the subscription's rows are closed.
//   not paid yet (incomplete)             nothing is written and nothing is closed.
// A lapse only stops GROWTH (answer 7). It deletes nothing: spaceAllowanceVerdict keeps everything a
// Space already made and refuses only the next new one.
//
// FAILURE DIRECTION. A subscription that carries a selection and cannot be recorded THROWS, so the
// webhook answers 500 and Stripe redelivers: a paid allowance must not be lost quietly. A subscription
// with no selection has nothing to grant, so a ledger that cannot be reached is logged and ignored and
// an ordinary plan subscription is never held up by this file.

import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  allocationGrantsForPlan,
  encodePlanSelection,
  planSelectionFromMetadata,
  type AllocationGrant,
} from '@/lib/pricing/allocation-plan'

/** The database function that owns every write to the ledger. */
const APPLY_SPACE_PLAN_ALLOCATION_RPC = 'apply_space_plan_allocation'

/** The reconciled payment state of the subscription, as ./space-subscriptions.ts computes it. Passed in
 *  rather than imported so this file and that one do not import each other. */
type AllocationPaymentState = 'pending' | 'active' | 'past_due' | 'canceled'

/** The Stripe event driving the write. `id` versions the ledger rows; `created` is unix seconds. */
interface AllocationEventRef {
  created?: number | null
  id?: string | null
}

type AllocationWriteStatus =
  /** Rows were closed and/or written. */
  | 'applied'
  /** The ledger already matched. */
  | 'unchanged'
  /** This event id already wrote or closed a row. */
  | 'replayed'
  /** Older than the newest change already recorded for the Space. */
  | 'stale'
  /** Nothing to do: no Space on the subscription, or it has not been paid for yet. */
  | 'skipped'
  /** The ledger could not be reached and the subscription carried no selection, so nothing was owed. */
  | 'unavailable'

interface AllocationWriteResult {
  status: AllocationWriteStatus
  written: number
  closed: number
}

/** Exactly what one event asks the ledger to hold. */
interface AllocationWriteArgs {
  spaceId: string
  subscriptionId: string
  eventId: string
  eventAtIso: string
  grants: AllocationGrant[]
  closeAtIso: string | null
  periodStartIso: string | null
  periodEndIso: string | null
  billingInterval: 'month' | 'year' | null
  planCode: string | null
  /** True when the subscription carried a readable selection (so a failed write must be retried). */
  hasSelection: boolean
}

type PeriodBearing = {
  current_period_start?: number | null
  current_period_end?: number | null
}

const isoFromUnix = (seconds: number | null | undefined): string | null =>
  typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null

/** The subscription's current billing period. Read from the subscription, then from its first item:
 *  newer Stripe API versions carry the period on the items only. PURE. */
function billingPeriod(sub: Stripe.Subscription): { start: number | null; end: number | null } {
  const top = sub as unknown as PeriodBearing
  const item = (sub.items?.data?.[0] ?? null) as unknown as PeriodBearing | null
  return {
    start: top.current_period_start ?? item?.current_period_start ?? null,
    end: top.current_period_end ?? item?.current_period_end ?? null,
  }
}

/**
 * What this subscription event asks the ledger to hold, or null when there is nothing to do. PURE.
 *
 * `nowMs` is used only when there is no event (the owner's own tab recording a just-completed
 * checkout) and the subscription has ended, to date the close.
 */
export function allocationWriteFor(
  sub: Stripe.Subscription,
  payment: AllocationPaymentState,
  event?: AllocationEventRef | null,
  nowMs: number = Date.now(),
): AllocationWriteArgs | null {
  const spaceId = (sub.metadata?.space_id ?? '').trim()
  if (!spaceId || !sub.id) return null
  // Not paid for yet. Granting would hand out an allowance before money moved, and closing would end
  // one on a state Stripe has not settled. The next event (active, or expired) decides.
  if (payment === 'pending') return null

  const ended = payment === 'canceled'
  const selection = planSelectionFromMetadata(sub.metadata as Record<string, unknown> | null)
  const grants = ended || !selection ? [] : allocationGrantsForPlan(selection)

  const eventAtSec =
    typeof event?.created === 'number' && Number.isFinite(event.created)
      ? event.created
      : ended
        ? Math.floor(nowMs / 1000)
        : sub.created
  const eventAtIso = isoFromUnix(eventAtSec) ?? new Date(nowMs).toISOString()
  // No event (the on-page settle): key the write by the subscription and the moment, so the webhook's
  // own event, which follows with the same selection, finds the ledger already right and writes nothing.
  const eventId = (event?.id ?? '').trim() || `sub:${sub.id}:${eventAtSec}`

  const period = billingPeriod(sub)
  // DUE TO END: a subscription set to cancel keeps its allowance to the end of the paid term and no
  // longer. Stripe names the moment in `cancel_at`; the period end is the fallback.
  const cancelAt = typeof sub.cancel_at === 'number' ? sub.cancel_at : null
  const closeAtSec = cancelAt ?? (sub.cancel_at_period_end ? period.end : null)

  const interval = sub.items?.data?.[0]?.price?.recurring?.interval
  const billingInterval: 'month' | 'year' | null =
    interval === 'year' ? 'year' : interval === 'month' ? 'month' : selection ? (selection.annual ? 'year' : 'month') : null

  return {
    spaceId,
    subscriptionId: sub.id,
    eventId,
    eventAtIso,
    grants,
    closeAtIso: ended ? null : isoFromUnix(closeAtSec),
    periodStartIso: isoFromUnix(period.start),
    periodEndIso: isoFromUnix(period.end),
    billingInterval,
    planCode: selection ? encodePlanSelection(selection) : null,
    hasSelection: selection !== null,
  }
}

type AllocationRpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }>
}

function asResult(data: unknown): AllocationWriteResult | null {
  if (!data || typeof data !== 'object') return null
  const row = data as { status?: unknown; written?: unknown; closed?: unknown }
  const status = row.status
  if (status !== 'applied' && status !== 'unchanged' && status !== 'replayed' && status !== 'stale') return null
  return { status, written: Number(row.written) || 0, closed: Number(row.closed) || 0 }
}

/** Send one write to the ledger. Throws on a failed or unreadable answer; the caller decides whether
 *  that failure is owed a retry. */
export async function applySpacePlanAllocation(args: AllocationWriteArgs): Promise<AllocationWriteResult> {
  const db = createAdminClient() as unknown as AllocationRpcClient
  const { data, error } = await db.rpc(APPLY_SPACE_PLAN_ALLOCATION_RPC, {
    _space_id: args.spaceId,
    _subscription_id: args.subscriptionId,
    _event_id: args.eventId,
    _event_at: args.eventAtIso,
    _rows: args.grants.map((g) => ({ feature_key: g.featureKey, quantity: g.quantity, source_kind: g.sourceKind })),
    _close_at: args.closeAtIso,
    _period_start: args.periodStartIso,
    _period_end: args.periodEndIso,
    _billing_interval: args.billingInterval,
    _plan_code: args.planCode,
  })
  if (error) throw new Error(`space plan allocation write failed: ${error.message ?? String(error)}`)
  const result = asResult(data)
  if (!result) throw new Error('space plan allocation write returned no result')
  return result
}

/**
 * Record what a Space plan subscription grants, from the event that changed it. Called by
 * routeSpaceSubscription for `kind: 'space_plan'`, after the plan reconcile.
 *
 * The write is bound to the space_id and the plan selection stamped in the subscription metadata at the
 * gated checkout.
 */
// authz-delegated: a Stripe-signed webhook event drives this (routeSpaceSubscription); the ledger write
// is scoped to the subscription's own space_id and nothing a browser sent is trusted.
export async function reconcileSpacePlanAllocation(
  sub: Stripe.Subscription,
  payment: AllocationPaymentState,
  event?: AllocationEventRef | null,
): Promise<AllocationWriteResult> {
  const args = allocationWriteFor(sub, payment, event)
  if (!args) return { status: 'skipped', written: 0, closed: 0 }
  try {
    return await applySpacePlanAllocation(args)
  } catch (err) {
    // A paid selection that could not be recorded is owed a retry. Anything else had nothing to grant.
    if (args.hasSelection) throw err
    console.warn('[space-plan-allocations] ledger unavailable for a subscription with no plan mix; nothing was owed:', {
      spaceId: args.spaceId,
      subscriptionId: args.subscriptionId,
      err,
    })
    return { status: 'unavailable', written: 0, closed: 0 }
  }
}
