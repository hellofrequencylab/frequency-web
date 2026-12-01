// FH-031V budget (ADR-1252): up to 25 rows per channel per invocation, and the shared clock from
// lib/cron/budget.ts. A row left over is still pending or its lease runs out, so the next run takes it.
/**
 * The Hunt outbox worker (FH-009, first consumers FH-031V). Every 15 minutes it leases the finale
 * notice rows (finale_inapp, finale_email) and sends each through the notification router
 * (lib/hunts/finale-send.ts). Dark until HUNTS_WORKER_ENABLED (and HUNTS_ENABLED) are on: then the
 * route answers `{ skipped: 'switch off' }` and touches nothing. Requires CRON_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { drainFinaleNotices } from '@/lib/hunts/finale-send'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  // Every fail-safe needs a gate that notices it fired: a skipped run is a log line, not silence.
  if (!huntSwitchOn('worker')) {
    log.info('cron.hunt_outbox.skipped', { reason: 'HUNTS_WORKER_ENABLED is off' })
    return NextResponse.json({ ok: true, skipped: 'switch off' })
  }

  const budget = cronBudget(25)
  const finale = await drainFinaleNotices(budget.items, budget.exhausted)
  // The remainder is not counted (the lease RPC answers only what it handed out), so `more` is inferred.
  const summary = budget.summary(finale.sent + finale.quiet + finale.skipped + finale.failed, null)
  log.info('cron.hunt_outbox', { ...finale, budget: summary })
  return NextResponse.json({ ok: true, finale, budget: summary })
}

export const GET = withCronHeartbeat('hunt-outbox', handler)
