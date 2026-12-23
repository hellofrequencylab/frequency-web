// LIVE-190 budget (ADR-1252): 25 members per invocation. A member whose rewards are settled is no
// longer a candidate, so the tail resumes by itself on the next run.
// The clock is CRON_TIME_BUDGET_MS from lib/cron/budget.ts; app/api/cron/budget.test.ts checks the
// declaration is applied, not merely written down.
/**
 * Quest reward recovery. Finds members whose Quest was completed but whose rewards never landed
 * (a finish that was interrupted, or an old claim with no payment behind it) and settles them
 * once (lib/quest/recovery.ts runJourneyRewardRecovery). Idempotent and bounded: a second run
 * pays nothing more. Every 30 minutes (vercel.json). Requires CRON_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { cronBudget } from '@/lib/cron/budget'
import { runJourneyRewardRecovery } from '@/lib/quest/recovery'
import { log, briefError } from '@/lib/log'

export const dynamic = 'force-dynamic'

async function handler(req: NextRequest) {
  const denied = rejectUnauthorizedCron(req)
  if (denied) return denied

  try {
    const budget = cronBudget(25)
    const result = await runJourneyRewardRecovery({ limit: budget.items, exhausted: budget.exhausted })
    const summary = budget.summary(result.checked)
    log.info('cron.quest_reward_recovery', { ...result, ...summary })
    return NextResponse.json({ ok: true, ...result, budget: summary })
  } catch (err) {
    log.error('cron.quest_reward_recovery.failed', { error: briefError(err) })
    return NextResponse.json({ error: 'quest reward recovery failed' }, { status: 500 })
  }
}

export const GET = withCronHeartbeat('quest-reward-recovery', handler)
