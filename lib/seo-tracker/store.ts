import 'server-only'

// SEO TRACKER STORE (LIVE-4540). Reads and writes for seo_competitors, seo_keywords and seo_rank_checks. The tables
// are service role only; every caller is a staff-gated admin page or action, or the cron.
//
// authz-delegated: server-only; the admin actions call requireAdmin before any write here, the page is staff-gated,
// and the cron checks CRON_SECRET.
//
// Every read and write here throws when it fails (LIVE-4668): an empty watch list, "no check has run" and "saved"
// are only ever said when they are true, and the cron never pays for checks on the strength of a failed read.

import { createAdminClient } from '@/lib/supabase/admin'
import { parseStoredResults, type CheckRow, type Competitor, type KeywordIntent } from './core'

interface WatchedKeyword { id: string; keyword: string; intent: KeywordIntent; location: string; source: string }

interface KeywordHistory extends WatchedKeyword {
  latest: CheckRow | null
  /** Our position at the check before the latest one, for week over week. */
  previousPosition: number | null
  pending: boolean
}

export async function listCompetitors(): Promise<Array<Competitor & { id: string }>> {
  const { data, error } = await createAdminClient().from('seo_competitors').select('id, domain, label').order('label')
  if (error) throw new Error(`Could not read the competitors: ${error.message}`)
  return data ?? []
}

export async function listActiveKeywords(): Promise<WatchedKeyword[]> {
  const { data, error } = await createAdminClient().from('seo_keywords').select('id, keyword, intent, location, source').eq('active', true).order('keyword')
  if (error) throw new Error(`Could not read the watched keywords: ${error.message}`)
  return (data ?? []).map((k) => ({ ...k, intent: k.intent as KeywordIntent }))
}

/** Every active keyword with its last two completed checks. */
export async function loadKeywordHistory(): Promise<KeywordHistory[]> {
  const keywords = await listActiveKeywords()
  if (!keywords.length) return []
  const since = new Date(Date.now() - 70 * 86_400_000).toISOString().slice(0, 10)
  const { data, error } = await createAdminClient()
    .from('seo_rank_checks')
    .select('keyword_id, checked_on, status, our_position, results')
    .gte('checked_on', since)
    .order('checked_on', { ascending: false })
    .limit(5000)
  if (error) throw new Error(`Could not read the rank checks: ${error.message}`)
  const byKeyword = new Map<string, NonNullable<typeof data>>()
  for (const row of data ?? []) {
    const list = byKeyword.get(row.keyword_id) ?? []
    list.push(row)
    byKeyword.set(row.keyword_id, list)
  }
  return keywords.map((k) => {
    const rows = byKeyword.get(k.id) ?? []
    const done = rows.filter((r) => r.status === 'done')
    const latest = done[0]
    return {
      ...k,
      latest: latest ? { keyword: k.keyword, checkedOn: latest.checked_on, ourPosition: latest.our_position, results: parseStoredResults(latest.results) } : null,
      previousPosition: done[1]?.our_position ?? null,
      pending: rows.some((r) => r.status === 'pending'),
    }
  })
}

export async function addCompetitor(domain: string, label: string): Promise<void> {
  const { error } = await createAdminClient().from('seo_competitors').upsert({ domain, label }, { onConflict: 'domain' })
  if (error) throw new Error(`Could not save the competitor: ${error.message}`)
}

export async function removeCompetitor(id: string): Promise<void> {
  const { error } = await createAdminClient().from('seo_competitors').delete().eq('id', id)
  if (error) throw new Error(`Could not remove the competitor: ${error.message}`)
}

/** Adds (or re-activates) a keyword. Returns false only when the watch list is full; a failure throws. */
export async function addKeyword(keyword: string, intent: KeywordIntent, location: string, source: 'manual' | 'search_console', cap: number): Promise<boolean> {
  const db = createAdminClient()
  const { count, error: countError } = await db.from('seo_keywords').select('id', { count: 'exact', head: true }).eq('active', true)
  if (countError) throw new Error(`Could not count the watched keywords: ${countError.message}`)
  if ((count ?? 0) >= cap) return false
  const { error } = await db.from('seo_keywords').upsert({ keyword, intent, location, source, active: true }, { onConflict: 'keyword,location' })
  if (error) throw new Error(`Could not save the keyword: ${error.message}`)
  return true
}

/** Stops watching a keyword. Its past checks stay, so turning it back on keeps the history. */
export async function deactivateKeyword(id: string): Promise<void> {
  const { error } = await createAdminClient().from('seo_keywords').update({ active: false }).eq('id', id)
  if (error) throw new Error(`Could not stop watching the keyword: ${error.message}`)
}
