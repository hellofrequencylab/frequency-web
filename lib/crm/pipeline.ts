// CRM pipeline data layer (ADR-102). The crm_* tables aren't in the generated DB
// types yet, so every read/write goes through an untyped client cast (the same
// pattern used across lib/studio + lib/page-editor). The crm_* tables now carry
// owner/space-scoped RLS POLICIES (space_id is_space_member read + can_write_space_content
// writes, plus a staff read arm — 20260714010000_tenancy_hardening +
// 20260905000000_crm_rls_convergence). This layer still reads/writes through the
// service-role admin client (RLS bypass), so callers must gate first — the global
// CRM tool gates on staff (see app/(main)/admin/crm/actions.ts requireCrm() -> janitor).
//
// The ROW SHAPES and the money formatter live in lib/crm/pipeline-core.ts and are re-exported
// below, so every existing server caller is unchanged. CLIENT code must import from there.
//
// PER-SPACE TENANCY (ENTITY-SPACES-BUILD Phase 2). Every read here takes an OPTIONAL
// `spaceId`. It is purely ADDITIVE and BACKWARD-COMPATIBLE:
//   • ABSENT (undefined)  -> NO space filter is applied, so the GLOBAL /admin/crm
//     operator tool sees EXACTLY the rows it sees today (the whole table). This is the
//     unchanged path; the global admin actions call these with no spaceId.
//   • PRESENT             -> the query filters `space_id = spaceId`, so a Space owner's
//     per-space pipeline sees only their own rows (cross-space isolation).
// The column was backfilled to the root space, so existing data is root-owned and the
// per-space pipeline for the root space still sees it (the global tool ignores space_id).
//
// ── 🔴 `import 'server-only'` IS THE POINT OF THE LINE BELOW, NOT DECORATION (LIVE-037) ──────────
// This file was always a service-role read/write layer, and the header above said so. It was not
// enforced: `pipeline-board.tsx` and `deal-detail.tsx` are both 'use client' and imported
// `formatMoney` from here, so the admin client, @supabase/supabase-js and a crypto-browserify
// polyfill graph were in both of those bundles. The directive turns the intent into a BUILD
// FAILURE: any client module that reaches this file now breaks the build, by name, instead of
// quietly shipping the database to a phone. The shapes + the formatter live in
// lib/crm/pipeline-core.ts so a client CAN import them.
import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { HOME_TZ, dayInZone } from '@/lib/time/zone'
import { compareDealFacts, dealAboutLine, dealTier, dealSourceLabel, firstEmailIn, pickNext, stageRanks, type DealFacts } from '@/lib/crm/deal-facts-core'
import type {
  CrmActivity,
  CrmContact,
  CrmDeal,
  CrmStage,
  PersonLite,
  SpaceTask,
  StageKind,
} from '@/lib/crm/pipeline-core'

// The shapes + the formatter, re-exported so no existing importer changes (ADR-1074's rule:
// extract the leaf, re-export it from the old home, then make the comment a directive).
export { formatMoney } from '@/lib/crm/pipeline-core'
export type {
  StageKind,
  CrmStage,
  PersonLite,
  CrmDeal,
  CrmActivity,
  CrmContact,
  SpaceTask,
} from '@/lib/crm/pipeline-core'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'

function db() {
  return createAdminClient()
}

// Apply the OPTIONAL space filter to a query builder. When spaceId is undefined the
// builder is returned untouched (exact current global behavior); when present it adds an
// `.eq('space_id', spaceId)`. Kept as one helper so every read scopes identically and the
// "absent = unchanged" guarantee lives in a single place. Typed loosely because the
// crm_* tables are not in the generated DB types (ADR-246).
function scopeBySpace<Q extends { eq: (col: string, val: string) => Q }>(
  query: Q,
  spaceId?: string,
): Q {
  return spaceId ? query.eq('space_id', spaceId) : query
}

const PERSON_COLS = 'id, display_name, handle, avatar_url, is_system'

export async function getStages(spaceId?: string): Promise<CrmStage[]> {
  // FAIL-SAFE: a read error or a missing space_id column yields [] so the per-space board renders
  // empty rather than throwing (CRM-STRATEGY P3 fail-safe contract).
  try {
    const { data } = await scopeBySpace(
      db().from('crm_stages').select('id, name, sort_order, kind'),
      spaceId,
    ).order('sort_order')
    return (data as CrmStage[] | null) ?? []
  } catch {
    return []
  }
}

// All deals + resolved owner/member people, newest activity first within a stage.
// Optional spaceId scopes to one Space (absent = the global, unscoped admin view).
export async function getDeals(spaceId?: string): Promise<CrmDeal[]> {
  return (await readPipelineDeals(spaceId)) ?? []
}

// Read by stable primary key, then apply the board's display order. A deal changing
// stages while pages load cannot move behind the cursor. A failed page invalidates
// the whole snapshot so the Space board never presents a partial total.
export async function readPipelineDeals(spaceId?: string): Promise<CrmDeal[] | null> {
  if (spaceId !== undefined && !spaceId?.trim()) return null
  try {
    const deals: Record<string, unknown>[] = []
    let cursor: string | undefined
    for (;;) {
      let page = scopeBySpace(db().from('crm_deals').select('*'), spaceId).order('id')
      if (cursor) page = page.gt('id', cursor)
      const { data, error } = await page.limit(500)
      if (error || !data) return null
      deals.push(...data)
      if (data.length < 500) break
      const last = data.at(-1)?.id
      if (!last || last === cursor) return null
      cursor = last
    }
    deals.sort((a, b) => Number(a.sort_order) - Number(b.sort_order)
      || String(b.updated_at).localeCompare(String(a.updated_at)))
    const people = await resolvePeople(deals.flatMap((d) => [d.owner_id, d.profile_id]).filter(Boolean) as string[])
    return deals.map((d) => hydrateDeal(d, people))
  } catch {
    return null
  }
}

// A single deal. Optional spaceId pins the read to one Space (the per-space surface passes
// it so a caller can never open a deal belonging to another Space by id); absent = global.
export async function getDeal(id: string, spaceId?: string): Promise<CrmDeal | null> {
  const { data } = await scopeBySpace(db().from('crm_deals').select('*').eq('id', id), spaceId).maybeSingle()
  if (!data) return null
  const d = data as Record<string, unknown>
  const people = await resolvePeople([d.owner_id, d.profile_id].filter(Boolean) as string[])
  return hydrateDeal(d, people)
}

// Activities on a deal. Optional spaceId scopes the read to one Space (a defense-in-depth
// filter on top of deal_id, so a cross-space deal id leaks nothing); absent = global.
// A deal's tasks live in crm_tasks (HYG-251) and are read in beside the activities, so the deal
// timeline still shows them in one list, newest first.
export async function getActivities(dealId: string, spaceId?: string): Promise<CrmActivity[]> {
  const [{ data }, { data: taskData }] = await Promise.all([
    scopeBySpace(db().from('crm_activities').select('*').eq('deal_id', dealId), spaceId).order('created_at', {
      ascending: false,
    }),
    scopeBySpace(
      db().from('crm_tasks').select('id, deal_id, title, status, due_at, completed_at, updated_at, created_by, created_at, assignee_profile_id').eq('deal_id', dealId),
      spaceId,
    ).order('created_at', { ascending: false }),
  ])
  const taskRows: Record<string, unknown>[] = ((taskData as Record<string, unknown>[] | null) ?? []).map((t) => ({
    ...t,
    kind: 'task',
    body: t.title,
    completed_at: (t.completed_at as string) ?? (t.status === 'done' ? ((t.updated_at as string) ?? null) : null),
  }))
  const rows: Record<string, unknown>[] = [...((data as Record<string, unknown>[] | null) ?? []), ...taskRows].sort((a, b) =>
    String(b.created_at).localeCompare(String(a.created_at)),
  )
  const people = await resolvePeople(
    rows.flatMap((r) => [r.created_by, r.assignee_profile_id]).filter(Boolean) as string[],
  )
  return rows.map((r) => ({
    id: r.id as string,
    deal_id: (r.deal_id as string) ?? null,
    kind: (r.kind as CrmActivity['kind']) ?? 'note',
    body: (r.body as string) ?? '',
    due_at: (r.due_at as string) ?? null,
    completed_at: (r.completed_at as string) ?? null,
    created_by: (r.created_by as string) ?? null,
    created_at: r.created_at as string,
    author: r.created_by ? people.get(r.created_by as string) ?? null : null,
    assignee: r.assignee_profile_id ? people.get(r.assignee_profile_id as string) ?? null : null,
  }))
}

// Count of open CRM tasks (not done, not snoozed). Optional spaceId scopes the
// count to one Space (absent = the global admin count, unchanged).
// Tasks live in crm_tasks (HYG-251); a Plan to-do is counted on its Plan, not here.
// `dueThroughToday` (LIVE-3442) counts only the ones due today or overdue, the same day cut Today's "Do now"
// uses (the due date's day against today's Pacific day), so a "Follow-ups due" number matches the list it
// opens instead of counting next week's calls too.
export async function countOpenTasks(spaceId?: string, opts: { dueThroughToday?: boolean; now?: Date } = {}): Promise<number> {
  let q = scopeBySpace(
    db().from('crm_tasks').select('id', { count: 'exact', head: true }).in('status', OPEN_TASK_STATUSES),
    spaceId,
  ).is('plan_id', null)
  if (opts.dueThroughToday) q = q.lt('due_at', dueCutoff(opts.now ?? new Date()))
  const { count } = await q
  return count ?? 0
}

/** The first instant after today's Pacific day, as the UTC midnight Today's due-day cut compares against. */
function dueCutoff(now: Date): string {
  const next = new Date(`${dayInZone(now, HOME_TZ)}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString()
}

// How many contacts a Space's CRM lane holds — the real number behind the `space_crm` usage meter,
// whose dimension is literally "Contacts" against a 250-on-free allowance. Counted head-only (no rows
// transferred) and scoped exactly like every other read here, so the meter and the contacts list can
// never disagree. FAIL-SAFE: 0 on any read error, matching the module's contract; the meter is
// display-only, so a failed count shows an honest 0 rather than blocking the billing page.
export async function countContacts(spaceId?: string): Promise<number> {
  try {
    const { count } = await scopeBySpace(
      db().from('contacts').select('id', { count: 'exact', head: true }),
      spaceId,
    )
    return count ?? 0
  } catch {
    return 0
  }
}

// A Space's CRM contacts (the per-space people list). Optional spaceId scopes to one Space;
// absent = the global contacts table (unchanged). Newest first. Reads only the columns the
// per-space contacts surface needs.
export async function getContacts(spaceId?: string, limit = 200): Promise<CrmContact[]> {
  // FAIL-SAFE: a read error / missing column yields [] (CRM-STRATEGY P3 fail-safe contract).
  try {
    const { data } = await scopeBySpace(
      db().from('contacts').select('id, email, display_name, consent_state, created_at'),
      spaceId,
    )
      .order('created_at', { ascending: false })
      .limit(limit)
    const rows = (data as Record<string, unknown>[] | null) ?? []
    return rows.map((c) => ({
      id: c.id as string,
      email: (c.email as string) ?? '',
      display_name: (c.display_name as string) ?? null,
      consent_state: (c.consent_state as string) ?? 'unknown',
      created_at: (c.created_at as string) ?? null,
    }))
  } catch {
    return []
  }
}

// A single contact, scoped to a Space when spaceId is present (so the notes surface can confirm
// the contact belongs to the Space before reading its notes). Absent = global lookup by id.
export async function getContact(id: string, spaceId?: string): Promise<CrmContact | null> {
  const { data } = await scopeBySpace(
    db().from('contacts').select('id, email, display_name, consent_state, created_at, meta').eq('id', id),
    spaceId,
  ).maybeSingle()
  if (!data) return null
  const c = data as Record<string, unknown>
  // Imported custom fields live in `meta.custom`, keyed by their stable registry key. Read them onto the
  // contact so the detail surface can show them (they were write-only dead data before).
  const meta = (c.meta as { custom?: unknown } | null) ?? {}
  const custom: Record<string, string> = {}
  if (meta.custom && typeof meta.custom === 'object') {
    for (const [k, v] of Object.entries(meta.custom as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) custom[k] = v
    }
  }
  return {
    id: c.id as string,
    email: (c.email as string) ?? '',
    display_name: (c.display_name as string) ?? null,
    consent_state: (c.consent_state as string) ?? 'unknown',
    created_at: (c.created_at as string) ?? null,
    custom: Object.keys(custom).length ? custom : undefined,
  }
}

async function resolvePeople(ids: string[]): Promise<Map<string, PersonLite>> {
  const unique = [...new Set(ids)]
  const map = new Map<string, PersonLite>()
  if (unique.length === 0) return map
  for (let i = 0; i < unique.length; i += 100) {
    const { data } = await db().from('profiles').select(PERSON_COLS).in('id', unique.slice(i, i + 100))
    for (const p of (data as PersonLite[] | null) ?? []) map.set(p.id, p)
  }
  return map
}

function hydrateDeal(d: Record<string, unknown>, people: Map<string, PersonLite>): CrmDeal {
  return {
    id: d.id as string,
    title: (d.title as string) ?? 'Untitled',
    contact_name: (d.contact_name as string) ?? null,
    contact_id: (d.contact_id as string) ?? null,
    profile_id: (d.profile_id as string) ?? null,
    stage_id: (d.stage_id as string) ?? null,
    value: Number(d.value) || 0,
    currency: (d.currency as string) ?? 'USD',
    status: (d.status as StageKind) ?? 'open',
    source: (d.source as string) ?? null,
    expected_close_date: (d.expected_close_date as string) ?? null,
    owner_id: (d.owner_id as string) ?? null,
    created_by: (d.created_by as string) ?? null,
    created_at: d.created_at as string,
    updated_at: d.updated_at as string,
    closed_at: (d.closed_at as string) ?? null,
    owner: d.owner_id ? people.get(d.owner_id as string) ?? null : null,
    member: d.profile_id ? people.get(d.profile_id as string) ?? null : null,
    // Vera holds the lead when its owner is the system account (SCAN-1391).
    veraHolds: d.owner_id ? people.get(d.owner_id as string)?.is_system === true : false,
  }
}

/**
 * Vera as someone a lead can be handed to (SCAN-1391). Vera is the ONE system profile
 * (profiles.is_system, ADR-231), so "Vera holds this lead" is simply the deal's owner being her:
 * no new column. Owner ruling 2026-11-28: she may hold a lead and DRAFT its next touch for a person
 * to approve; she sends nothing by herself. Null when there is no system profile. Fail-safe.
 */
export async function getVeraHolder(): Promise<{ profileId: string; name: string } | null> {
  try {
    const { data } = await db()
      .from('profiles')
      .select('id, display_name')
      .eq('is_system', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    const row = data as { id: string; display_name: string | null } | null
    return row ? { profileId: row.id, name: row.display_name || 'Vera' } : null
  } catch {
    return null
  }
}

// ── Per-space stage seeding (CRM-STRATEGY §7, P3 · unified with Space Modes by ADR-517 Phase F E1) ─────
// A Space gets a starting pipeline seeded into crm_stages, scoped by space_id, the first time its CRM is
// opened. The seed comes from the resolved MODE PRESET's pipeline (lib/crm/stage-templates.ts
// seedStagesForSpace -> lib/spaces/modes.ts), the SAME set the Mode settings "Suggested pipeline" preview
// shows, so the preview and the seed can never disagree. These are service-role writes (the crm_* tables
// now carry owner/space-scoped RLS policies — 20260905000000_crm_rls_convergence — but the service-role
// client bypasses RLS, so the caller gates on the Space owner / admin before calling), matching the
// read posture of the rest of this file.

import type { SpaceType } from '@/lib/spaces/types'
import { seedStagesForSpace, platformPipelineStages, isPipelineLane, type PipelineLane } from './stage-templates'

/** Idempotently seed the Mode-preset starting stages for a Space, scoped by space_id. Pass the Space's
 *  `type` and (optionally) its `mode_variant` so the seed matches the exact Mode preview the operator
 *  saw; an absent variant resolves to the type's default Focus. A NO-OP when the Space already has any
 *  stage (so an owner who has customized their pipeline is never overwritten, and a second CRM open never
 *  re-seeds). FAIL-SAFE: returns false and writes nothing on any error or missing column, so opening the
 *  CRM never throws. Returns true when it seeded a fresh set. */
export async function ensureSpaceStages(
  spaceId: string,
  type: SpaceType | null | undefined,
  variant?: string | null,
): Promise<boolean> {
  if (!spaceId) return false
  try {
    // Already seeded (or customized) -> leave it alone. One head count, scoped to this Space.
    const { count } = await db()
      .from('crm_stages')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
    if ((count ?? 0) > 0) return false

    const rows = seedStagesForSpace(type, variant).map((stage, i) => ({
      space_id: spaceId,
      name: stage.name,
      kind: stage.kind,
      sort_order: i,
    }))
    if (rows.length === 0) return false
    const { error } = await db().from('crm_stages').insert(rows)
    return !error
  } catch {
    return false
  }
}

/** Idempotently seed the PLATFORM pipeline (lib/crm/stage-templates.ts platformPipelineStages) for the
 *  platform's own Space, scoped by space_id. This is the global /admin/crm/pipeline board's funnel: the
 *  upsell + donation lanes share these columns and are told apart by `crm_deals.source`. A NO-OP when the
 *  Space already has any stage, so a customized platform pipeline is never overwritten and a second board
 *  open never re-seeds (the SAME never-clobber contract as ensureSpaceStages; existing installs keep their
 *  columns until an operator resets). FAIL-SAFE: returns false and writes nothing on any error / missing
 *  column, so opening the board never throws. Returns true when it seeded a fresh set. */
export async function ensurePlatformPipeline(spaceId: string): Promise<boolean> {
  if (!spaceId) return false
  try {
    const { count } = await db()
      .from('crm_stages')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
    if ((count ?? 0) > 0) return false

    const rows = platformPipelineStages().map((stage, i) => ({
      space_id: spaceId,
      name: stage.name,
      kind: stage.kind,
      sort_order: i,
    }))
    if (rows.length === 0) return false
    const { error } = await db().from('crm_stages').insert(rows)
    return !error
  } catch {
    return false
  }
}

/** The id + kind of a Space's FIRST OPEN stage (the lowest sort_order with kind='open'), or null. A
 *  graduated contact's deal lands here (CRM-STRATEGY §6). FAIL-SAFE: null on any error. */
export async function getFirstOpenStage(spaceId: string): Promise<{ id: string; kind: StageKind } | null> {
  if (!spaceId) return null
  try {
    const stages = await getStages(spaceId)
    const open = stages.find((s) => s.kind === 'open') ?? stages[0]
    return open ? { id: open.id, kind: open.kind } : null
  } catch {
    return null
  }
}

// ── Winning a deal (SCAN-1387) ────────────────────────────────────────────────────────────────────
// The table half of lib/crm/deal-won.ts. It lives here because this file already holds the CRM's
// service-role client; deal-won.ts decides WHEN a deal is won and these two do the reads and writes.
// Both are FAIL-SAFE: a miss or an error returns null / false, never throws (a payment must settle
// whether or not a deal moves).

/** The payer's OPEN deal in one Space: matched on their member profile, on the owner of the Space
 *  they bought for, or on a contact with their email. The most recently touched one wins. */
export async function findOpenDealForPayer(
  spaceId: string,
  payer: {
    profileIds?: readonly (string | null | undefined)[]
    email?: string | null
    /** A Space the payer bought a plan for: its owner is the person. */
    ownerOfSpaceId?: string | null
  },
): Promise<{ id: string; value: number; title: string } | null> {
  if (!spaceId) return null
  try {
    const profileIds = new Set((payer.profileIds ?? []).filter((x): x is string => typeof x === 'string' && x.length > 0))
    if (payer.ownerOfSpaceId) {
      const { data } = await db().from('spaces').select('owner_profile_id').eq('id', payer.ownerOfSpaceId).maybeSingle()
      const owner = (data as { owner_profile_id?: string | null } | null)?.owner_profile_id
      if (owner) profileIds.add(owner)
    }
    const email = (payer.email ?? '').trim().toLowerCase()
    let contactIds: string[] = []
    if (email) {
      const { data } = await db().from('contacts').select('id').eq('space_id', spaceId).eq('email', email).limit(5)
      contactIds = ((data as { id: string }[] | null) ?? []).map((c) => c.id)
    }
    if (profileIds.size === 0 && contactIds.length === 0) return null
    const { data } = await db()
      .from('crm_deals')
      .select('id, value, title, profile_id, contact_id')
      .eq('space_id', spaceId)
      .eq('status', 'open')
      .order('updated_at', { ascending: false })
      .limit(200)
    type Row = { id: string; value: number | null; title: string | null; profile_id: string | null; contact_id: string | null }
    const rows = (data as Row[] | null) ?? []
    const hit = rows.find(
      (d) => (d.profile_id && profileIds.has(d.profile_id)) || (d.contact_id && contactIds.includes(d.contact_id)),
    )
    return hit ? { id: hit.id, value: Number(hit.value) || 0, title: hit.title ?? 'Untitled' } : null
  } catch {
    return null
  }
}

/** Close one deal as WON: its Space's won stage (when it has one), status, closed_at, and optionally
 *  a value and a note on the card. Only ever moves a deal that is not already won, so a replay is a
 *  no-op. With `fromStageId` it also has to be in that stage still. Returns true when THIS call won it. */
export async function closeDealAsWon(
  dealId: string,
  opts: { stageId?: string | null; value?: number | null; note?: string | null; by?: string | null; fromStageId?: string | null } = {},
): Promise<boolean> {
  if (!dealId) return false
  try {
    const { data: deal } = await db().from('crm_deals').select('id, space_id, status').eq('id', dealId).maybeSingle()
    const d = deal as { id: string; space_id: string | null; status: string | null } | null
    if (!d || d.status === 'won') return false
    let stageId = opts.stageId ?? null
    if (!stageId && d.space_id) {
      const { data: stage } = await db()
        .from('crm_stages')
        .select('id')
        .eq('space_id', d.space_id)
        .eq('kind', 'won')
        .order('sort_order')
        .limit(1)
        .maybeSingle()
      stageId = (stage as { id: string } | null)?.id ?? null
    }
    const now = new Date().toISOString()
    let write = db()
      .from('crm_deals')
      .update({
        status: 'won',
        closed_at: now,
        updated_at: now,
        ...(stageId ? { stage_id: stageId } : {}),
        ...(typeof opts.value === 'number' && opts.value > 0 ? { value: opts.value } : {}),
      })
      .eq('id', dealId)
      .neq('status', 'won')
    if (opts.fromStageId !== undefined) {
      write = opts.fromStageId === null ? write.is('stage_id', null) : write.eq('stage_id', opts.fromStageId)
    }
    const { data: moved, error } = await write.select('id')
    if (error || !((moved as unknown[] | null) ?? []).length) return false
    const note = (opts.note ?? '').trim()
    if (note) {
      await db()
        .from('crm_activities')
        .insert({ deal_id: dealId, space_id: d.space_id, kind: 'note', body: note, due_at: null, created_by: opts.by ?? null })
    }
    return true
  } catch {
    return false
  }
}

// ── Per-space tasks (CRM-STRATEGY §6/§7; crm_tasks, HYG-251) ──────────────────────────────────────
// A Space CRM task is a crm_tasks row with no plan_id: a title, an optional due date (due_at), and a
// completion stamp (completed_at, with status 'done'). It can hang off a deal (deal_id) and/or a contact
// (contact_id), always scoped by space_id. It lives in the one task table beside Plan to-dos and the
// operator queue (it used to be a crm_activities row with kind='task'). The board's Tasks panel reads
// these and labels each one with the deal / contact it points at. WRITES live in
// lib/crm/space-tasks.ts (owner-gated, space-scoped); this file only READS (fail-safe, [] on error).

/** PURE: split a Space's tasks into OPEN (due-soon first, then undated, then by creation) and DONE
 *  (most recently completed first). Deterministic with a stable id tiebreak so equal timestamps keep a
 *  fixed order. No IO, so it is unit-testable on its own. */
export function partitionTasks(tasks: SpaceTask[]): { open: SpaceTask[]; done: SpaceTask[] } {
  const open: SpaceTask[] = []
  const done: SpaceTask[] = []
  for (const t of tasks) (t.completed_at ? done : open).push(t)

  open.sort((a, b) => {
    // A dated task always sorts ahead of an undated one; among dated tasks, the soonest due is first.
    const da = a.due_at ? Date.parse(a.due_at) : null
    const dbv = b.due_at ? Date.parse(b.due_at) : null
    if (da !== null && dbv !== null && da !== dbv) return da - dbv
    if (da !== null && dbv === null) return -1
    if (da === null && dbv !== null) return 1
    const ca = Date.parse(a.created_at) || 0
    const cb = Date.parse(b.created_at) || 0
    if (ca !== cb) return cb - ca
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })

  done.sort((a, b) => {
    const ca = a.completed_at ? Date.parse(a.completed_at) : 0
    const cb = b.completed_at ? Date.parse(b.completed_at) : 0
    if (ca !== cb) return cb - ca
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })

  return { open, done }
}

/** Every CRM task (crm_tasks, no Plan) for a Space, scoped by space_id, each labeled with the deal /
 *  contact it points at. FAIL-SAFE: [] on any read error / missing column (CRM-STRATEGY P3 contract). */
export async function getSpaceTasks(spaceId: string, limit = 200): Promise<SpaceTask[]> {
  if (!spaceId) return []
  try {
    const { data } = await scopeBySpace(
      db()
        .from('crm_tasks')
        .select('id, title, status, due_at, completed_at, updated_at, deal_id, contact_id, created_at'),
      spaceId,
    )
      .is('plan_id', null)
      .order('created_at', { ascending: false })
      .limit(limit)
    const rows = (data as Record<string, unknown>[] | null) ?? []
    if (rows.length === 0) return []

    // Resolve a short link label for each task: the deal title, else the contact's name / email.
    const dealIds = [...new Set(rows.map((r) => r.deal_id).filter(Boolean) as string[])]
    const contactIds = [...new Set(rows.map((r) => r.contact_id).filter(Boolean) as string[])]
    const [dealLabels, contactLabels] = await Promise.all([
      resolveDealLabels(dealIds, spaceId),
      resolveContactLabels(contactIds, spaceId),
    ])

    return rows.map((r) => {
      const dealId = (r.deal_id as string) ?? null
      const contactId = (r.contact_id as string) ?? null
      const linkLabel =
        (dealId ? dealLabels.get(dealId) : null) ?? (contactId ? contactLabels.get(contactId) : null) ?? null
      return {
        id: r.id as string,
        title: (r.title as string) ?? '',
        due_at: (r.due_at as string) ?? null,
        // A task finished from the operator queue sets status only; its last touch is when.
        completed_at: (r.completed_at as string) ?? (r.status === 'done' ? ((r.updated_at as string) ?? null) : null),
        deal_id: dealId,
        contact_id: contactId,
        created_at: r.created_at as string,
        linkLabel,
      }
    })
  } catch {
    return []
  }
}

/** This Space's deal titles by id, for the calendar's pipeline follow-ups (SCAN-1380). Space-bound
 *  and fail-safe (an empty map on any error), like every read here. */
export async function getDealTitles(ids: readonly string[], spaceId: string): Promise<Map<string, string>> {
  if (!spaceId) return new Map()
  return resolveDealLabels([...new Set(ids)], spaceId)
}

/** This Space's OPEN deals with an expected close date in [fromDay, toDay), for the team calendar's
 *  Close chips (SCAN-1384). Space-bound and fail-safe (an empty list on any error). A won or lost
 *  deal has closed, so its date leaves the calendar. */
export async function listOpenDealCloseDates(
  spaceId: string,
  fromDay: string,
  toDay: string,
): Promise<{ id: string; title: string; expectedCloseDate: string }[]> {
  if (!spaceId) return []
  try {
    const { data } = await scopeBySpace(db().from('crm_deals').select('id, title, expected_close_date'), spaceId)
      .eq('status', 'open')
      .gte('expected_close_date', fromDay)
      .lt('expected_close_date', toDay)
    return ((data as Record<string, unknown>[] | null) ?? [])
      .filter((d) => typeof d.expected_close_date === 'string')
      .map((d) => ({
        id: d.id as string,
        title: ((d.title as string) ?? '').trim() || 'Untitled deal',
        expectedCloseDate: d.expected_close_date as string,
      }))
  } catch {
    return []
  }
}

/** Map a set of deal ids (within this Space) to their titles. Fail-safe to an empty map. The space
 *  filter is applied BEFORE the id `in`, so the read is `.eq('space_id', …).in('id', …)`. */
async function resolveDealLabels(ids: string[], spaceId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (ids.length === 0) return map
  try {
    const { data } = await scopeBySpace(db().from('crm_deals').select('id, title'), spaceId).in('id', ids)
    for (const d of (data as Record<string, unknown>[] | null) ?? []) {
      map.set(d.id as string, ((d.title as string) ?? '').trim() || 'Untitled deal')
    }
  } catch {
    /* fall through to the partial / empty map */
  }
  return map
}

/** Map a set of contact ids (within this Space) to a display label (name, else email). Fail-safe. The
 *  space filter is applied BEFORE the id `in`, so the read is `.eq('space_id', …).in('id', …)`. */
async function resolveContactLabels(ids: string[], spaceId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (ids.length === 0) return map
  try {
    const { data } = await scopeBySpace(
      db().from('contacts').select('id, display_name, email'),
      spaceId,
    ).in('id', ids)
    for (const c of (data as Record<string, unknown>[] | null) ?? []) {
      const label = ((c.display_name as string) ?? '').trim() || ((c.email as string) ?? '').trim()
      if (label) map.set(c.id as string, label)
    }
  } catch {
    /* fall through to the partial / empty map */
  }
  return map
}

type PipelineMetrics = {
  openCount: number
  openValue: number
  wonValue: number
  winRatePct: number | null
  tasksDue: number
  // ── Lane-aware reads for the platform Pipeline board (upsell + donation). Additive: existing
  // consumers (growth widget, per-space snapshot) read only the fields above. ─────────────────────
  /** Open deals tagged to the Business-upsell lane (source='upsell_business'). */
  businessOpen: number
  /** Open deals tagged to the Donations lane (source='donation'). */
  donationOpen: number
  /** Upsell deals WON with closed_at in the current month (members upgraded to Business this month). */
  upgradesThisMonth: number
  /** Donation deals WON all-time (members giving on a rhythm). */
  recurringDonors: number
}

/** A deal, plus the two fields the platform lanes read: its `source` (the lane tag) and `closed_at`
 *  (for "this month" reads). CrmDeal already carries both, so callers pass CrmDeal[] unchanged. */
type MetricDeal = Pick<CrmDeal, 'status' | 'value' | 'source' | 'closed_at'>

function sameMonth(iso: string | null, now: Date): boolean {
  if (!iso) return false
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return false
  // Key the month to the community HOME zone, as the rest of the platform does (index-data.ts,
  // event-reminders). A deal won late on the last home-zone evening of a month must land in THAT
  // month, not the next UTC one. dayInZone -> 'YYYY-MM-DD'; compare the 'YYYY-MM' prefix.
  return dayInZone(d, HOME_TZ).slice(0, 7) === dayInZone(now, HOME_TZ).slice(0, 7)
}

export function computeMetrics(deals: MetricDeal[], tasksDue: number, now: Date = new Date()): PipelineMetrics {
  let openCount = 0
  let openValue = 0
  let wonValue = 0
  let won = 0
  let lost = 0
  let businessOpen = 0
  let donationOpen = 0
  let upgradesThisMonth = 0
  let recurringDonors = 0
  for (const d of deals) {
    const lane: PipelineLane | null = isPipelineLane(d.source) ? d.source : null
    if (d.status === 'open') {
      openCount++
      openValue += Number(d.value) || 0
      if (lane === 'upsell_business') businessOpen++
      else if (lane === 'donation') donationOpen++
    } else if (d.status === 'won') {
      won++
      wonValue += Number(d.value) || 0
      if (lane === 'upsell_business' && sameMonth(d.closed_at, now)) upgradesThisMonth++
      else if (lane === 'donation') recurringDonors++
    } else if (d.status === 'lost') {
      lost++
    }
  }
  const decided = won + lost
  return {
    openCount,
    openValue,
    wonValue,
    winRatePct: decided ? Math.round((won / decided) * 100) : null,
    tasksDue,
    businessOpen,
    donationOpen,
    upgradesThisMonth,
    recurringDonors,
  }
}

// ── THE DEALS LIST'S FACTS (LIVE-3195) ──────────────────────────────────────────────────────────────
// For every Deal on a Space: where it came from, the email, what they do, the stage and the dates that
// matter (added, last emailed, next scheduled send, next booking). Send truth is email_events, never
// outreach_sends status. The pure rules live in lib/crm/deal-facts-core.ts. FAIL-SAFE: a read that errors
// leaves that fact blank, never the page. Lives here because this module already owns the CRM's
// service-role reads (the admin-client ratchet).

type FactRow = Record<string, unknown>
const FACT_CHUNK = 150

function factChunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += FACT_CHUNK) out.push(list.slice(i, i + FACT_CHUNK))
  return out
}

async function factRows(run: () => PromiseLike<{ data: unknown }>): Promise<FactRow[]> {
  try {
    const { data } = await run()
    return (data as FactRow[] | null) ?? []
  } catch {
    return []
  }
}

function latestAt(map: Map<string, string>, key: string, at: unknown) {
  if (typeof at !== 'string') return
  const cur = map.get(key)
  if (!cur || at > cur) map.set(key, at)
}

function soonestAt(map: Map<string, string>, key: string, at: unknown) {
  if (typeof at !== 'string') return
  const cur = map.get(key)
  if (!cur || at < cur) map.set(key, at)
}

/** Every Deal's facts keyed by deal id, plus the deal ids in list order. */
export async function loadDealFacts(
  spaceId: string,
  deals: readonly CrmDeal[],
  stages: readonly CrmStage[],
  now: Date,
): Promise<{ byDeal: Record<string, DealFacts>; order: string[] }> {
  if (deals.length === 0) return { byDeal: {}, order: [] }
  const db = createAdminClient()
  const dealIds = deals.map((d) => d.id)
  const contactIds = [...new Set(deals.map((d) => d.contact_id).filter((x): x is string => Boolean(x)))]

  const [planRows, contactRows, activityRows] = await Promise.all([
    Promise.all(factChunks(dealIds).map((ids) => factRows(() => db.from('space_plans').select('deal_id, notes, due_on, start_on').eq('space_id', spaceId).in('deal_id', ids)))).then((r) => r.flat()),
    Promise.all(factChunks(contactIds).map((ids) => factRows(() => db.from('contacts').select('id, email, meta').in('id', ids)))).then((r) => r.flat()),
    Promise.all(factChunks(dealIds).map((ids) => factRows(() => db.from('crm_activities').select('deal_id, kind, created_at').eq('kind', 'email').in('deal_id', ids)))).then((r) => r.flat()),
  ])

  const planByDeal = new Map(planRows.map((p) => [String(p.deal_id), p] as const))
  const contactById = new Map(contactRows.map((c) => [String(c.id), c] as const))

  // Each Deal's email: its contact's, else the first one written in its notes.
  const emailByDeal = new Map<string, string>()
  const huntByDeal = new Map<string, string>()
  for (const d of deals) {
    const c = d.contact_id ? contactById.get(d.contact_id) : undefined
    const email = (typeof c?.email === 'string' && c.email ? c.email.toLowerCase() : null) ?? firstEmailIn(planByDeal.get(d.id)?.notes as string | null)
    if (email) emailByDeal.set(d.id, email)
    const hunt = (c?.meta as { flowweb?: { hunt?: unknown } } | null)?.flowweb?.hunt
    if (typeof hunt === 'string' && hunt) huntByDeal.set(d.id, hunt)
  }
  const emails = [...new Set(emailByDeal.values())]
  const nowIso = now.toISOString()

  const [sentRows, dripRows, bookingRows] = await Promise.all([
    Promise.all(factChunks(emails).map((list) => factRows(() => db.from('email_events').select('email, created_at').eq('event_type', 'sent').in('email', list)))).then((r) => r.flat()),
    Promise.all(factChunks(emails).map((list) => factRows(() => db.from('space_drip_enrollments').select('email, contact_id, next_run_at, last_sent_at, status').eq('status', 'enrolled').in('email', list)))).then((r) => r.flat()),
    Promise.all(
      factChunks(emails).map((list) =>
        factRows(() => db.from('space_bookings').select('guest_email, starts_at, status').in('guest_email', list).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso)),
      ),
    ).then((r) => r.flat()),
  ])

  const lastSentByEmail = new Map<string, string>()
  for (const e of sentRows) latestAt(lastSentByEmail, String(e.email).toLowerCase(), e.created_at)
  const nextSendByEmail = new Map<string, string>()
  for (const e of dripRows) {
    const key = String(e.email).toLowerCase()
    latestAt(lastSentByEmail, key, e.last_sent_at)
    if (typeof e.next_run_at === 'string' && e.next_run_at >= nowIso) soonestAt(nextSendByEmail, key, e.next_run_at)
  }
  const bookingByEmail = new Map<string, string>()
  for (const b of bookingRows) soonestAt(bookingByEmail, String(b.guest_email).toLowerCase(), b.starts_at)
  // A reply: an inbound message on any of this Space's threads with them (comms_conversations.last_inbound_at).
  const replyByEmail = new Map<string, string>()
  const replyByContact = new Map<string, string>()
  const convRows = [
    ...(await Promise.all(factChunks(emails).map((list) => factRows(() => db.from('comms_conversations').select('external_email, contact_id, last_inbound_at').eq('space_id', spaceId).not('last_inbound_at', 'is', null).in('external_email', list))))).flat(),
    ...(await Promise.all(factChunks(contactIds).map((ids) => factRows(() => db.from('comms_conversations').select('external_email, contact_id, last_inbound_at').eq('space_id', spaceId).not('last_inbound_at', 'is', null).in('contact_id', ids))))).flat(),
  ]
  for (const c of convRows) {
    if (typeof c.external_email === 'string') latestAt(replyByEmail, c.external_email.toLowerCase(), c.last_inbound_at)
    if (typeof c.contact_id === 'string') latestAt(replyByContact, c.contact_id, c.last_inbound_at)
  }
  const loggedByDeal = new Map<string, string>()
  for (const a of activityRows) latestAt(loggedByDeal, String(a.deal_id), a.created_at)

  const ranks = stageRanks(stages)
  const stageById = new Map(stages.map((s) => [s.id, s] as const))
  const byDeal: Record<string, DealFacts> = {}
  for (const d of deals) {
    const email = emailByDeal.get(d.id) ?? null
    const plan = planByDeal.get(d.id)
    const stage = d.stage_id ? stageById.get(d.stage_id) : undefined
    const sent = email ? lastSentByEmail.get(email) : undefined
    const logged = loggedByDeal.get(d.id)
    const lastEmailedAt = sent && logged ? (sent > logged ? sent : logged) : (sent ?? logged ?? null)
    const nextSendAt = email ? (nextSendByEmail.get(email) ?? null) : null
    const nextMeetingAt = email ? (bookingByEmail.get(email) ?? null) : null
    const next = pickNext(
      [
        { at: nextMeetingAt, label: 'Booking' },
        { at: nextSendAt, label: 'Next email' },
        { at: (plan?.due_on as string | null) ?? null, label: 'Due' },
        { at: d.expected_close_date, label: 'Close by' },
      ],
      now,
    )
    const replyA = email ? replyByEmail.get(email) : undefined
    const replyB = d.contact_id ? replyByContact.get(d.contact_id) : undefined
    const lastReplyAt = replyA && replyB ? (replyA > replyB ? replyA : replyB) : (replyA ?? replyB ?? null)
    const stageName = stage?.name ?? 'No stage'
    const contacted = stages.find((s) => /^contacted$/i.test(s.name))
    const pastContacted = Boolean(stage && (stage.kind === 'won' || (stage.kind === 'open' && !/hold/i.test(stage.name) && contacted && stage.sort_order > contacted.sort_order)))
    byDeal[d.id] = {
      dealId: d.id,
      source: dealSourceLabel(d.source, huntByDeal.get(d.id)),
      email,
      about: dealAboutLine(plan?.notes as string | null, huntByDeal.get(d.id)),
      stage: stageName,
      stageRank: stage ? (ranks.get(stage.id) ?? 99) : 99,
      priority: dealTier({ stage: stageName, source: d.source, replied: Boolean(lastReplyAt), pastContacted }) === 0,
      replied: Boolean(lastReplyAt),
      lastReplyAt,
      tier: dealTier({ stage: stageName, source: d.source, replied: Boolean(lastReplyAt), pastContacted }),
      addedAt: d.created_at,
      lastEmailedAt,
      nextSendAt,
      nextMeetingAt,
      nextAt: next.at,
      nextLabel: next.label,
    }
  }
  const order = Object.values(byDeal).sort(compareDealFacts).map((f) => f.dealId)
  return { byDeal, order }
}
