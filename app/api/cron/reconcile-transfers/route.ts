// LIVE-622 budget (ADR-1252): 100 orders or rows per pass per invocation; a row that lands flips out of the queue and one that fails is re-stamped, so the tail resumes by itself.
// The clock is CRON_TIME_BUDGET_MS from lib/cron/budget.ts; app/api/cron/budget.test.ts checks the
// declaration is applied, not merely written down.
/**
 * Transfer reconciler (LIVE-622, ADR-1614). A split order pays each seller by a Stripe transfer
 * created at settle, and any one of them can fail on its own. Every half hour this goes back for
 * them: a paid split order the settle never planned is planned, every planned or failed transfer
 * under the attempt ceiling is retried under its original idempotency key, and every transfer over
 * the ceiling is logged as stuck, one line each (lib/commerce/transfers.ts reconcileTransfers).
 * Then the refund side (LIVE-623, ADR-1615): every transfer a split refund still owes back is
 * reversed again, and every one over the same ceiling is logged as stuck
 * (lib/commerce/split-refund.ts reconcileSplitReversals).
 * Then the lost chargebacks a single seller still owes back (LIVE-4671, lib/commerce/dispute-reversal.ts).
 * Then the sales side (LIVE-2564): a ticket, donation or order paid in Stripe but still pending here
 * is settled (lib/billing/sales-reconcile.ts reconcilePendingSales), 25 sessions per kind.
 * Then the start-up split (LIVE-3870, lib/billing/startup-split.ts): each counted payment is brought to
 * its 50/50 target for Daniel and Emily, a dry run unless STARTUP_SPLIT_LIVE.
 * Then the missed ticket refunds (LIVE-4623): a paid ticket on a cancelled event with no refund queued gets one.
 * Then the match for orders paid on a Space's own gateway (LIVE-4994, lib/commerce/providers/nightly-match.ts):
 * unfinished settlements, unanswered card claims, unread refunds, cut-short unwinds and oversold sales.
 * Then the health-line finder's fee invoice (LIVE-4986, lib/commerce/providers/finder-invoice.ts): last
 * month's unbilled card and Bitcoin fees per Space on one Stripe invoice. Off until HEALTH_LINE_FEE_INVOICES_ENABLED.
 * Idempotent and bounded; safe to run at any time. Requires CRON_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { reconcileTransfers } from '@/lib/commerce/transfers'
import { reconcileSplitReversals } from '@/lib/commerce/split-refund'
import { reconcileDisputeReversals } from '@/lib/commerce/checkout'
import { huntsRepairPass } from '@/lib/hunts/commerce-webhook'
import { huntsSponsorPass } from '@/lib/hunts/sponsor-settlement'
import { reconcilePendingSales } from '@/lib/billing/sales-reconcile'
import { reconcilePartnerSplits } from '@/lib/billing/partner-split'
import { reconcileStartupSplit } from '@/lib/billing/startup-split'
import { queueMissingTicketRefunds } from '@/lib/events/cancellation'
import { reconcileOffStripeOrders } from '@/lib/commerce/providers/nightly-match'
import { invoiceHealthLineFees } from '@/lib/commerce/providers/finder-invoice'
import { log, briefError } from '@/lib/log'

export const dynamic = 'force-dynamic'

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  try {
    const budget = cronBudget(100)
    const result = await reconcileTransfers({ limit: budget.items, exhausted: budget.exhausted })
    const reversals = await reconcileSplitReversals({ limit: budget.items, exhausted: budget.exhausted })
    // LIVE-4671: a lost chargeback whose reversal did not land is tried again. Logged, never fatal to the pass.
    const disputeReversals = await reconcileDisputeReversals({ limit: budget.items, exhausted: budget.exhausted }).catch((err) => {
      log.error('cron.reconcile_transfers.dispute_reversals_failed', { error: briefError(err) })
      return null
    })
    // FH-037S: the Hunt benefit repair scan rides this pass. Dark until HUNTS_COMMERCE_ENABLED, and a failure
    // is logged, never allowed to fail the transfer reconcile.
    const hunts = await huntsRepairPass(budget.items).catch((err) => {
      log.error('cron.reconcile_transfers.hunt_repair_failed', { error: briefError(err) })
      return null
    })
    // FH-047S: freeze and invoice any sponsor milestone that is owed. Same rules: dark, logged, never fatal.
    const sponsors = await huntsSponsorPass(budget.items).catch((err) => {
      log.error('cron.reconcile_transfers.hunt_sponsor_failed', { error: briefError(err) })
      return null
    })
    // LIVE-2564: a sale paid in Stripe but still pending here (a lost webhook and a closed tab) is
    // settled on this pass. It never throws, and a repair is logged as a warning by the pass itself.
    const sales = await reconcilePendingSales({ limit: 25, exhausted: budget.exhausted })
    // LIVE-3159: every payment tagged while the (now retired) split ran is settled again, to its full net
    // on Daniel's payout account, and a missed refund or dispute moves it back. Feargal is not a payee.
    const partnerSplit = await reconcilePartnerSplits({ limit: 100 }).catch((err) => {
      log.error('cron.reconcile_transfers.partner_split_failed', { error: briefError(err) })
      return null
    })
    // LIVE-3870: the start-up split (50/50 Daniel and Emily to $5,000 each a month). A dry run that moves
    // nothing until STARTUP_SPLIT_LIVE; never fatal to the rest of this pass.
    const startupSplit = await reconcileStartupSplit().catch((err) => {
      log.error('cron.reconcile_transfers.startup_split_failed', { error: briefError(err) })
      return null
    })
    // LIVE-4623: a paid ticket on a cancelled event that never got its refund queued gets one now.
    const ticketRefunds = await queueMissingTicketRefunds({ limit: 100, exhausted: budget.exhausted }).catch((err) => {
      log.error('cron.reconcile_transfers.ticket_refunds_failed', { error: briefError(err) })
      return null
    })
    // LIVE-4994: orders paid on a Space's own NMI, OpenNode or PayPal account. Logged, never fatal.
    const ownGateway = await reconcileOffStripeOrders({ limit: budget.items, exhausted: budget.exhausted }).catch((err) => {
      log.error('cron.reconcile_transfers.own_gateway_failed', { error: briefError(err) })
      return null
    })
    // LIVE-4986: bill last month's health-line finder's fees. Dark until its switch; never fatal.
    const healthFees = await invoiceHealthLineFees({ limit: budget.items, exhausted: budget.exhausted }).catch((err) => {
      log.error('cron.reconcile_transfers.health_fees_failed', { error: briefError(err) })
      return null
    })
    const summary = budget.summary(result.orders + reversals.orders, result.remainingOrders + reversals.remainingOrders)
    log.info('cron.reconcile_transfers', { ...result, reversals, disputeReversals, sales, partnerSplit, startupSplit, ticketRefunds, ownGateway, healthFees, ...summary })
    return NextResponse.json({ ok: true, ...result, reversals, disputeReversals, hunts, sponsors, sales, partnerSplit, startupSplit, ticketRefunds, ownGateway, healthFees, budget: summary })
  } catch (err) {
    log.error('cron.reconcile_transfers.failed', { error: briefError(err) })
    return NextResponse.json({ error: 'transfer reconcile failed' }, { status: 500 })
  }
}

export const GET = withCronHeartbeat('reconcile-transfers', handler)
