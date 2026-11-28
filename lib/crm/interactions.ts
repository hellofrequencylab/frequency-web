// THE CRM interaction timeline seam (ADR-372 · docs/CRM-OVERHAUL.md §1.1). One append-only stream of
// every touch with a person — `contact_interactions` — fed by the `engagement_events` backbone and the
// comms paths (Resend / Twilio webhooks, manual notes, crm_activities) through this one adapter. The
// rest of the CRM reads the timeline from here; nothing writes the table directly.
//
// SHAPE (mirrors lib/crm/client-notes.ts + lib/spaces/membership.ts): the PURE row builder
// (`buildInteractionInsert`) has no Supabase/Next imports, so it is unit-testable in isolation. The IO
// (`recordContactInteraction` / `listContactInteractions`) reaches the table through the TYPED admin
// client (contact_interactions is covered by the regenerated DB types; ADR-246 closed). Only the jsonb
// metadata bag keeps a narrow Json cast.
//
// authz-delegated: contact_interactions is a system/owner-scoped timeline FRONT DOOR — exactly-once on
// idempotency_key, every write is STAMPED with the owner (and Space) the calling action/webhook already
// authorized, and reads are owner/Space-scoped. The gate lives at the call site, exactly like
// lib/engagement/events.ts. There is no per-caller scope to enforce here by design.

import { createAdminClient } from '@/lib/supabase/admin'
import type { Json, TablesInsert } from '@/lib/database.types'

// ── Vocabulary (kept in lock-step with the CHECK constraints in 20260728000000) ──────────────────

// `in_app` (ADR Phase 1): an in-house direct message or room message, folded onto the timeline by the
// messaging adapter (app/(main)/messages/actions.ts) so the contact card shows every in-house touch.
export type InteractionChannel = 'email' | 'sms' | 'call' | 'in_person' | 'event' | 'note' | 'system' | 'in_app'
export type InteractionDirection = 'inbound' | 'outbound' | 'internal'
type InteractionSubjectKind = 'contact' | 'network_contact' | 'profile'
// `playbook` (ADR-382): a touch a Resonance Engine playbook recorded through the governed
// Vera allow-list (a streak save, a tag, a stage move, a drafted email). Additive.
// `import` (Phase 1): a touch reconstructed from a CSV / data import (used by the import pipeline).
export type InteractionSource = 'manual' | 'engagement' | 'resend' | 'twilio' | 'crm_activity' | 'ai' | 'playbook' | 'system' | 'import'

const CHANNELS: readonly InteractionChannel[] = ['email', 'sms', 'call', 'in_person', 'event', 'note', 'system', 'in_app']
const DIRECTIONS: readonly InteractionDirection[] = ['inbound', 'outbound', 'internal']
const SUBJECT_KINDS: readonly InteractionSubjectKind[] = ['contact', 'network_contact', 'profile']
const SOURCES: readonly InteractionSource[] = ['manual', 'engagement', 'resend', 'twilio', 'crm_activity', 'ai', 'playbook', 'system', 'import']

// ── The scope spine (ADR-827 ruling 1, migration 20261226000000) ─────────────────────────────────
// A touch's LANE: the event/circle/hub/nexus/campaign/dispatch/booking/membership/journey it
// belongs to. Scope NARROWS WITHIN the space_id tenancy lane, never replaces it. Kept in lock-step
// with the CHECK constraints; callers keep dual-writing the legacy metadata convention
// (metadata.kind + event_id/campaign_id/bookingId/tierId) until the read side migrates.
// 'journey' joined with migration 20261228000000 (ADR-838/840), applied 2026-07-27.
export type InteractionScopeKind =
  | 'event' | 'circle' | 'hub' | 'nexus' | 'campaign' | 'dispatch' | 'booking' | 'membership'
  | 'journey'

/** A first-class scope reference: WHICH lane entity a touch (or conversation) belongs to. */
export interface InteractionScopeRef {
  kind: InteractionScopeKind
  id: string
}

const SCOPE_KINDS: readonly InteractionScopeKind[] =
  ['event', 'circle', 'hub', 'nexus', 'campaign', 'dispatch', 'booking', 'membership', 'journey']

/** Normalize a caller-supplied scope, FAIL-SAFE: an unknown kind or blank id yields null (the row
 *  still writes, unscoped) — recording a touch must never break the caller's hot path. Exported for
 *  the conversation mirror (lib/comms/conversations.ts), which runs the same normalization. */
export function normalizeInteractionScope(
  scope: InteractionScopeRef | null | undefined,
): InteractionScopeRef | null {
  if (!scope) return null
  if (!SCOPE_KINDS.includes(scope.kind)) return null
  const id = typeof scope.id === 'string' ? scope.id.trim() : ''
  return id ? { kind: scope.kind, id } : null
}

// Generous caps so a hostile/automated write can never store an unbounded blob.
const MAX_SUMMARY_LEN = 280
const MAX_BODY_LEN = 20_000

/** What a caller (adapter / action / webhook) hands in to record one touch. camelCase; normalized and
 *  validated by `buildInteractionInsert`. */
export interface RecordInteractionInput {
  ownerProfileId: string
  subjectKind: InteractionSubjectKind
  subjectId: string
  channel: InteractionChannel
  direction?: InteractionDirection
  summary?: string | null
  body?: string | null
  metadata?: Record<string, unknown> | null
  source?: InteractionSource
  /** ISO timestamp the touch HAPPENED (defaults to now). */
  occurredAt?: string | null
  /** Exactly-once key for folded events (an email open delivered twice). Omit for ad-hoc rows. */
  idempotencyKey?: string | null
  /** The lane this touch belongs to (ADR-827 scope spine). Callers with a known scope pass it AND
   *  keep the legacy metadata convention (dual-write) until the read side migrates. */
  scope?: InteractionScopeRef | null
  /** The engagement_events ledger row that triggered this touch (the site event The Path names). */
  engagementEventId?: string | null
}

/** One timeline row as the app consumes it (camelCase). */
export interface ContactInteraction {
  id: string
  ownerProfileId: string
  subjectKind: InteractionSubjectKind
  subjectId: string
  spaceId: string | null
  channel: InteractionChannel
  direction: InteractionDirection
  summary: string | null
  body: string | null
  metadata: Record<string, unknown>
  source: InteractionSource
  occurredAt: string
  createdAt: string
}

/** The snake_case row shape written to `contact_interactions` (what the insert/upsert sends). */
interface InteractionInsert {
  idempotency_key: string | null
  owner_profile_id: string
  subject_kind: InteractionSubjectKind
  subject_id: string
  space_id: string | null
  channel: InteractionChannel
  direction: InteractionDirection
  summary: string | null
  body: string | null
  metadata: Record<string, unknown>
  source: InteractionSource
  occurred_at: string
  scope_kind: InteractionScopeKind | null
  scope_id: string | null
  engagement_event_id: string | null
}

function oneLine(raw: unknown, cap: number): string | null {
  if (typeof raw !== 'string') return null
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, cap)
  return clean.length ? clean : null
}

function multiLine(raw: unknown, cap: number): string | null {
  if (typeof raw !== 'string') return null
  const clean = raw.trim().slice(0, cap)
  return clean.length ? clean : null
}

// ── PURE: validate + normalize one row (no IO, fully testable) ────────────────────────────────────

/**
 * Build the snake_case insert row from a caller's input, or return `null` when the input is invalid
 * (a missing owner / subject, or an unknown channel / subject_kind). FAIL-CLOSED: an unknown
 * direction or source falls back to its safe default ('internal' / 'manual') rather than being
 * trusted, and copy fields are trimmed + length-capped. Pure and deterministic.
 */
export function buildInteractionInsert(
  input: RecordInteractionInput,
  spaceId?: string | null,
): InteractionInsert | null {
  const ownerProfileId = typeof input.ownerProfileId === 'string' ? input.ownerProfileId.trim() : ''
  const subjectId = typeof input.subjectId === 'string' ? input.subjectId.trim() : ''
  if (!ownerProfileId || !subjectId) return null
  if (!SUBJECT_KINDS.includes(input.subjectKind)) return null
  if (!CHANNELS.includes(input.channel)) return null

  const direction = DIRECTIONS.includes(input.direction as InteractionDirection)
    ? (input.direction as InteractionDirection)
    : 'internal'
  const source = SOURCES.includes(input.source as InteractionSource)
    ? (input.source as InteractionSource)
    : 'manual'

  const metadata =
    input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
      ? (input.metadata as Record<string, unknown>)
      : {}

  const occurredAt =
    typeof input.occurredAt === 'string' && !Number.isNaN(Date.parse(input.occurredAt))
      ? new Date(input.occurredAt).toISOString()
      : new Date().toISOString()

  const idempotencyKey =
    typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length
      ? input.idempotencyKey.trim()
      : null

  // Scope spine (ADR-827): fail-safe — a bad scope drops to unscoped, never rejects the row (the
  // paired-null CHECK is satisfied either way: both set or both null).
  const scope = normalizeInteractionScope(input.scope)
  const engagementEventId =
    typeof input.engagementEventId === 'string' && input.engagementEventId.trim().length
      ? input.engagementEventId.trim()
      : null

  return {
    idempotency_key: idempotencyKey,
    owner_profile_id: ownerProfileId,
    subject_kind: input.subjectKind,
    subject_id: subjectId,
    space_id: typeof spaceId === 'string' && spaceId.trim().length ? spaceId.trim() : null,
    channel: input.channel,
    direction,
    summary: oneLine(input.summary, MAX_SUMMARY_LEN),
    body: multiLine(input.body, MAX_BODY_LEN),
    metadata,
    source,
    occurred_at: occurredAt,
    scope_kind: scope?.kind ?? null,
    scope_id: scope?.id ?? null,
    engagement_event_id: engagementEventId,
  }
}

// ── IO: the typed admin-client seam (contact_interactions is in the generated types; ADR-246 closed) ─

type InteractionRow = {
  id: string
  owner_profile_id: string
  subject_kind: string
  subject_id: string
  space_id: string | null
  channel: string
  direction: string
  summary: string | null
  body: string | null
  metadata: unknown
  source: string
  occurred_at: string
  created_at: string
}

const ROW_COLS =
  'id, owner_profile_id, subject_kind, subject_id, space_id, channel, direction, summary, body, metadata, source, occurred_at, created_at'

/** The contact_interactions table via the typed admin client. */
function interactionsTable() {
  return createAdminClient().from('contact_interactions')
}

/** The typed insert row: everything in InteractionInsert flows through as-is; only the jsonb
 *  metadata bag needs the narrow Json cast (Record<string, unknown> is wider than Json). */
function toDbInsert(row: InteractionInsert): TablesInsert<'contact_interactions'> {
  return { ...row, metadata: row.metadata as Json }
}

/** Map a raw row to a typed ContactInteraction, fail-closed: an unknown enum value drops the row
 *  (returns null) so a future value the build doesn't know never surfaces mislabeled. */
function mapRow(r: InteractionRow): ContactInteraction | null {
  if (!SUBJECT_KINDS.includes(r.subject_kind as InteractionSubjectKind)) return null
  if (!CHANNELS.includes(r.channel as InteractionChannel)) return null
  const direction = DIRECTIONS.includes(r.direction as InteractionDirection)
    ? (r.direction as InteractionDirection)
    : 'internal'
  const source = SOURCES.includes(r.source as InteractionSource) ? (r.source as InteractionSource) : 'system'
  return {
    id: r.id,
    ownerProfileId: r.owner_profile_id,
    subjectKind: r.subject_kind as InteractionSubjectKind,
    subjectId: r.subject_id,
    spaceId: r.space_id,
    channel: r.channel as InteractionChannel,
    direction,
    summary: r.summary,
    body: r.body,
    metadata: r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
      ? (r.metadata as Record<string, unknown>)
      : {},
    source,
    occurredAt: r.occurred_at,
    createdAt: r.created_at,
  }
}

/**
 * Record one touch on the timeline. Returns the new (or existing) interaction id, or null on an
 * invalid input or a write error (FAIL-SAFE — recording a touch must never break the caller's hot
 * path). A row carrying an `idempotencyKey` upserts (a replay is a no-op); a keyless row inserts.
 * The write is stamped with the owner/Space the caller already authorized (see the authz note above).
 */
export async function recordContactInteraction(
  input: RecordInteractionInput,
  spaceId?: string | null,
): Promise<{ id: string } | null> {
  const row = buildInteractionInsert(input, spaceId)
  if (!row) return null
  try {
    if (row.idempotency_key) {
      // Exactly-once: on a replay (same key) do nothing and return null — the touch is already logged.
      const { data, error } = await interactionsTable()
        .upsert([toDbInsert(row)], { onConflict: 'idempotency_key', ignoreDuplicates: true })
        .select(ROW_COLS)
        .maybeSingle()
      if (error || !data) return null
      return { id: data.id }
    }
    const { data, error } = await interactionsTable().insert([toDbInsert(row)]).select(ROW_COLS).maybeSingle()
    if (error || !data) return null
    return { id: data.id }
  } catch {
    return null
  }
}

/**
 * Record MANY keyed touches in one go (SCAN-1386: a campaign send lands on every recipient's
 * timeline). Every row must carry an `idempotencyKey`; a keyless or invalid row is dropped, and a
 * replay of a key is a no-op, so a re-run of the same send never doubles a touch. Written in chunks.
 * FAIL-SAFE: returns how many rows were offered to the table, never throws.
 */
export async function recordContactInteractions(
  inputs: readonly RecordInteractionInput[],
  spaceId?: string | null,
): Promise<number> {
  const rows = inputs.flatMap((i) => {
    const row = buildInteractionInsert(i, spaceId)
    return row && row.idempotency_key ? [toDbInsert(row)] : []
  })
  let offered = 0
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500)
    try {
      const { error } = await interactionsTable().upsert(chunk, { onConflict: 'idempotency_key', ignoreDuplicates: true })
      if (!error) offered += chunk.length
    } catch {
      /* best-effort: a timeline write never breaks the send */
    }
  }
  return offered
}

/** Filters for a timeline read. At least `ownerProfileId` (the personal timeline) is expected; a
 *  Studio read adds `spaceId`, a per-person read adds `subjectKind` + `subjectId`. */
export interface ListInteractionsFilter {
  ownerProfileId?: string
  subjectKind?: InteractionSubjectKind
  subjectId?: string
  spaceId?: string
  limit?: number
}

/**
 * Read a slice of the timeline, newest touch first. Service-role read, FAIL-SAFE (empty array on any
 * error). The caller is responsible for having authorized the scope it asks for (owner / Space), the
 * lib/crm/client-notes.ts contract; this binds the query to whichever scope columns are supplied.
 */
export async function listContactInteractions(filter: ListInteractionsFilter): Promise<ContactInteraction[]> {
  const limit = Math.min(Math.max(filter.limit ?? 100, 1), 500)
  try {
    let q = interactionsTable().select(ROW_COLS)
    if (filter.ownerProfileId) q = q.eq('owner_profile_id', filter.ownerProfileId)
    if (filter.spaceId) q = q.eq('space_id', filter.spaceId)
    if (filter.subjectKind) q = q.eq('subject_kind', filter.subjectKind)
    if (filter.subjectId) q = q.eq('subject_id', filter.subjectId)
    const { data, error } = await q.order('occurred_at', { ascending: false }).limit(limit)
    if (error || !data) return []
    return data.flatMap((r) => {
      const m = mapRow(r)
      return m ? [m] : []
    })
  } catch {
    return []
  }
}

/**
 * Read the timeline for ONE person across ALL of their subject rows at once — the platform/admin
 * "person view" (ADR-372), now also the Space Resonance card (ADR-796). A person is stitched from several
 * identity rows (their `contact` id, their `profile` id, and any `network_contact` capture ids), so this
 * gathers every interaction whose `subject_id` is one of those, regardless of subject KIND — so email
 * (contact-subject) and event/adoption touches (profile-subject) fold into one stream. Subject ids are
 * UUIDs, so an `in` filter across them never collides between kinds. Newest first. Service-role read; the
 * caller has authorized the scope. FAIL-SAFE: [] on any error.
 *
 * TENANCY (`spaceId`): the platform person-view passes none and reads GLOBALLY (staff-gated). A SPACE CRM
 * card passes its `spaceId` and gets a STRICT `space_id = <this space>` scope — so it sees this Space's
 * touches across every subject kind, and NEVER another party's platform touches about the same person
 * (e.g. a member's private DMs with unrelated third parties, which carry `space_id = NULL`). Space
 * communications must therefore be STAMPED with the space id to surface here.
 */
/**
 * Log a Space MEMBER activity — event attendance, program adoption, a membership join, etc. — onto the
 * member's Space-scoped timeline (ADR-796, "log every communication/activity"). The subject is the
 * member's PROFILE id, STAMPED with the space id, so it folds into the Space Resonance card via the
 * person-stitch (`listInteractionsForPerson(..., spaceId)`) WITHOUT requiring the member to be a CRM
 * contact first, and never leaks to another Space (the strict space scope). Best-effort + idempotent;
 * a timeline write must never break the action, so this swallows everything and returns void.
 */
export async function recordSpaceMemberActivity(input: {
  spaceId: string
  spaceOwnerProfileId: string | null | undefined
  memberProfileId: string | null | undefined
  channel: InteractionChannel
  summary: string
  idempotencyKey: string
  direction?: InteractionDirection
  metadata?: Record<string, unknown>
  /** The lane this activity belongs to (ADR-827 scope spine) — dual-written next to the legacy
   *  metadata convention the caller keeps. */
  scope?: InteractionScopeRef | null
  /** The engagement_events ledger row that triggered this activity, when the caller has it. */
  engagementEventId?: string | null
}): Promise<void> {
  if (!input.spaceId || !input.spaceOwnerProfileId || !input.memberProfileId) return
  try {
    await recordContactInteraction(
      {
        ownerProfileId: input.spaceOwnerProfileId,
        subjectKind: 'profile',
        subjectId: input.memberProfileId,
        channel: input.channel,
        direction: input.direction ?? 'inbound',
        summary: input.summary,
        source: 'engagement',
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata ?? null,
        scope: input.scope ?? null,
        engagementEventId: input.engagementEventId ?? null,
      },
      input.spaceId,
    )
  } catch {
    /* best-effort: a timeline write never breaks the hot path */
  }
}

export async function listInteractionsForPerson(
  subjectIds: (string | null | undefined)[],
  limit = 200,
  spaceId?: string | null,
): Promise<ContactInteraction[]> {
  const ids = [...new Set(subjectIds.filter((s): s is string => typeof s === 'string' && s.length > 0))]
  if (ids.length === 0) return []
  const capped = Math.min(Math.max(limit, 1), 500)
  try {
    let q = interactionsTable().select(ROW_COLS).in('subject_id', ids)
    // Strict per-space scope when a Space asked (never leak another tenant's touches); global otherwise.
    if (typeof spaceId === 'string' && spaceId) q = q.eq('space_id', spaceId)
    const { data, error } = await q.order('occurred_at', { ascending: false }).limit(capped)
    if (error || !data) return []
    return data.flatMap((r) => {
      const m = mapRow(r)
      return m ? [m] : []
    })
  } catch {
    return []
  }
}
