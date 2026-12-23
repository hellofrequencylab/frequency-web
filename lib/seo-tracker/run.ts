import 'server-only'

// THE WEEKLY RANK CHECK (LIVE-4540). Runs daily from /api/cron/seo-rank:
//   1. Collects any checks still pending from an earlier run (the Standard queue answers within minutes).
//   2. Once per week (Monday-start, UTC): adds our best Search Console queries to the watch list, then posts one
//      task per active keyword and records a pending check row for each.
// Off until SEO_RANK_CHECK_ENABLED is on and DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD are set (activation gate in
// docs/RUNBOOKS.md). At most MAX_ACTIVE_KEYWORDS tasks a week, about $0.006 each at 100 results deep.
//
// authz-delegated: server-only; called only by the cron route, which checks CRON_SECRET.

import { envFlag } from '@/lib/env/string'
import type { Json } from '@/lib/database.types'
import { createAdminClient } from '@/lib/supabase/admin'
import { MAX_ACTIVE_KEYWORDS, SAN_DIEGO, ourBest, seedQueries, weekStart } from './core'
import { dataForSeoConfigured, postRankTasks, readRankTask } from './dataforseo'
import { readSearchQueries } from './gsc'
import { addKeyword, listActiveKeywords } from './store'

interface RankRunResult {
  skipped?: string
  collected: number
  stillPending: number
  failed: number
  posted: number
  seeded: number
}

const PENDING_MAX_AGE_MS = 3 * 86_400_000
/** The most pending checks one run collects: a full week of keywords plus a margin. Matches the route's cronBudget. */
const PENDING_BATCH = MAX_ACTIVE_KEYWORDS + 50

async function collect(exhausted: () => boolean): Promise<Pick<RankRunResult, 'collected' | 'stillPending' | 'failed'>> {
  const db = createAdminClient()
  const { data, error } = await db.from('seo_rank_checks').select('id, task_id, created_at').eq('status', 'pending').order('created_at').limit(PENDING_BATCH)
  if (error) throw new Error(`Could not read the queued rank checks: ${error.message}`)
  let collected = 0, stillPending = 0, failed = 0
  const queue = [...(data ?? [])]
  const worker = async () => {
    for (let row = queue.shift(); row; row = queue.shift()) {
      if (exhausted()) { stillPending++; continue }
      const old = Date.now() - Date.parse(row.created_at) > PENDING_MAX_AGE_MS
      let outcome: Awaited<ReturnType<typeof readRankTask>>
      try {
        outcome = row.task_id ? await readRankTask(row.task_id) : { state: 'failed', error: 'no task id' }
      } catch (e) {
        outcome = old ? { state: 'failed', error: String((e as Error).message).slice(0, 300) } : { state: 'pending' }
      }
      if (outcome.state === 'pending' && old) outcome = { state: 'failed', error: 'never finished' }
      if (outcome.state === 'pending') { stillPending++; continue }
      if (outcome.state === 'failed') {
        failed++
        await db.from('seo_rank_checks').update({ status: 'failed', error: outcome.error, completed_at: new Date().toISOString() }).eq('id', row.id)
        continue
      }
      const best = ourBest(outcome.results)
      await db.from('seo_rank_checks').update({
        status: 'done', our_position: best?.position ?? null, our_url: best?.url ?? null,
        results: outcome.results as unknown as Json, completed_at: new Date().toISOString(),
      }).eq('id', row.id)
      collected++
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return { collected, stillPending, failed }
}

async function seedFromSearchConsole(): Promise<number> {
  const gsc = await readSearchQueries()
  if (!gsc) return 0
  const watched = new Set((await listActiveKeywords()).map((k) => k.keyword))
  let seeded = 0
  for (const k of seedQueries(gsc.queries, watched)) {
    if (!(await addKeyword(k, 'other', SAN_DIEGO, 'search_console', MAX_ACTIVE_KEYWORDS))) break
    seeded++
  }
  return seeded
}

async function postWeek(now: Date): Promise<Pick<RankRunResult, 'posted' | 'seeded'> | null> {
  const db = createAdminClient()
  const monday = weekStart(now)
  const { count, error: countError } = await db.from('seo_rank_checks').select('id', { count: 'exact', head: true }).gte('checked_on', monday)
  // Not knowing whether this week was posted is not "it was not": each post is paid for. Tomorrow's run asks again.
  if (countError) throw new Error(`Could not tell whether this week was checked: ${countError.message}`)
  if (count) return null
  const seeded = await seedFromSearchConsole()
  const keywords = (await listActiveKeywords()).slice(0, MAX_ACTIVE_KEYWORDS)
  if (!keywords.length) return { posted: 0, seeded }
  const today = now.toISOString().slice(0, 10)
  const { data: rows, error: rowsError } = await db
    .from('seo_rank_checks')
    .upsert(keywords.map((k) => ({ keyword_id: k.id, checked_on: today, provider: 'dataforseo', status: 'pending' })), { onConflict: 'keyword_id,checked_on', ignoreDuplicates: true })
    .select('id, keyword_id')
  if (rowsError) throw new Error(`Could not record this week's rank checks: ${rowsError.message}`)
  const byKeyword = new Map(keywords.map((k) => [k.id, k]))
  const asks = (rows ?? []).flatMap((r) => {
    const k = byKeyword.get(r.keyword_id)
    return k ? [{ tag: r.id, keyword: k.keyword, location: k.location }] : []
  })
  let ids = new Map<string, string>()
  try {
    ids = await postRankTasks(asks)
  } catch {
    // Leave ids empty: every row below is marked failed, and next week tries again.
  }
  for (const a of asks) {
    const taskId = ids.get(a.tag)
    await db.from('seo_rank_checks').update(taskId ? { task_id: taskId } : { status: 'failed', error: 'task not created', completed_at: new Date().toISOString() }).eq('id', a.tag)
  }
  return { posted: ids.size, seeded }
}

/** exhausted: the cron's clock budget (lib/cron/budget.ts); collection stops and the weekly post is skipped once it is spent. */
export async function runRankCheck(exhausted: () => boolean, now: Date = new Date()): Promise<RankRunResult> {
  const empty = { collected: 0, stillPending: 0, failed: 0, posted: 0, seeded: 0 }
  if (!envFlag('SEO_RANK_CHECK_ENABLED')) return { ...empty, skipped: 'SEO_RANK_CHECK_ENABLED is off' }
  if (!dataForSeoConfigured()) return { ...empty, skipped: 'DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD not set' }
  const got = await collect(exhausted)
  const week = exhausted() ? null : await postWeek(now)
  return { ...empty, ...got, ...(week ?? {}) }
}
