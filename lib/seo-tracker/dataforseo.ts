import 'server-only'

// DATAFORSEO CLIENT (LIVE-4540). The weekly rank check reads Google's organic results through DataForSEO's
// Standard queue (pay as you go, about $0.0006 per 10 results): post the tasks, then collect each by id on a later
// run. Fixed host, fixed endpoints, Basic auth from DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD. Nothing from a browser
// reaches here; keywords come from the staff-managed seo_keywords table.

import { envStringOrNull } from '@/lib/env/string'
import { parseOrganicItems, RANK_DEPTH, type RankResult } from './core'

const API = 'https://api.dataforseo.com/v3/serp/google/organic'

function auth(): string | null {
  const login = envStringOrNull('DATAFORSEO_LOGIN')?.trim()
  const password = envStringOrNull('DATAFORSEO_PASSWORD')?.trim()
  return login && password ? `Basic ${Buffer.from(`${login}:${password}`).toString('base64')}` : null
}

export const dataForSeoConfigured = () => auth() !== null

async function call(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const header = auth()
  if (!header) throw new Error('dataforseo not configured')
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: header, 'content-type': 'application/json' },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`dataforseo ${res.status}`)
  return (await res.json()) as Record<string, unknown>
}

type Task = { id?: string; status_code?: number; status_message?: string; data?: { tag?: string }; result?: Array<{ items?: unknown }> | null }

/** Posts one task per keyword (at most 100 per call, the API's limit). Returns the task id by tag (our check row id). */
export async function postRankTasks(asks: Array<{ tag: string; keyword: string; location: string }>): Promise<Map<string, string>> {
  const ids = new Map<string, string>()
  for (let i = 0; i < asks.length; i += 100) {
    const body = asks.slice(i, i + 100).map((a) => ({ keyword: a.keyword, location_name: a.location, language_code: 'en', depth: RANK_DEPTH, tag: a.tag }))
    const json = await call('/task_post', { method: 'POST', body: JSON.stringify(body) })
    for (const t of (json.tasks as Task[] | undefined) ?? []) {
      // 20100 = task created.
      if (t.status_code === 20100 && t.id && t.data?.tag) ids.set(t.data.tag, t.id)
    }
  }
  return ids
}

type TaskOutcome = { state: 'done'; results: RankResult[] } | { state: 'pending' } | { state: 'failed'; error: string }

/** One posted task's answer: done with its organic results, still queued, or failed. */
export async function readRankTask(taskId: string): Promise<TaskOutcome> {
  if (!/^[a-z0-9-]{8,80}$/i.test(taskId)) return { state: 'failed', error: 'bad task id' }
  const json = await call(`/task_get/regular/${taskId}`)
  const task = ((json.tasks as Task[] | undefined) ?? [])[0]
  if (!task) return { state: 'failed', error: 'no task in answer' }
  // 40601 = task handed, 40602 = task in queue: not ready yet.
  if (task.status_code === 40601 || task.status_code === 40602) return { state: 'pending' }
  if (task.status_code !== 20000) return { state: 'failed', error: `${task.status_code ?? '?'} ${task.status_message ?? ''}`.trim().slice(0, 300) }
  return { state: 'done', results: parseOrganicItems(task.result?.[0]?.items) }
}
