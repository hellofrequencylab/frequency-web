import { accountingRpc } from '@/lib/ai/accounting-rpc'
import { log } from '@/lib/log'
import { aiEnabledFlag, listFlagEvents } from '@/lib/platform-flags'
import { aiEnabled as envAiReady } from '@/lib/ai/client'
import { FEATURE_DAILY_CAP_USD, dailyCapFor } from '@/lib/ai/budget'
import { createAdminClient } from '@/lib/supabase/admin'

/** Today's token sums for one feature (PROG-E8 4b). promptTokens is the whole prompt; the two cache
 *  counts cover only the splitRows that recorded them (unsplitRows predate the split or lack it). */
export type AiTokenSplit = { promptTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number; splitRows: number; unsplitRows: number }
export type AiFeatureRow = { feature: string; spent: number; reserved: number; uncertain: number; pendingIds: string[]; cap: number; tokens: AiTokenSplit | null }
export type AiSwitchEvent = { id: string; value: boolean; source: string; createdAt: string | null; who: string }

// The RPC can return Postgres numeric values as strings. Do not coerce missing fields to zero.
function readAmount(raw: unknown): number {
  const value = typeof raw === 'string' && /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : raw
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Invalid AI accounting amount')
  return value
}

function tokenCount(raw: unknown): number {
  const value = readAmount(raw)
  if (!Number.isSafeInteger(value)) throw new Error('Invalid AI token count')
  return value
}

// "AI controls" data for the /admin/ai page and the in-place Platform·AI module
// (ADR-149). Returns plain, serializable shapes (no Maps): the master-switch state,
// per-feature spend-vs-cap rows, the help-index chunk count, and the resolved switch
// audit log.
export async function getAiControlsData() {
  const [enabled, events] = await Promise.all([aiEnabledFlag(), listFlagEvents('ai_enabled', 15)])
  const envReady = envAiReady()

  const admin = createAdminClient()
  let accountingAvailable = true
  const costs = new Map<string, { spent: number; reserved: number; uncertain: number; pendingIds: string[] }>()
  try {
    const { data, error } = await accountingRpc(admin, 'ai_budget_status_today', undefined)
    if (error || !Array.isArray(data)) throw new Error('AI accounting read unavailable')
    for (const row of data) {
      if (typeof row.feature !== 'string' || !row.feature.trim() || costs.has(row.feature)) throw new Error('Invalid AI accounting feature')
      const pendingIds = row.pending_ids ?? []
      if (!Array.isArray(pendingIds) || pendingIds.some(id => typeof id !== 'string')) throw new Error('Invalid pending references')
      costs.set(row.feature, {
        spent: readAmount(row.spent), reserved: readAmount(row.reserved), uncertain: readAmount(row.uncertain), pendingIds,
      })
    }
  } catch {
    accountingAvailable = false
    costs.clear()
    log.error('ai.accounting.operator_read_failed')
  }
  // The cache split (migration 20270346130000). Optional: before that migration is applied, or on any
  // bad value, the page shows no token figures rather than zeros. Never affects the spend rows.
  const tokens = new Map<string, AiTokenSplit>()
  if (accountingAvailable) {
    try {
      const { data, error } = await accountingRpc(admin, 'ai_tokens_today', undefined)
      if (error || !Array.isArray(data)) throw new Error('AI token split unavailable')
      for (const row of data) {
        const split: AiTokenSplit = {
          promptTokens: tokenCount(row.prompt_tokens), outputTokens: tokenCount(row.output_tokens),
          cacheReadTokens: tokenCount(row.cache_read_tokens), cacheCreationTokens: tokenCount(row.cache_creation_tokens),
          splitRows: tokenCount(row.split_rows), unsplitRows: tokenCount(row.unsplit_rows),
        }
        if (split.cacheReadTokens + split.cacheCreationTokens > split.promptTokens || tokens.has(row.feature)) throw new Error('Invalid AI token split')
        tokens.set(row.feature, split)
      }
    } catch {
      tokens.clear()
      log.error('ai.accounting.token_split_read_failed')
    }
  }
  const features = Array.from(new Set([...Object.keys(FEATURE_DAILY_CAP_USD), ...costs.keys()])).sort()
  const rows: AiFeatureRow[] = accountingAvailable ? features.map((feature) => ({
    feature, ...(costs.get(feature) ?? { spent: 0, reserved: 0, uncertain: 0, pendingIds: [] }), cap: dailyCapFor(feature),
    tokens: tokens.get(feature) ?? null,
  })) : []
  const totalSpend = accountingAvailable ? rows.reduce((sum, row) => sum + row.spent, 0) : null

  // "Ask Vera" retrieves from help_chunks; surface the count so an empty index
  // (the reason Vera deflects) is obvious + one-click fixable.
  const { count: helpChunks } = await admin.from('help_chunks').select('id', { count: 'exact', head: true })

  // Resolve who toggled the flag (for the audit log).
  const ids = [...new Set(events.map((e) => e.changedBy).filter((x): x is string => !!x))]
  const names = new Map<string, string>()
  if (ids.length) {
    const { data } = await admin.from('profiles').select('id, display_name').in('id', ids)
    for (const p of (data ?? []) as { id: string; display_name: string | null }[]) {
      names.set(p.id, p.display_name ?? 'Unknown')
    }
  }
  const switchEvents: AiSwitchEvent[] = events.map((e) => ({
    id: e.id,
    value: e.value,
    source: e.source,
    createdAt: e.createdAt,
    who: e.changedBy ? (names.get(e.changedBy) ?? 'Unknown') : 'System',
  }))

  return { enabled, envReady, rows, totalSpend, accountingAvailable, helpChunks: helpChunks ?? 0, events: switchEvents }
}
