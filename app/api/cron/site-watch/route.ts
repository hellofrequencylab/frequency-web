// OPS-SW-1: Site Watch. Once a day (12:30 UTC, 4:30 AM Pacific in winter, before Vera's 13:00 brief) read GA4,
// Search Console, real-visitor page speed, email delivery, payments, crons, the queue and a live
// self-check; record what drifted; apply the safe fixes; email the team about anything NEW.
// Off until SITE_WATCH_ENABLED is set (activation gate in docs/RUNBOOKS.md). `?dry=1` reads and
// evaluates without writing, fixing or emailing.
import { NextResponse } from 'next/server'
import { rejectUnauthorizedCron } from '@/lib/cron-auth'
import { withCronHeartbeat } from '@/lib/observability/cron-heartbeat'
import { envFlag } from '@/lib/env/string'
import { cronBudget } from '@/lib/cron/budget'
import { recentSitemapUrls, submitIndexNow } from '@/lib/seo/indexnow'
import { runSiteWatch } from '@/lib/site-watch/run'
import { log, briefError } from '@/lib/log'
import sitemap from '@/app/sitemap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/** The IndexNow fix: the same 26-hour window and URL source the indexnow cron uses. */
async function indexNowPing(): Promise<boolean> {
  if (!envFlag('INDEXNOW_ENABLED')) return false
  const urls = recentSitemapUrls(await sitemap(), Date.now() - 26 * 3600_000).slice(0, 10000)
  if (!urls.length) return true
  const status = await submitIndexNow(urls)
  return status === 200 || status === 202
}

async function handler(request: Request) {
  const denied = rejectUnauthorizedCron(request)
  if (denied) return denied
  if (!envFlag('SITE_WATCH_ENABLED')) {
    log.info('cron.site_watch.skipped', { reason: 'SITE_WATCH_ENABLED is off' })
    return NextResponse.json({ skipped: true, reason: 'SITE_WATCH_ENABLED is off' })
  }
  // One unit of work per run (the whole check); the clock half skips the IndexNow fix when the
  // reads ran long, so the route always returns well inside maxDuration (LIVE-190).
  const budget = cronBudget(1, { timeMs: 90_000 })
  const dry = new URL(request.url).searchParams.get('dry') === '1'
  try {
    const result = await runSiteWatch({ dry, indexNowPing: async () => (budget.exhausted() ? false : indexNowPing()) })
    log.info('cron.site_watch', { dry, ...budget.summary(1, 0), ...result, sources: Object.entries(result.sources).filter(([, v]) => v !== 'ok').map(([k]) => k) })
    return NextResponse.json({ dry, ...result })
  } catch (e) {
    log.error('cron.site_watch.failed', { error: briefError(e) })
    return NextResponse.json({ error: 'site watch failed' }, { status: 500 })
  }
}

export const GET = withCronHeartbeat('site-watch', handler)
