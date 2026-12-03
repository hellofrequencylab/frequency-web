// LIVE-190 budget (ADR-1252): 200 brief recipients per invocation; the per-day dedupe read in sendOwnerBrief keeps a re-run from sending twice, but there is NO cursor: a cut-off run re-reads the head tomorrow at one read each. Recorded in the row.
// The clock is CRON_TIME_BUDGET_MS from lib/cron/budget.ts; app/api/cron/budget.test.ts checks the
// declaration is applied, not merely written down.
// Daily cron — the Vera OWNER BRIEF (CRM Master Build Plan · Phase 7). Composes each operator's top
// "Today" moves into a short brief and emails it (consent + suppression gated, frequency-capped,
// through the durable outbox). It turns Today from pull-only into the daily push the owner asked
// for, and NEVER acts on a card. Runs after refresh-traits so the brief reads tonight's scores.
// Called by Vercel Cron (see vercel.json). Requires CRON_SECRET.
//
// LIVE-2778: before the brief, Vera leaves a note waiting on up to 40 open deals that have none, four at a time
// (lib/crm/deal-drafts.ts), so an owner opening a Deal finds the message already written. Words only;
// a person sends. Its own budget, so the brief keeps its full allowance.
//
// FAIL-SAFE: runOwnerBriefs never throws (per-recipient errors are swallowed), and the handler
// still wraps it so a green cron never becomes a 500 over a bad brief.

import { NextRequest, NextResponse } from 'next/server'
import { runOwnerBriefs } from '@/lib/ai/vera/owner-brief'
import { draftWaitingDeals } from '@/lib/crm/deal-drafts'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'

const DEAL_DRAFTS_PER_RUN = 40

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  const budget = cronBudget(200)
  let dealDrafts = { candidates: 0, drafted: 0, skipped: 0 }
  try {
    // The drafts take at most the first 75 seconds of this run's clock; the brief has the rest.
    dealDrafts = await draftWaitingDeals({ limit: DEAL_DRAFTS_PER_RUN, exhausted: () => budget.elapsedMs() >= 75_000 })
    log.info('cron.vera_owner_brief.deal_drafts', dealDrafts)
  } catch {
    /* drafts are a convenience; the brief still goes */
  }

  try {
    const result = await log.time('cron.vera_owner_brief', () =>
      runOwnerBriefs({ limit: budget.items, exhausted: budget.exhausted }),
    )
    const summary = budget.summary(result.sent + result.skipped + result.errors)
    // Explicit fields literal: OwnerBriefRunResult is an interface, which TS won't assign to log's
    // index-signature Fields type. A fresh literal of its numeric counts satisfies it.
    log.info('cron.vera_owner_brief.counts', {
      candidates: result.candidates, sent: result.sent, skipped: result.skipped, errors: result.errors,
      ...summary,
    })
    return NextResponse.json({ ok: true, ...result, budget: summary, dealDrafts })
  } catch {
    return NextResponse.json({ error: 'owner brief run failed' }, { status: 500 })
  }
}

export const GET = withCronHeartbeat('vera-owner-brief', handler)
