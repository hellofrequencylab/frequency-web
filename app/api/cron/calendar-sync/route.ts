// LIVE-190 budget (ADR-1252): 50 connected Spaces per invocation, the ones touched longest ago first, and
// the clock checked between Spaces. A cut-off run costs an hour: every Space a run reaches stamps its
// row (a good sync, a failure or a skip), so the next run starts with the Spaces this one did not reach.
/**
 * Calendar sync cron (SCAN-1473, amends ADR-1976). Hourly at :17. Runs the same Google Calendar sync
 * the settings "Sync now" runs, for every connected Space, so edits reach Google and busy time shows
 * without anyone pressing the button. Engine: lib/cron/calendar-sync.ts (authority, bounds, counts),
 * lib/calendar-sync/run.ts (the sync itself). A conflict still waits for a person: no answers are sent.
 *
 * Off until CALENDAR_SYNC_CRON_ENABLED is set, and does nothing while calendar sync itself is off
 * (CALENDAR_SYNC_ENABLED, the Google client, the seal key). Activation gate: docs/RUNBOOKS.md
 * "Calendar sync". A skipped run is reported. One Space's failure is written on its own settings row
 * and logged; it never stops the others.
 * Requires CRON_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { runScheduledCalendarSync } from '@/lib/cron/calendar-sync'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  const budget = cronBudget(50)
  const result = await runScheduledCalendarSync({ limit: budget.items, exhausted: budget.exhausted })
  // Every fail-safe needs a gate that notices it fired: a skipped run is a log line, not silence.
  if (result.skipped) {
    log.info('cron.calendar_sync.skipped', { reason: result.skipped })
    return NextResponse.json({ ok: true, skipped: true, reason: result.skipped })
  }
  const processed = result.synced + result.failed + result.reconnect + result.noAuthority
  const summary = budget.summary(processed, result.remaining)
  log.info('cron.calendar_sync', { ...result, ...summary })
  return NextResponse.json({ ok: true, ...result, budget: summary })
}

export const GET = withCronHeartbeat('calendar-sync', handler)
