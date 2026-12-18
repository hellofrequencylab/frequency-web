// LIVE-4540: the weekly competitor rank check behind the Insights Search tab. Runs daily (14:20 UTC): collects
// checks still queued at the provider, and once per week posts a fresh check of every watched keyword. Off until
// SEO_RANK_CHECK_ENABLED is on and the DataForSEO login is set (activation gate in docs/RUNBOOKS.md).
import { NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { runRankCheck } from '@/lib/seo-tracker/run'
import { log, briefError } from '@/lib/log'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

async function handler(request: Request) {
  const denied = rejectUnauthorizedCron(request)
  if (denied) return denied
  try {
    const result = await runRankCheck(new Date(), 90_000)
    log.info('cron.seo_rank', { ...result })
    return NextResponse.json(result)
  } catch (e) {
    log.error('cron.seo_rank.failed', { error: briefError(e) })
    return NextResponse.json({ error: 'rank check failed' }, { status: 500 })
  }
}

export const GET = withCronHeartbeat('seo-rank', handler)
