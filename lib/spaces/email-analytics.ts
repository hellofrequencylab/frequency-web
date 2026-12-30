// Per-Space EMAIL DELIVERABILITY ANALYTICS + SUPPRESSION READS (ENTITY-SPACES-BUILD §C Phase 3).
// The READ side of per-space email: a Space owner needs to see how their sending PERFORMS
// (sent / delivered / bounced / complained) and WHO opted out (unsubscribed / bounced), scoped to
// THIS Space and never another's. The Business analog of lib/spaces/memberships.ts: service-role
// admin client + untyped casts because the backbone's tables are not in the generated DB types yet
// (ADR-246), and every read is FAIL-SAFE (zeros / []) so this compiles and tests pass even before
// those tables exist in the database.
//
// THE SEAM (a sibling "backbone" agent creates these; we only READ them):
//   • outreach_sends - the per-Space send ledger. Columns: id, space_id (not null), campaign_id,
//     contact_id, email, status in ('queued','sent','delivered','bounced','complained','failed',
//     'suppressed'), resend_id, error, created_at, updated_at. We count statuses per space_id and
//     list recent rows for a history view.
//   • email_suppressions - gains a nullable space_id. A row with space_id = THIS space is a
//     per-Space suppression; a row with space_id = null is a GLOBAL suppression that affects every
//     Space. A Space's EFFECTIVE suppressions are its own rows UNION the global (null) rows, but its
//     team is only SHOWN a global row whose address is already one of the Space's own contacts.
//
// TENANCY (ADR-246/328/329): the server is the authority for "which space" and "what may this
// caller do here." Stats + suppressions are gated on canEditProfile (owner / admin / editor) via
// getSpaceCapabilities; a platform janitor previewing as staff may also read (view only, mirroring
// listSpaceMemberships). A space's stats/suppressions NEVER include another space's rows: every
// query filters on space_id, and the suppression union only ever adds GLOBAL (null) rows for people the
// Space already holds as contacts.
//
// All owner-facing strings here are data, not copy; the components carry the voice (CONTENT-VOICE).

import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { isJanitor } from '@/lib/core/roles'
import { foldPlatformEvents, platformStatusByRecipient, type PlatformEventRow, type PlatformFold } from '@/lib/spaces/platform-ledger-core'

// ── Types ───────────────────────────────────────────────────────────────────────────────────────

/** The lifecycle a send can be in, mirroring the outreach_sends `status` CHECK. */
export type SendStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'suppressed'

/** A Space's deliverability snapshot, computed over its own outreach_sends rows. Counts are whole
 *  numbers; the two RATES are fractions in [0, 1] (a component renders them as percentages). */
export interface SpaceEmailStats {
  /** Rows whose status reached at least the "we tried to send it" stage (everything except queued /
   *  suppressed): sent + delivered + bounced + complained + failed. The denominator for the rates. */
  sent: number
  delivered: number
  bounced: number
  complained: number
  suppressed: number
  failed: number
  /** DISTINCT sends that were OPENED at least once (a person reloading an email counts once), from
   *  space_email_events. 0 until the tracking pixel + endpoints are live and events accrue. */
  opened: number
  /** DISTINCT sends that had at least one tracked link CLICKED, from space_email_events. */
  clicked: number
  /** bounced / sent, a fraction (0 when nothing was sent). */
  bounceRate: number
  /** complained / sent, a fraction (0 when nothing was sent). The anti-spam health signal; the
   *  panel flags it when it exceeds 0.1% (0.001). */
  complaintRate: number
  /** opened / delivered, a fraction (0 when nothing was delivered). Engagement, not deliverability:
   *  the denominator is `delivered` (a delivery-confirmed send), so it needs the Resend delivery
   *  webhook to move rows to 'delivered'; it reads 0 while every send is still 'sent'. */
  openRate: number
  /** clicked / delivered, a fraction (0 when nothing was delivered). */
  clickRate: number
}

/** Per-contact engagement rollup for the Community Resonance member detail: how many emails a person was
 *  sent, and how many they opened / clicked / replied to. All whole numbers, all 0 for an unknown address. */
interface ContactEngagement {
  sent: number
  opened: number
  clicked: number
  replied: number
}

/** One effective suppression for a Space (its own row, or a global one that affects it). */
interface SpaceSuppression {
  id: string
  email: string
  /** Why the address is suppressed (e.g. 'unsubscribe', 'bounce', 'complaint'); null if unrecorded. */
  reason: string | null
  /** True when this is a GLOBAL suppression (space_id = null) affecting every Space, not this Space's
   *  own opt-out. The list can label these so an owner understands a platform-wide opt-out. */
  isGlobal: boolean
  createdAt: string
  /** EMAIL-239: contacts.source for this address in THIS Space (which list they came from); null when unknown. */
  source: string | null
}

/** One recent send, for the owner's history list. */
interface SpaceSend {
  id: string
  email: string
  status: SendStatus
  /** A short failure/bounce reason when the provider gave one, else null. */
  error: string | null
  createdAt: string
}

const ZERO_STATS: SpaceEmailStats = {
  sent: 0,
  delivered: 0,
  bounced: 0,
  complained: 0,
  suppressed: 0,
  failed: 0,
  opened: 0,
  clicked: 0,
  bounceRate: 0,
  complaintRate: 0,
  openRate: 0,
  clickRate: 0,
}

// Hard cap on how many addresses a single per-contact engagement read will resolve at once.
const MAX_ENGAGEMENT_EMAILS = 500

// Hard cap so a list read can never pull an unbounded number of rows.
const DEFAULT_LIST_LIMIT = 50
const MAX_LIST_LIMIT = 200

// The suppression list walks the union in pages, so global rows hidden by the contact check do not use
// up the caller's limit. Bounded: 5,000 rows, then only the Space's own rows are read.
const SUPPRESSION_PAGE = 500
const SUPPRESSION_SCAN_PAGES = 10
const CONTACT_CHECK_BATCH = 50

const normEmail = (email: string) => email.trim().toLowerCase()

/** The known send statuses, so a stray/unknown status from the ledger is ignored (fail-closed) and
 *  never inflates a count or rate. */
const SEND_STATUSES: readonly SendStatus[] = [
  'queued',
  'sent',
  'delivered',
  'bounced',
  'complained',
  'failed',
  'suppressed',
] as const

function isSendStatus(v: unknown): v is SendStatus {
  return typeof v === 'string' && (SEND_STATUSES as readonly string[]).includes(v)
}

// ── IO seams: the untyped admin-client builders (tables not in generated types yet, ADR-246) ──────

// Loosely-typed rows + a minimal chainable query surface, mirroring lib/spaces/memberships.ts. The
// builder is `then`-able so `await table().select(...).eq(...)` resolves to { data, error }.
type SendRow = {
  id: string
  space_id: string
  email: string | null
  status: string
  error: string | null
  created_at: string
}
type SuppressionRow = {
  id: string
  space_id: string | null
  email: string | null
  reason: string | null
  created_at: string
}
type EventRow = {
  send_id: string | null
  contact_email: string | null
  kind: string
}

type SendQuery = {
  select: (cols: string) => SendQuery
  eq: (col: string, val: string) => SendQuery
  in: (col: string, vals: string[]) => SendQuery
  order: (col: string, opts: { ascending: boolean }) => SendQuery
  limit: (n: number) => SendQuery
  then: (resolve: (r: { data: SendRow[] | null; error: unknown }) => unknown) => Promise<unknown>
}
type EventQuery = {
  select: (cols: string) => EventQuery
  eq: (col: string, val: string) => EventQuery
  in: (col: string, vals: string[]) => EventQuery
  then: (resolve: (r: { data: EventRow[] | null; error: unknown }) => unknown) => Promise<unknown>
}
type SuppressionQuery = {
  select: (cols: string) => SuppressionQuery
  eq: (col: string, val: string) => SuppressionQuery
  is: (col: string, val: null) => SuppressionQuery
  or: (filter: string) => SuppressionQuery
  order: (col: string, opts: { ascending: boolean }) => SuppressionQuery
  range: (from: number, to: number) => SuppressionQuery
  limit: (n: number) => SuppressionQuery
  then: (
    resolve: (r: { data: SuppressionRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

type ContactEmailQuery = {
  select: (cols: string) => ContactEmailQuery
  eq: (col: string, val: string) => ContactEmailQuery
  or: (filter: string) => ContactEmailQuery
  then: (
    resolve: (r: { data: { email: string | null; source?: string | null }[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

function sendsTable(): SendQuery {
  const dbc = createAdminClient() as unknown as { from: (t: string) => SendQuery }
  return dbc.from('outreach_sends')
}
function suppressionsTable(): SuppressionQuery {
  const dbc = createAdminClient() as unknown as { from: (t: string) => SuppressionQuery }
  return dbc.from('email_suppressions')
}
function contactsTable(): ContactEmailQuery {
  const dbc = createAdminClient() as unknown as { from: (t: string) => ContactEmailQuery }
  return dbc.from('contacts')
}
function eventsTable(): EventQuery {
  const dbc = createAdminClient() as unknown as { from: (t: string) => EventQuery }
  return dbc.from('space_email_events')
}

const SEND_COLS = 'id, space_id, email, status, error, created_at'
const SUPPRESSION_COLS = 'id, space_id, email, reason, created_at'

/** Clamp a caller-supplied list limit to a sane, bounded positive integer. */
function clampLimit(limit: number | undefined): number {
  const n = Math.round(Number(limit))
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIST_LIMIT
  return Math.min(n, MAX_LIST_LIMIT)
}

/** Whether the current caller may read this Space's email analytics: an editor+ of the Space, OR a
 *  platform janitor previewing as staff (view only). FAIL-SAFE: anonymous / missing Space → false.
 *  Mirrors the gate in listSpaceMemberships so the read authority is identical across the surface. */
export async function canReadSpaceEmail(spaceId: string): Promise<boolean> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return false
  const caps = await getSpaceCapabilities(space, caller?.id ?? null)
  return caps.canEditProfile || isJanitor(caller?.webRole)
}


/** EMAIL-178: this Space's campaigns that went out through the platform path, folded from `email_events` (the
 *  platform ledger, keyed on campaign_id). Pinned to campaigns whose space_id is this Space, so another Space's
 *  mail can never count. Callers have already gated authz. Fail-safe to null. */
async function platformFold(spaceId: string, campaignIds?: readonly string[]): Promise<PlatformFold | null> {
  try {
    const dbc = createAdminClient() as unknown as { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = dbc.from('campaigns').select('id').eq('space_id', spaceId)
    if (campaignIds) q = q.in('id', [...campaignIds])
    const { data: own, error } = (await q.limit(2000)) as { data: { id: string }[] | null; error: unknown }
    if (error || !own?.length) return null
    const ids = own.map((c) => c.id)
    const rows: PlatformEventRow[] = []
    // Paged by 1,000 (the API's row cap), so a big send is counted whole. Bounded at 100 pages per chunk.
    for (let i = 0; i < ids.length; i += 200) {
      for (let page = 0; page < 100; page++) {
        const { data } = (await dbc
          .from('email_events')
          .select('campaign_id, email, event_type')
          .in('campaign_id', ids.slice(i, i + 200))
          .order('id', { ascending: true })
          .range(page * 1000, page * 1000 + 999)) as { data: PlatformEventRow[] | null }
        rows.push(...(data ?? []))
        if (!data || data.length < 1000) break
      }
    }
    return rows.length ? foldPlatformEvents(rows) : null
  } catch {
    return null
  }
}

/** EMAIL-178: for queued Space rows, how each landed on the platform ledger (send id to status). Fail-safe empty. */
async function platformLanding(spaceId: string, sendIds: string[]): Promise<Map<string, SendStatus>> {
  const out = new Map<string, SendStatus>()
  if (sendIds.length === 0) return out
  try {
    const dbc = createAdminClient() as unknown as { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data: sends } = (await dbc.from('outreach_sends').select('id, campaign_id, email').eq('space_id', spaceId).in('id', sendIds)) as {
      data: { id: string; campaign_id: string | null; email: string | null }[] | null
    }
    const withCampaign = (sends ?? []).filter((r) => r.campaign_id && r.email)
    if (withCampaign.length === 0) return out
    const campaignIds = [...new Set(withCampaign.map((r) => r.campaign_id as string))]
    const { data: own } = (await dbc.from('campaigns').select('id').eq('space_id', spaceId).in('id', campaignIds)) as { data: { id: string }[] | null }
    const ownIds = (own ?? []).map((c) => c.id)
    if (ownIds.length === 0) return out
    const emails = [...new Set(withCampaign.map((r) => (r.email as string).trim().toLowerCase()))]
    const { data: events } = (await dbc
      .from('email_events')
      .select('campaign_id, email, event_type')
      .in('campaign_id', ownIds)
      .in('email', emails)
      .limit(20_000)) as { data: PlatformEventRow[] | null }
    const status = platformStatusByRecipient(events ?? [])
    for (const r of withCampaign) {
      const s = status.get(`${r.campaign_id}:${(r.email as string).trim().toLowerCase()}`)
      if (s) out.set(r.id, s)
    }
    return out
  } catch {
    return out
  }
}

// ── PUBLIC READS (gated, fail-safe) ───────────────────────────────────────────────────────────────

/**
 * A Space's deliverability snapshot, counted over ITS OWN outreach_sends rows (filtered on space_id,
 * so another Space's sends can never leak in). Gated on canEditProfile (or a staff janitor preview).
 *
 * RATES: `sent` is the count of rows that actually reached the provider (everything except `queued`
 * and `suppressed`); it is the denominator. `bounceRate = bounced / sent` and
 * `complaintRate = complained / sent`, each a fraction (and exactly 0 when nothing was sent, never a
 * divide-by-zero). The complaint rate is the <0.1% anti-spam health signal the panel surfaces.
 *
 * FAIL-SAFE: an unauthorized caller, a missing table, or any error resolves to all-zero stats, so a
 * render never breaks and a leak is impossible (zeros reveal nothing).
 */
export async function getSpaceEmailStats(spaceId: string): Promise<SpaceEmailStats> {
  if (!spaceId) return ZERO_STATS
  if (!(await canReadSpaceEmail(spaceId))) return ZERO_STATS

  try {
    const { data, error } = await sendsTable().select('status').eq('space_id', spaceId)
    if (error || !data) return ZERO_STATS

    const counts: Record<SendStatus, number> = {
      queued: 0,
      sent: 0,
      delivered: 0,
      bounced: 0,
      complained: 0,
      failed: 0,
      suppressed: 0,
    }
    for (const row of data) {
      // An unknown / future status is ignored (fail-closed) rather than trusted into a bucket.
      if (isSendStatus(row.status)) counts[row.status] += 1
    }

    // "Sent" = every row that actually reached the provider: everything except still-queued and
    // pre-send suppressed. This is the honest denominator for the deliverability rates.
    const attempted =
      counts.sent + counts.delivered + counts.bounced + counts.complained + counts.failed

    // ENGAGEMENT: DISTINCT sends opened / clicked, from space_email_events. Counting distinct send_ids
    // (not raw events) means one recipient reloading an email or clicking twice counts once. Best-effort
    // + fail-safe: on any error engagement reads 0, so the deliverability snapshot still renders.
    const { opened, clicked } = await countEngagement(spaceId)

    // EMAIL-178: nothing reached the provider on the Space ledger, yet mail may have gone out through the platform
    // path (the house Space). Read its ledger before saying 0.
    if (attempted === 0) {
      const p = await platformFold(spaceId)
      if (p && p.sent > 0) {
        return {
          ...ZERO_STATS,
          sent: p.sent,
          delivered: p.delivered,
          bounced: p.bounced,
          complained: p.complained,
          suppressed: counts.suppressed,
          opened: p.opened,
          clicked: p.clicked,
          bounceRate: p.bounced / p.sent,
          complaintRate: p.complained / p.sent,
          openRate: p.opened / p.sent,
          clickRate: p.clicked / p.sent,
        }
      }
    }

    return {
      sent: attempted,
      delivered: counts.delivered,
      bounced: counts.bounced,
      complained: counts.complained,
      suppressed: counts.suppressed,
      failed: counts.failed,
      opened,
      clicked,
      bounceRate: attempted > 0 ? counts.bounced / attempted : 0,
      complaintRate: attempted > 0 ? counts.complained / attempted : 0,
      // Engagement rates are over ATTEMPTED sends, the SAME population `opened`/`clicked` are counted
      // across (an open/click implies the send happened). Using `delivered` here would misread whenever
      // the delivery webhook lags: opens can outrun `delivered` -> rate > 100%, or `delivered` sits at 0
      // while opens accrue -> 0% beside "Opened: N". Over attempted, the rate is always in [0,1] and never
      // reads 0 while events exist.
      openRate: attempted > 0 ? opened / attempted : 0,
      clickRate: attempted > 0 ? clicked / attempted : 0,
    }
  } catch {
    return ZERO_STATS
  }
}

/** Count DISTINCT sends opened / clicked for a Space over its space_email_events. Best-effort + fail-safe
 *  to { 0, 0 } on any error; the caller has already gated authz. */
async function countEngagement(spaceId: string): Promise<{ opened: number; clicked: number }> {
  try {
    const { data, error } = await eventsTable().select('send_id, kind').eq('space_id', spaceId)
    if (error || !data) return { opened: 0, clicked: 0 }
    const openSends = new Set<string>()
    const clickSends = new Set<string>()
    for (const e of data) {
      if (!e.send_id) continue
      if (e.kind === 'open') openSends.add(e.send_id)
      else if (e.kind === 'click') clickSends.add(e.send_id)
    }
    return { opened: openSends.size, clicked: clickSends.size }
  } catch {
    return { opened: 0, clicked: 0 }
  }
}

/**
 * Per-contact engagement for the Community Resonance member detail: for each address, how many emails it
 * was SENT (attempted sends), plus DISTINCT sends it OPENED / CLICKED and the count of REPLIES. Gated on
 * canEditProfile (or a staff janitor preview). Filtered on space_id, so another Space's engagement can
 * never leak. FAIL-SAFE to an empty map for an unauthorized caller, a missing table, or any error; a
 * requested address with no activity maps to all-zeros. `emails` is normalized (lowercased, de-duped)
 * and capped so a caller cannot request an unbounded IN list.
 */
export async function getSpaceContactEngagement(
  spaceId: string,
  emails: string[],
): Promise<Map<string, ContactEngagement>> {
  const result = new Map<string, ContactEngagement>()
  if (!spaceId || !Array.isArray(emails) || emails.length === 0) return result
  if (!(await canReadSpaceEmail(spaceId))) return result

  const normalized = [
    ...new Set(emails.map((e) => (typeof e === 'string' ? e.trim().toLowerCase() : '')).filter(Boolean)),
  ].slice(0, MAX_ENGAGEMENT_EMAILS)
  if (normalized.length === 0) return result
  for (const e of normalized) result.set(e, { sent: 0, opened: 0, clicked: 0, replied: 0 })

  try {
    // SENT per address: attempted sends (reached the provider) from this Space's ledger.
    const { data: sends } = await sendsTable().select('email, status').eq('space_id', spaceId).in('email', normalized)
    if (sends) {
      for (const s of sends) {
        const email = typeof s.email === 'string' ? s.email.trim().toLowerCase() : ''
        const rec = email ? result.get(email) : undefined
        if (rec && isAttempted(s.status)) rec.sent += 1
      }
    }

    // OPEN / CLICK (distinct per send) + REPLY (count) per address from the engagement log.
    const { data: events } = await eventsTable()
      .select('contact_email, send_id, kind')
      .eq('space_id', spaceId)
      .in('contact_email', normalized)
    if (events) {
      const openSeen = new Map<string, Set<string>>()
      const clickSeen = new Map<string, Set<string>>()
      for (const ev of events) {
        const email = typeof ev.contact_email === 'string' ? ev.contact_email.trim().toLowerCase() : ''
        const rec = email ? result.get(email) : undefined
        if (!rec || !email) continue
        if (ev.kind === 'open') {
          const set = openSeen.get(email) ?? new Set<string>()
          if (ev.send_id) set.add(ev.send_id)
          openSeen.set(email, set)
        } else if (ev.kind === 'click') {
          const set = clickSeen.get(email) ?? new Set<string>()
          if (ev.send_id) set.add(ev.send_id)
          clickSeen.set(email, set)
        } else if (ev.kind === 'reply') {
          rec.replied += 1
        }
      }
      for (const [email, set] of openSeen) {
        const rec = result.get(email)
        if (rec) rec.opened = set.size
      }
      for (const [email, set] of clickSeen) {
        const rec = result.get(email)
        if (rec) rec.clicked = set.size
      }
    }
  } catch {
    // fall through to whatever was gathered (zeros on total failure).
  }
  return result
}

/** A send row that actually reached the provider (the SENT denominator): everything except still-queued
 *  and pre-send suppressed. */
function isAttempted(status: unknown): boolean {
  return (
    status === 'sent' ||
    status === 'delivered' ||
    status === 'bounced' ||
    status === 'complained' ||
    status === 'failed'
  )
}

/**
 * The suppressions that AFFECT this Space and that its team may SEE, newest first: its own rows, plus a
 * GLOBAL (space_id = null) row only when that address is already one of THIS Space's own contacts.
 * Gated on canEditProfile (or a staff janitor preview).
 *
 * PRIVACY: a global row is somebody's address and the fact that they opted out, bounced or complained
 * anywhere on the platform. A Space that does not already hold the address must never learn it here.
 * The send path does not need this list: isSuppressed() checks every global row on its own.
 * FAIL-CLOSED: if the contact check cannot be read, no unproven global row is shown, only the Space's own.
 *
 * `limit` caps the rows RETURNED (default 50, hard max 200), counted after the contact check, so hidden
 * global rows never use up the list. FAIL-SAFE to [] for an unauthorized caller or a missing table.
 * Rows with no email are dropped (a suppression with no address is meaningless to show).
 */
export async function listSpaceSuppressions(
  spaceId: string,
  limit?: number,
): Promise<SpaceSuppression[]> {
  if (!spaceId) return []
  if (!(await canReadSpaceEmail(spaceId))) return []

  const max = clampLimit(limit)
  try {
    const visible = new Map<string, SuppressionRow>()
    let complete = false

    for (let page = 0; page < SUPPRESSION_SCAN_PAGES; page += 1) {
      const from = page * SUPPRESSION_PAGE
      const union = suppressionsTable()
        .select(SUPPRESSION_COLS)
        .or(`space_id.eq.${spaceId},space_id.is.null`)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
      const { data, error } = await (page === 0
        ? union.limit(SUPPRESSION_PAGE)
        : union.range(from, from + SUPPRESSION_PAGE - 1))
      if (error || !data) break

      const globals = data.flatMap((r) => (r.space_id == null && r.email ? [normEmail(r.email)] : []))
      const known = await ownContactEmails(spaceId, globals)
      for (const r of data) {
        const own = r.space_id === spaceId
        if (own || (r.space_id == null && r.email && known?.has(normEmail(r.email)))) visible.set(r.id, r)
      }
      if (!known) break
      if (visible.size >= max || data.length < SUPPRESSION_PAGE) {
        complete = true
        break
      }
    }

    // The walk stopped early (an unreadable check, or a very long global list): the Space's own rows
    // must still all be considered, so read them directly.
    if (!complete) {
      const { data, error } = await suppressionsTable()
        .select(SUPPRESSION_COLS)
        .eq('space_id', spaceId)
        .order('created_at', { ascending: false })
        .limit(max)
      if (!error) for (const r of data ?? []) if (r.space_id === spaceId) visible.set(r.id, r)
    }

    const rows = [...visible.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, max)
    const sources = await contactSources(spaceId, rows.flatMap((r) => (r.email ? [normEmail(r.email)] : [])))
    return rows
      .flatMap((r) => {
        const email = typeof r.email === 'string' ? r.email.trim() : ''
        if (!email) return []
        return [
          {
            id: r.id,
            email,
            reason: typeof r.reason === 'string' && r.reason.trim() ? r.reason.trim() : null,
            isGlobal: r.space_id == null,
            createdAt: r.created_at,
            source: sources.get(normEmail(email)) ?? null,
          },
        ]
      })
  } catch {
    return []
  }
}

/** EMAIL-239: which list each address came from (contacts.source in THIS Space only). Only addresses already
 *  shown to this Space are asked about, so it reveals nothing new. Empty on any failure: the label is optional. */
async function contactSources(spaceId: string, emails: string[]): Promise<Map<string, string | null>> {
  const list = [...new Set(emails.filter((e) => /^[^\s@"\\]+@[^\s@"\\]+$/.test(e)))]
  const out = new Map<string, string | null>()
  try {
    for (let i = 0; i < list.length; i += CONTACT_CHECK_BATCH) {
      const batch = list.slice(i, i + CONTACT_CHECK_BATCH)
      const { data, error } = await contactsTable()
        .select('email, source')
        .eq('space_id', spaceId)
        .or(batch.map((e) => `email.ilike."${e}"`).join(','))
      if (error || !data) return out
      for (const c of data) if (c.email) out.set(normEmail(c.email), typeof c.source === 'string' ? c.source : null)
    }
  } catch {
    // the list still draws, without where people came from
  }
  return out
}

/** Which of these normalized addresses are contacts of THIS Space. Null when it could not be read, so
 *  the caller can fail closed. Contact emails may be stored in mixed case, so the read is
 *  case-insensitive and the match itself is made here on the normalized address: a pattern character in
 *  an address can only widen the read, never the result. */
async function ownContactEmails(spaceId: string, emails: string[]): Promise<Set<string> | null> {
  const wanted = new Set(emails.filter((e) => /^[^\s@"\\]+@[^\s@"\\]+$/.test(e)))
  const list = [...wanted]
  const known = new Set<string>()
  try {
    for (let i = 0; i < list.length; i += CONTACT_CHECK_BATCH) {
      const batch = list.slice(i, i + CONTACT_CHECK_BATCH)
      const { data, error } = await contactsTable()
        .select('email')
        .eq('space_id', spaceId)
        .or(batch.map((e) => `email.ilike."${e}"`).join(','))
      if (error || !data) return null
      for (const c of data) {
        const email = c.email ? normEmail(c.email) : ''
        if (wanted.has(email)) known.add(email)
      }
    }
    return known
  } catch {
    return null
  }
}

/**
 * Recent sends for THIS Space, newest first, for an owner history list. Filtered on space_id (no
 * cross-space leak). Gated on canEditProfile (or a staff janitor preview). FAIL-SAFE to [] for an
 * unauthorized caller, a missing table, or any error. `limit` defaults to 50 (hard max 200).
 *
 * A row whose status is unknown/garbage is dropped (fail-closed), so the history only ever shows
 * statuses the UI knows how to label.
 */
export async function recentSpaceSends(spaceId: string, limit?: number): Promise<SpaceSend[]> {
  if (!spaceId) return []
  if (!(await canReadSpaceEmail(spaceId))) return []

  const max = clampLimit(limit)
  try {
    const { data, error } = await sendsTable()
      .select(SEND_COLS)
      .eq('space_id', spaceId)
      .order('created_at', { ascending: false })
      .limit(max)
    if (error || !data) return []
    const landed = await platformLanding(spaceId, data.filter((r) => r.status === 'queued').map((r) => r.id))

    return data.flatMap((r) => {
      if (!isSendStatus(r.status)) return []
      return [
        {
          id: r.id,
          email: typeof r.email === 'string' ? r.email.trim() : '',
          status: landed.get(r.id) ?? r.status,
          error: typeof r.error === 'string' && r.error.trim() ? r.error.trim() : null,
          createdAt: r.created_at,
        },
      ]
    })
  } catch {
    return []
  }
}

/** EMAIL-151: how many DISTINCT sends of each campaign were clicked, for the one Emails list. Gated on
 *  canReadSpaceEmail and filtered on space_id; FAIL-SAFE to an empty map. */
export async function campaignClicks(spaceId: string, campaignIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const ids = [...new Set(campaignIds)].filter(Boolean).slice(0, 200)
  if (!spaceId || ids.length === 0 || !(await canReadSpaceEmail(spaceId))) return out
  try {
    const { data: sends, error } = (await sendsTable().select('id, campaign_id').eq('space_id', spaceId).in('campaign_id', ids).limit(20_000)) as unknown as {
      data: { id: string; campaign_id: string | null }[] | null
      error: unknown
    }
    if (error || !sends?.length) return await withPlatformClicks(spaceId, ids, out)
    const campaignOf = new Map(sends.filter((r) => r.campaign_id).map((r) => [r.id, r.campaign_id as string]))
    const sendIds = [...campaignOf.keys()]
    const clicked = new Set<string>()
    for (let i = 0; i < sendIds.length; i += 500) {
      const { data } = (await eventsTable().select('send_id, kind').eq('space_id', spaceId).in('send_id', sendIds.slice(i, i + 500))) as unknown as {
        data: EventRow[] | null
      }
      for (const e of data ?? []) if (e.kind === 'click' && e.send_id) clicked.add(e.send_id)
    }
    for (const sendId of clicked) {
      const c = campaignOf.get(sendId)
      if (c) out.set(c, (out.get(c) ?? 0) + 1)
    }
    return await withPlatformClicks(spaceId, ids, out)
  } catch {
    return out
  }
}

/** EMAIL-178: campaigns with no click on the Space ledger take their count from the platform ledger, if any. */
async function withPlatformClicks(spaceId: string, ids: readonly string[], out: Map<string, number>): Promise<Map<string, number>> {
  const missing = ids.filter((id) => !out.has(id))
  if (missing.length === 0) return out
  const p = await platformFold(spaceId, missing)
  for (const [id, n] of p?.clicksByCampaign ?? []) if (!out.has(id)) out.set(id, n)
  return out
}

// LIVE-5093. Only the provider ledger is inaccessible under the session role.
// Recheck the campaign through RLS on every page, even if the app context was
// cached. A denied page invalidates the report instead of looking like zero events.
export async function readCampaignProviderPage(
  slug: string, spaceId: string, campaignId: string, first: number, last: number,
) {
  if (!Number.isSafeInteger(first) || first < 0 || first > 100_000 || last !== first + 499
    || !(await getCallerProfile())?.id) throw new Error('Campaign unavailable')
  const { resolveEmailApp } = await import('@/lib/spaces/email-app')
  const app = await resolveEmailApp(slug)
  if (!app || app.locked || app.readOnly || app.space.status !== 'active' || app.space.id !== spaceId) {
    throw new Error('Campaign unavailable')
  }
  const { createClient } = await import('@/lib/supabase/server')
  const session = await createClient()
  const { data: own, error } = await session.from('campaigns').select('id')
    .eq('space_id', spaceId).eq('id', campaignId).in('status', ['sending', 'sent']).maybeSingle()
  if (error || !own) throw new Error('Campaign unavailable')
  return createAdminClient().from('email_events').select('email,event_type')
    .eq('campaign_id', own.id).order('id').range(first, last)
}

/** EMAIL-197 (D8 "Results of one email"): one sent email's two ledgers, the Space's own sends and events and the
 *  platform's email_events (the house Space path), plus the names of the people on it. Gated on canReadSpaceEmail
 *  and pinned to a campaign whose space_id is this Space. Bounded reads; fail-safe to null. */
export async function oneCampaignLedger(spaceId: string, campaignId: string): Promise<{
  sends: { email: string; status: string }[]
  events: { email: string; kind: string; url: string | null }[]
  names: Map<string, string>
} | null> {
  if (!spaceId || !campaignId || !(await canReadSpaceEmail(spaceId))) return null
  return readCampaignLedger(spaceId, campaignId)
}

/** EMAIL-221: the people a follow-up reaches, from the first email's own ledger: who it reached and did not click
 *  (bounces left out), or who clicked it (one link, when named). Read by the audience resolver on the send path,
 *  which runs for a gated writer or the scheduled-send cron, so it carries no session gate of its own; it only
 *  ever narrows this Space's own contacts, and the email must be this Space's. Null when it cannot be read. */
export async function followUpAudienceEmails(spaceId: string, followUp: { campaign: string; who: 'quiet' | 'clicked' | 'almost'; link?: string | null }): Promise<Set<string> | null> {
  if (!spaceId || !followUp?.campaign) return null
  const ledger = await readCampaignLedger(spaceId, followUp.campaign)
  if (!ledger) return null
  const { almostEmails, followUpEmails } = await import('@/lib/spaces/email-result-core')
  if (followUp.who !== 'almost') return followUpEmails(ledger.sends, ledger.events, followUp.who, followUp.link ?? null)
  // EMAIL-235 (S6b): who clicked it, less who it is credited with a yes, booking, join or purchase for. When the
  // outcomes cannot be read the nudge reaches nobody (never every clicker, who may have booked already).
  const { campaignActedEmails } = await import('@/lib/spaces/email-outcomes')
  const acted = await campaignActedEmails(spaceId, followUp.campaign)
  if (!acted) return null
  return almostEmails(followUpEmails(ledger.sends, ledger.events, 'clicked', null), acted)
}

/** EMAIL-222 (D8 / P8c "Where people clicked"): what one SENT email said, to draw it with its click counts. Gated
 *  like the ledger read (canReadSpaceEmail) and pinned to the Space. Null when it cannot be read. */
export async function sentCampaignContent(spaceId: string, campaignId: string): Promise<{ subject: string; body: string; preheader: string; blockJson: unknown; look: string | null } | null> {
  if (!spaceId || !campaignId || !(await canReadSpaceEmail(spaceId))) return null
  try {
    const dbc = createAdminClient() as unknown as { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data } = (await dbc.from('campaigns').select('subject, body, preheader, block_json, look, status').eq('id', campaignId).eq('space_id', spaceId).maybeSingle()) as {
      data: { subject: string | null; body: string | null; preheader: string | null; block_json: unknown; look: string | null; status: string } | null
    }
    if (!data || (data.status !== 'sent' && data.status !== 'sending')) return null
    return { subject: data.subject ?? '', body: data.body ?? '', preheader: data.preheader ?? '', blockJson: data.block_json ?? null, look: data.look ?? null }
  } catch {
    return null
  }
}

async function readCampaignLedger(spaceId: string, campaignId: string): Promise<{
  sends: { email: string; status: string }[]
  events: { email: string; kind: string; url: string | null }[]
  names: Map<string, string>
} | null> {
  try {
    const dbc = createAdminClient() as unknown as { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data: own } = (await dbc.from('campaigns').select('id').eq('id', campaignId).eq('space_id', spaceId).maybeSingle()) as { data: { id: string } | null }
    if (!own) return null
    const { data: sendRows } = (await dbc.from('outreach_sends').select('id, email, status').eq('space_id', spaceId).eq('campaign_id', campaignId).limit(5000)) as {
      data: { id: string; email: string | null; status: string }[] | null
    }
    const sends = (sendRows ?? []).filter((r) => r.email).map((r) => ({ email: r.email as string, status: r.status }))
    const events: { email: string; kind: string; url: string | null }[] = []
    const sendIds = (sendRows ?? []).map((r) => r.id)
    for (let i = 0; i < sendIds.length; i += 500) {
      const { data } = (await dbc.from('space_email_events').select('contact_email, kind, url').eq('space_id', spaceId).in('send_id', sendIds.slice(i, i + 500)).limit(5000)) as {
        data: { contact_email: string | null; kind: string; url: string | null }[] | null
      }
      for (const e of data ?? []) if (e.contact_email) events.push({ email: e.contact_email, kind: e.kind, url: e.url })
    }
    for (let page = 0; page < 10; page++) {
      const { data } = (await dbc
        .from('email_events')
        .select('email, event_type, link:payload->data->click->>link')
        .eq('campaign_id', campaignId)
        .order('id', { ascending: true })
        .range(page * 1000, page * 1000 + 999)) as { data: { email: string | null; event_type: string; link: string | null }[] | null }
      for (const e of data ?? []) if (e.email) events.push({ email: e.email, kind: e.event_type, url: e.link })
      if (!data || data.length < 1000) break
    }
    const emails = [...new Set([...sends.map((s) => s.email), ...events.map((e) => e.email)].map((e) => e.trim().toLowerCase()))].slice(0, 400)
    const names = new Map<string, string>()
    for (let i = 0; i < emails.length; i += 200) {
      const { data } = (await dbc.from('contacts').select('email, display_name').eq('space_id', spaceId).in('email', emails.slice(i, i + 200))) as {
        data: { email: string | null; display_name: string | null }[] | null
      }
      for (const c of data ?? []) if (c.email && c.display_name?.trim()) names.set(c.email.trim().toLowerCase(), c.display_name.trim())
    }
    return { sends, events, names }
  } catch {
    return null
  }
}
