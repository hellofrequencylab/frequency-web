// Vera's per-member memory (AI-VERA.md §5, ADR-066): a small, useful record of
// who a member is — stated interests/goals/neighborhood + derived milestones + a
// rolling summary. NOT raw transcripts. Member-viewable + erasable; the AI core
// writes via the service role. ai_member_context isn't in database.types yet, so
// we cast (repo convention) rather than regenerate the generated file.

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasConsent } from '@/lib/consent/consent'

export interface MemberFacts {
  interests?: string[]
  goals?: string[]
  neighborhood?: string | null
  constraints?: string[]
}

export interface MemberContext {
  summary: string | null
  facts: MemberFacts
  milestones: Record<string, unknown>
  interactionCount: number
}

/** A member's memory plus the markers the summarization batch needs to decide
 *  whether it's due for compression (the live interaction counter vs. the snapshot
 *  taken at the last summarize, and when that was). */
export interface MemberContextForSummary extends MemberContext {
  profileId: string
  revision: string
  writeEpoch?: string | null
  lastSummarizedAt: string | null
  /** interaction_count at the last summarize, stored in milestones (see writeDigest). */
  summarizedAtInteractionCount: number | null
}

/** milestones key under which we stash the interaction_count at last summarize.
 *  Kept inside the existing milestones jsonb so no new column is needed. */
const SUMMARIZED_AT_COUNT_KEY = 'summarizedAtInteractionCount'

const ARRAY_KEYS = ['interests', 'goals', 'constraints'] as const
const MAX_PER_LIST = 25

/** Pure: merge newly-learned facts into existing. List fields union
 *  (trimmed, case-insensitive de-dupe, first casing wins, capped); `neighborhood`
 *  overwrites only when explicitly provided. Unit-tested. */
export function mergeFacts(existing: MemberFacts, incoming: Partial<MemberFacts>): MemberFacts {
  const out: MemberFacts = { ...existing }
  for (const key of ARRAY_KEYS) {
    const add = incoming[key]
    if (!add || add.length === 0) continue
    const seen = new Map<string, string>()
    for (const v of [...(existing[key] ?? []), ...add]) {
      const t = (v ?? '').trim()
      if (!t) continue
      const k = t.toLowerCase()
      if (!seen.has(k)) seen.set(k, t)
    }
    out[key] = [...seen.values()].slice(-MAX_PER_LIST)
  }
  if (incoming.neighborhood !== undefined) out.neighborhood = incoming.neighborhood
  return out
}

function db(): SupabaseClient {
  return createAdminClient()
}

// A missing record permits creating a new memory. A failed read never does.
async function readSnapshot(profileId: string): Promise<ContextRow | null> {
  const { data, error } = await db()
    .from('ai_member_context')
    .select(COLUMNS)
    .eq('profile_id', profileId)
    .maybeSingle()
  if (error) throw new Error('Memory read failed')
  return data as ContextRow | null
}

export async function getMemberContext(profileId: string): Promise<MemberContext | null> {
  if (!(await hasConsent(profileId, 'ai_memory'))) return null
  try {
    const row = await readSnapshot(profileId)
    if (!row || !(await hasConsent(profileId, 'ai_memory'))) return null
    return {
      summary: row.summary,
      facts: row.facts ?? {},
      milestones: row.milestones ?? {},
      interactionCount: row.interaction_count ?? 0,
    }
  } catch {
    return null
  }
}

type SaveResult = { ok: true } | { ok: false; error: string }
const unavailable: SaveResult = { ok: false, error: 'I couldn’t verify that save. Check your saved memory in Settings before retrying.' }
const changed: SaveResult = { ok: false, error: 'Your saved memory changed. Refresh and review it before trying again.' }
const disabled: SaveResult = { ok: false, error: 'Memory is off or your choice could not be checked. Nothing was saved.' }

const COLUMNS = 'profile_id, summary, facts, milestones, interaction_count, last_summarized_at, updated_at'

// Every mutation must advance the revision, even for writes within one millisecond.
function nextRevision(previous?: string): string {
  return new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString()
}

// Conditional updates cannot insert a row. A concurrent edit, erasure or digest
// invalidates the snapshot. A successful HTTP response alone is insufficient.
async function replaceSnapshot(profileId: string, revision: string, patch: Partial<ContextRow>): Promise<SaveResult> {
  const { data, error } = await db().from('ai_member_context')
    .update({ ...patch, updated_at: nextRevision(revision) })
    .eq('profile_id', profileId)
    .eq('updated_at', revision)
    .select('profile_id')
  if (error?.code === '40001') return changed
  if (error?.code === '42501') return disabled
  if (error) return unavailable
  return data?.some(row => row.profile_id === profileId) ? { ok: true } : changed
}

export async function rememberFacts(profileId: string, incoming: Partial<MemberFacts>, source: 'chat' | 'intake' | { editorRevision: string | null; editorEpoch: string | null } = 'intake'): Promise<SaveResult> {
  try {
    let epoch: string | null | undefined
    if (!(await hasConsent(profileId, 'ai_memory', value => { epoch = value }))) return disabled
    const current = await readSnapshot(profileId)
    if (!(await hasConsent(profileId, 'ai_memory'))) return disabled
    // Do not refresh an editor review into a later consent or erasure generation.
    if (typeof source === 'object' && (source.editorEpoch !== (epoch ?? null)
      || source.editorRevision !== (current?.updated_at ?? null))) return changed
    const existing = current?.facts ?? {}
    const facts = mergeFacts(existing, incoming)
    for (const key of ARRAY_KEYS) {
      if (!incoming[key]?.length) continue
      const retained = new Set(facts[key]?.map(v => v.toLowerCase()))
      if ([...(existing[key] ?? []), ...incoming[key]].some(v => v.trim() && !retained.has(v.trim().toLowerCase()))) {
        return { ok: false, error: 'That memory list is full. Remove an item in Settings, then try again.' }
      }
    }
    // Retrying a confirmed save never inflates the counter.
    if (JSON.stringify(existing) === JSON.stringify(facts)) return { ok: true }
    const patch = {
      profile_id: profileId, facts, summary: null,
      write_epoch: typeof source === 'object' ? source.editorEpoch : epoch,
      interaction_count: (current?.interaction_count ?? 0) + 1,
      milestones: annotate(current, facts, typeof source === 'object' ? 'editor' : source),
    }
    if (current) return await replaceSnapshot(profileId, current.updated_at, patch)
    // Two simultaneous first saves cannot clobber each other.
    const { count, error } = await db().from('ai_member_context')
      .upsert({ ...patch, updated_at: nextRevision() }, { onConflict: 'profile_id', ignoreDuplicates: true, count: 'exact' })
    if (error?.code === '40001') return changed
    if (error?.code === '42501') return disabled
    if (error || count == null) return unavailable
    return count === 1 ? { ok: true } : changed
  } catch {
    return unavailable
  }
}

// ── Summarization batch support (build-list P6 §2.3) ───────────────────────────

interface ContextRow {
  profile_id: string
  updated_at: string
  write_epoch?: string | null
  summary: string | null
  facts: MemberFacts
  milestones: Record<string, unknown>
  interaction_count: number
  last_summarized_at: string | null
}

function rowToSummaryContext(row: ContextRow): MemberContextForSummary {
  const milestones = row.milestones ?? {}
  const stamped = (milestones as Record<string, unknown>)[SUMMARIZED_AT_COUNT_KEY]
  return {
    profileId: row.profile_id,
    revision: row.updated_at,
    summary: row.summary,
    facts: row.facts ?? {},
    milestones,
    interactionCount: row.interaction_count ?? 0,
    lastSummarizedAt: row.last_summarized_at,
    summarizedAtInteractionCount: typeof stamped === 'number' ? stamped : null,
  }
}

// Page through idle and opted-out rows *before* applying the work quota.
// Stable ordering also makes a tie between never-summarized records deterministic.
export async function claimMembersDueForSummary(
  limit: number,
  eligible: (candidate: MemberContextForSummary) => boolean = () => true,
): Promise<MemberContextForSummary[]> {
  const pageSize = 200
  const selected: MemberContextForSummary[] = []
  for (let offset = 0; selected.length < limit; offset += pageSize) {
    const query = db().from('ai_member_context').select(COLUMNS)
      .order('last_summarized_at', { ascending: true, nullsFirst: true })
      .order('profile_id', { ascending: true })
    const { data, error } = await (offset ? query.range(offset, offset + pageSize - 1) : query.limit(pageSize))
    if (error || !data) throw new Error('Memory scan failed')
    const candidates = (data as ContextRow[]).map(rowToSummaryContext).filter(eligible)
    for (let i = 0; i < candidates.length && selected.length < limit; i += 12) {
      const group = candidates.slice(i, i + 12)
      const consent = await Promise.all(group.map(member =>
        hasConsent(member.profileId, 'ai_memory', epoch => { member.writeEpoch = epoch })))
      selected.push(...group.filter((_, index) => consent[index]))
    }
    if (data.length < pageSize) break
  }
  return selected.slice(0, limit)
}

// Queued work can wait behind other members. Recheck the original consent
// generation and the row revision without fetching the member's facts again.
export async function summaryStillCurrent(member: MemberContextForSummary): Promise<boolean> {
  try {
    if (!member.revision || member.writeEpoch === undefined) return false
    let epoch: string | null | undefined
    const granted = await hasConsent(member.profileId, 'ai_memory', value => { epoch = value })
    if (!granted || epoch !== member.writeEpoch) return false
    const { data, error } = await db().from('ai_member_context')
      .select('profile_id, updated_at')
      .eq('profile_id', member.profileId)
      .maybeSingle()
    return !error && data?.profile_id === member.profileId && data.updated_at === member.revision
  } catch {
    return false
  }
}

// The model may summarize approved facts but must never replace or silently
// truncate them. Preserve the original lists as the member's source of truth.
export async function writeDigest(
  profileId: string,
  digest: { summary: string; facts: MemberFacts },
  opts: { revision: string; writeEpoch?: string | null; interactionCount: number; milestones?: Record<string, unknown>; now?: Date } | undefined = undefined,
): Promise<SaveResult> {
  try {
    if (!opts || !(await hasConsent(profileId, 'ai_memory'))) return disabled
    return await replaceSnapshot(profileId, opts.revision, {
      summary: digest.summary || null,
      write_epoch: opts.writeEpoch,
      milestones: { ...opts.milestones, [SUMMARIZED_AT_COUNT_KEY]: opts.interactionCount },
      last_summarized_at: (opts.now ?? new Date()).toISOString(),
    })
  } catch {
    return unavailable
  }
}

// Per-field origins are aligned by index. Never copy fact text into metadata.
const FIELDS = [...ARRAY_KEYS, 'neighborhood'] as const
type Origin = { source: 'intake' | 'chat' | 'settings' | 'editor'; date: string }
type Origins = Partial<Record<keyof MemberFacts, (Origin | null)[]>>
function values(facts: MemberFacts, field: keyof MemberFacts): string[] {
  const value = facts[field]
  return typeof value === 'string' ? [value] : value ?? []
}

function annotate(current: ContextRow | null, facts: MemberFacts, source: Origin['source']) {
  const origins: Origins = {}
  const prior = current?.milestones?.origins as Origins | undefined
  const date = new Date().toISOString().slice(0, 10)
  for (const field of FIELDS) {
    const before = values(current?.facts ?? {}, field)
    origins[field] = values(facts, field).map(value => {
      const index = before.indexOf(value)
      return index < 0 ? { source, date } : prior?.[field]?.[index] ?? null
    })
  }
  return { ...current?.milestones, origins }
}

export type MemoryReview = {
  revision: string
  summary: string | null
  entries: { field: keyof MemberFacts; index: number; value: string; origin: Origin | null }[]
}

export type MemoryChange = { revision: string } & (
  | { kind: 'clear' }
  | { kind: 'forget'; field: keyof MemberFacts; index: number }
  | { kind: 'edit'; field: keyof MemberFacts; index: number; value: string }
)

// Privacy settings are an explicit owner request. Allow inspection and deletion
// with memory off. The server action derives the owner from the current session.
export async function reviewMyMemory(profileId: string): Promise<MemoryReview | null> {
  const row = await readSnapshot(profileId)
  if (!row) return null
  const origins = row.milestones?.origins as Origins | undefined
  return {
    revision: row.updated_at,
    summary: row.summary,
    entries: FIELDS.flatMap(field => values(row.facts, field).map((value, index) => ({
      field, index, value, origin: origins?.[field]?.[index] ?? null,
    }))),
  }
}

export async function reviseMyMemory(profileId: string, change: MemoryChange, source: { editorEpoch: string | null } | 'settings' = 'settings'): Promise<SaveResult> {
  try {
    let epoch: string | null | undefined
    if (change?.kind === 'edit' && !(await hasConsent(profileId, 'ai_memory', value => { epoch = value }))) return disabled
    if (change.kind === 'edit' && typeof source === 'object' && source.editorEpoch !== (epoch ?? null)) return changed
    const row = await readSnapshot(profileId)
    if (!row || !row.updated_at || row.updated_at !== change?.revision) return changed
    if (change.kind === 'clear') {
      const { data, error } = await db().from('ai_member_context').delete()
        .eq('profile_id', profileId).eq('updated_at', row.updated_at).select('profile_id')
      if (error) return unavailable
      return data?.some(item => item.profile_id === profileId) ? { ok: true } : changed
    }
    if (change.kind !== 'forget' && change.kind !== 'edit') return changed
    const { index } = change
    const field = FIELDS.find(key => key === change.field)
    if (!field || !Number.isInteger(index) || index < 0) return changed
    const list = [...values(row.facts, field)]
    if (index >= list.length) return changed
    if (change.kind === 'forget') {
      list.splice(index, 1)
    } else {
      const value = typeof change.value === 'string' ? change.value.trim() : ''
      if (!value || value.length > 500) return { ok: false, error: 'Use up to 500 characters, or choose Forget.' }
      if (list.some((v, i) => i !== index && v.toLowerCase() === value.toLowerCase())) {
        return { ok: false, error: 'That detail is already saved.' }
      }
      if (!(await hasConsent(profileId, 'ai_memory'))) return disabled
      list.splice(index, 1, value)
    }
    const facts = { ...row.facts }
    if (field === 'neighborhood') facts.neighborhood = list[0] ?? null
    else facts[field] = list
    return await replaceSnapshot(profileId, row.updated_at, {
      facts, summary: null, milestones: annotate(row, facts, typeof source === 'object' ? 'editor' : source),
      ...(change.kind === 'edit' ? { write_epoch: typeof source === 'object' ? source.editorEpoch : epoch } : {}),
      interaction_count: row.interaction_count + 1,
    })
  } catch {
    return unavailable
  }
}
