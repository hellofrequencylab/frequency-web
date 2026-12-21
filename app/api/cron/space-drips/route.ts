// LIVE-190 budget (ADR-1252): 200 due drip enrollments per invocation; the enrollment lease is the claim (ADR-1212); the tail is the next run's head.
// The clock is CRON_TIME_BUDGET_MS from lib/cron/budget.ts; app/api/cron/budget.test.ts checks the
// declaration is applied, not merely written down.
/**
 * Per-Space drip RUNNER cron (the FIRE job, ADR-561). Drains DUE drip enrollments (status 'enrolled'
 * AND next_run_at <= now()), sending each contact's CURRENT step exactly once (idempotent claim in
 * lib/spaces/drip-runner.ts) through the Space system send seam, then advancing to the next step or
 * marking 'done'. Runs every 5 min via Vercel Cron (vercel.json). Requires CRON_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { runDueSpaceDrips } from '@/lib/spaces/drip-runner'
import { reportFollowUp } from '@/lib/cron/follow-up-stall'
import { inPersonalSendWindow } from '@/lib/spaces/drip-personal'
import { runDueRoutines } from '@/lib/flowweb/routines'
import { log } from '@/lib/log'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  try {
    // log.time wraps the fire pass and emits one structured line (duration_ms + ok), queryable by
    // `cron.space_drips`. On failure it emits the error line and re-throws (the catch returns 500).
    const budget = cronBudget(200)
    const result = await log.time('cron.space_drips', async () => await runDueSpaceDrips(budget.items))
    const summary = budget.summary(result.due)
    log.info('cron.space_drips.counts', { ...result, ...summary })
    // SEC-020: due work with nothing delivered is a stalled follow-up, not an idle one.
    // LIVE-3183: personal steps only send Tue to Thu 8 to 10am Pacific (inPersonalSendWindow, the
    // runner's own gate). Outside that window a due step is HELD to the next window on purpose, so
    // "nothing sent" is the normal outcome and paged a false alarm every pass. Outside the window a
    // hold counts as handled; inside it, due work that did not send is a stall, as before. A pass
    // that neither sent nor held due work still alarms at any hour.
    // SCAN-1560: a step held because the owner switched its sequence OFF is handled at any hour too;
    // the paused FlowWeb sequences paged a false stall every in-window pass on 2026-12-08.
    // (Outside the window paused is counted twice, once in held; the alarm only asks whether delivered > 0.)
    const inWindow = inPersonalSendWindow(new Date())
    // SCAN-1590: a step the send rules scheduled for later (once a day, daily or inbox cap, 72h spacing) is
    // handled too; those holds inside the window paged five false stalls between 12-04 and 12-09.
    const handled = result.sent + result.completed + result.stopped + result.paused + result.deferred
    reportFollowUp('space-drips', { due: result.due, delivered: inWindow ? handled : handled + result.held })
    // The email dispatcher's work and status stay independent of optional owner reviews.
    const reviewBudget = cronBudget(12, { timeMs: 12_000 })
    try {
      const reviews = await runDueRoutines(reviewBudget.items, () => budget.exhausted() || reviewBudget.exhausted())
      if (reviews.errors) log.warn('cron.flowweb_reviews.failed', reviews)
      return NextResponse.json({ ok: true, ...result, budget: summary, reviews })
    } catch {
      log.warn('cron.flowweb_reviews.unavailable', { failed: true })
      return NextResponse.json({ ok: true, ...result, budget: summary, reviews: { unavailable: true } })
    }
  } catch {
    return NextResponse.json({ error: 'space drip run failed' }, { status: 500 })
  }
}

export const GET = withCronHeartbeat('space-drips', handler)
