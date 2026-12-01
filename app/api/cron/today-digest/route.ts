// LIVE-190 budget (ADR-1252): 300 people per invocation, and the clock from lib/cron/budget.ts. A person
// already sent today is skipped by the lifecycle_send_log key in sendOne, so a re-run never sends twice;
// there is no cursor, and a cut-off run re-reads the head (one read each).
// Daily cron, the MORNING DIGEST (Phase 4 of the unified Projects, Calendar and Team plan; owner ruling
// 2026-12-01: tags and hand-overs at once, everything else in one morning digest). Each teammate gets their
// own Today by email and push. Behind TODAY_DIGEST_ENABLED (docs/RUNBOOKS.md "Morning digest"); off, it
// answers `skipped`. Called by Vercel Cron (see vercel.json). Requires CRON_SECRET.
//
// FAIL-SAFE: runTodayDigests never throws, and the handler still wraps it so a green cron never 500s.

import { NextRequest, NextResponse } from 'next/server'
import { runTodayDigests, todayDigestEnabled } from '@/lib/work/today-digest'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  if (!todayDigestEnabled()) {
    log.info('cron.today_digest.skipped', { reason: 'switch_off' })
    return NextResponse.json({ ok: true, skipped: true })
  }

  try {
    const budget = cronBudget(300)
    const result = await log.time('cron.today_digest', () => runTodayDigests({ limit: budget.items, exhausted: budget.exhausted }))
    const summary = budget.summary(result.sent + result.quiet + result.errors)
    log.info('cron.today_digest.counts', { candidates: result.candidates, sent: result.sent, quiet: result.quiet, errors: result.errors, ...summary })
    return NextResponse.json({ ok: true, ...result, budget: summary })
  } catch {
    return NextResponse.json({ error: 'today digest run failed' }, { status: 500 })
  }
}

export const GET = withCronHeartbeat('today-digest', handler)
