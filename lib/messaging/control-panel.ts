// The MESSAGING CONTROL PANEL view-model (CRM Master Build Plan §Phase 5, ask #10 — the unified
// "who-got-what"). Four ledgers already record every outbound touch, unassembled:
//   • outreach_sends     — per-recipient email status for a Space campaign send.
//   • dispatch_recipients— per-recipient send-gate outcome for a broadcast Dispatch (CRM Phase 5).
//   • email_events       — opens / clicks / bounces (the Resend webhook ledger).
//   • notification_queue — the in-flight async lane (queued / processing jobs).
// This composes them into ONE recipient ledger + KPI counts + an in-flight summary, so an operator
// can answer "what is going / went to whom" in one place. READ-ONLY and FAIL-SAFE: every read
// returns an empty result on any error (a missing table before a migration applies, a transient
// failure) so the panel never throws. Server-only. No new tables of its own.

import { createAdminClient } from '@/lib/supabase/admin'
import { listCampaigns } from '@/lib/studio/campaigns'
import { deliveryStateFromEvents, type DeliveryState } from '@/lib/email-studio/campaign-delivery'
import { readCampaignEvents, readCampaignTallies } from '@/lib/email-studio/analytics'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { dripLinkSourceTag } from '@/lib/spaces/drip-merge'
import { HOME_TZ } from '@/lib/time/home-zone'
import type { DeliveryTally } from '@/lib/email-studio/campaign-delivery'
import { audienceLabel, pickedAudienceIds } from '@/lib/messaging/audience-label'
import type { MessagingCampaignItem } from '@/lib/messaging/console'

// ── Vocabulary ──────────────────────────────────────────────────────────────────────────────────

/** The unified per-recipient status the panel shows, most-engaged last. `queued` is an in-flight job;
 *  `opened` / `clicked` / `bounced` are upgraded from email_events; the rest are send-gate outcomes. */
export type TouchStatus =
  | 'queued'
  | 'held'
  | 'sent'
  | 'delivered'
  | 'opened'
  | 'clicked'
  | 'bounced'
  | 'skipped'
  | 'suppressed'
  | 'failed'

export const TOUCH_STATUSES: readonly TouchStatus[] = [
  'queued',
  'held',
  'sent',
  'delivered',
  'opened',
  'clicked',
  'bounced',
  'skipped',
  'suppressed',
  'failed',
]

/** One recipient touch: who got what, through which surface, and where it landed. */
export interface RecipientTouch {
  id: string
  /** Which surface sent it: a Campaign (Space email) or a Dispatch (place-tree broadcast). */
  source: 'campaign' | 'dispatch'
  /** email | push. */
  channel: string
  /** The person: their email, or a member display name for a push-only row. */
  recipient: string
  status: TouchStatus
  /** The gate reason / error note, when the status carries one. */
  reason: string | null
  /** The campaign / dispatch this touch belongs to (for the "by campaign" filter + grouping). */
  refId: string | null
  refLabel: string | null
  /** ISO timestamp the touch was recorded. */
  at: string
}

/** The filters the panel supports, all optional. */
interface ControlPanelFilters {
  /** A campaign or dispatch id to scope to (the "by campaign" filter). */
  ref?: string | null
  /** A person / email substring (the "by person" filter). */
  q?: string | null
  /** A single status to scope to, or 'all' / null for every status (the "by status" filter). */
  status?: TouchStatus | 'all' | null
}

interface ControlPanelCounts {
  recipients: number
  delivered: number
  opened: number
  clicked: number
  bounced: number
  skipped: number
  inFlight: number
}

export interface ControlPanelData {
  touches: RecipientTouch[]
  counts: ControlPanelCounts
  inFlight: { pending: number; processing: number; byKind: { kind: string; count: number }[] }
  /** The campaigns + dispatches available in the "by campaign" filter. */
  refOptions: { id: string; label: string; kind: 'campaign' | 'dispatch' }[]
  filters: ControlPanelFilters
}

// How many recent recipient rows the ledger scans/shows. A recency window, not an attribution rule.
const LEDGER_LIMIT = 250

// ── Fail-safe readers over the untyped admin client (ADR-246 for not-yet-typed tables) ───────────

function db(): ReturnType<typeof createAdminClient> {
  return createAdminClient()
}

interface OutreachRow {
  id: string
  campaign_id: string | null
  email: string
  status: string
  error: string | null
  created_at: string
}

/** Recent per-recipient Space campaign sends. FAIL-SAFE to []. */
async function readOutreachSends(limit: number): Promise<OutreachRow[]> {
  try {
    const { data, error } = await db()
      .from('outreach_sends')
      .select('id, campaign_id, email, status, error, created_at')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error || !data) return []
    return data as unknown as OutreachRow[]
  } catch {
    return []
  }
}

interface DispatchRecipientRow {
  id: string
  dispatch_id: string
  profile_id: string | null
  channel: string
  status: string
  reason: string | null
  email: string | null
  created_at: string
}

/** Recent per-recipient Dispatch fan-out rows. FAIL-SAFE to [] (incl. before the table exists). */
async function readDispatchRecipients(limit: number): Promise<DispatchRecipientRow[]> {
  try {
    const handle = db() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          order: (
            col: string,
            opts: { ascending: boolean },
          ) => { limit: (n: number) => Promise<{ data: DispatchRecipientRow[] | null; error: unknown }> }
        }
      }
    }
    const { data, error } = await handle
      .from('dispatch_recipients')
      .select('id, dispatch_id, profile_id, channel, status, reason, email, created_at')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error || !data) return []
    return data
  } catch {
    return []
  }
}

/** The composite key for exact engagement attribution: `<campaignId>|<lowercased email>`. Keying by
 *  campaign id AND email (not email alone) prevents a different campaign's open from cross-attributing
 *  here, the same doctrine as lib/email-studio/analytics.ts. Pure. */
function engagementKey(campaignId: string | null | undefined, email: string): string {
  return `${campaignId ?? ''}|${email.trim().toLowerCase()}`
}

/**
 * `<campaignId>|<email>` -> that person's state for that campaign, from the webhook ledger (email_events), through
 * the ONE reading every Marketing screen shares (lib/email-studio/campaign-delivery.ts). Read BY CAMPAIGN id, paged
 * past PostgREST's 1,000-row cap: the old read asked by email with one capped page, so a 250-row ledger whose people
 * had 1,000+ events between them came back short and every row stayed at its stale `queued` (owner 2026-12-03: "Why
 * does marketing show no stats?"). FAIL-SAFE to an empty map.
 */
async function readCampaignStates(campaignIds: string[]): Promise<Map<string, DeliveryState>> {
  const out = new Map<string, DeliveryState>()
  const events = await readCampaignEvents(campaignIds)
  for (const [campaignId, byEmail] of events) {
    for (const [email, types] of byEmail) out.set(engagementKey(campaignId, email), deliveryStateFromEvents(types))
  }
  return out
}

/** A campaign row's status: the shared delivery state when the campaign has gone out (a row with no event is
 *  `held`, it never reached Resend), else the row's own send-gate status. Pure. */
export function campaignTouchStatus(rowStatus: string, state: DeliveryState | undefined, campaignSent: boolean): TouchStatus {
  const base = normalizeOutreachStatus(rowStatus)
  if (base === 'skipped' || base === 'suppressed') return base
  if (state && state !== 'held') return state === 'complained' ? 'bounced' : state
  return campaignSent && base === 'queued' ? 'held' : base
}

/** display-name map for a set of profile ids. FAIL-SAFE to an empty map. */
async function readProfileNames(profileIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const ids = [...new Set(profileIds.filter(Boolean))]
  if (ids.length === 0) return out
  try {
    const { data, error } = await db()
      .from('profiles')
      .select('id, display_name')
      .in('id', ids)
    if (error || !data) return out
    for (const r of data as unknown as { id: string; display_name: string | null }[]) {
      out.set(r.id, r.display_name ?? 'Member')
    }
    return out
  } catch {
    return out
  }
}

/** id -> title for recent published dispatches (labels + the filter dropdown). FAIL-SAFE. */
async function readDispatchLabels(limit = 100): Promise<{ id: string; label: string }[]> {
  try {
    const { data, error } = await db()
      .from('dispatches')
      .select('id, title, published_at')
      .order('published_at', { ascending: false })
      .limit(limit)
    if (error || !data) return []
    return (data as unknown as { id: string; title: string }[]).map((d) => ({ id: d.id, label: d.title }))
  } catch {
    return []
  }
}

/** The in-flight async lane: pending + processing counts, grouped by job kind. FAIL-SAFE. */
async function readInFlight(): Promise<ControlPanelData['inFlight']> {
  const empty = { pending: 0, processing: 0, byKind: [] as { kind: string; count: number }[] }
  try {
    const { data, error } = await db()
      .from('notification_queue')
      .select('kind, status')
      .in('status', ['pending', 'processing'])
      .limit(5000)
    if (error || !data) return empty
    let pending = 0
    let processing = 0
    const byKind = new Map<string, number>()
    for (const r of data as unknown as { kind: string; status: string }[]) {
      if (r.status === 'pending') pending++
      else if (r.status === 'processing') processing++
      byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + 1)
    }
    return {
      pending,
      processing,
      byKind: [...byKind.entries()].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
    }
  } catch {
    return empty
  }
}

// ── Pure helpers ─────────────────────────────────────────────────────────────────────────────────

/** Normalize a raw outreach_sends status onto the unified TouchStatus. Pure. */
export function normalizeOutreachStatus(raw: string): TouchStatus {
  const s = (raw || '').toLowerCase()
  if (s === 'delivered') return 'delivered'
  if (s === 'bounced' || s === 'bounce') return 'bounced'
  if (s === 'failed' || s === 'error') return 'failed'
  if (s === 'queued' || s === 'pending' || s === 'processing') return 'queued'
  if (s === 'suppressed') return 'suppressed'
  if (s === 'skipped') return 'skipped'
  return 'sent'
}

/** Normalize a raw dispatch_recipients status onto the unified TouchStatus. Pure. */
export function normalizeDispatchStatus(raw: string): TouchStatus {
  const s = (raw || '').toLowerCase()
  if (s === 'suppressed') return 'suppressed'
  if (s === 'skipped') return 'skipped'
  if (s === 'failed') return 'failed'
  return 'sent'
}

/** Apply the in-memory filters (person substring + status) to the assembled ledger. Pure + tested. */
export function applyTouchFilters(touches: RecipientTouch[], filters: ControlPanelFilters): RecipientTouch[] {
  const q = typeof filters.q === 'string' ? filters.q.trim().toLowerCase() : ''
  const status = filters.status && filters.status !== 'all' ? filters.status : null
  const ref = typeof filters.ref === 'string' && filters.ref.trim() ? filters.ref.trim() : null
  return touches.filter((t) => {
    if (ref && t.refId !== ref) return false
    if (status && t.status !== status) return false
    if (q) {
      const hay = `${t.recipient} ${t.refLabel ?? ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

// ── Public: assemble the panel ────────────────────────────────────────────────────────────────────

/**
 * Assemble the control panel: the unified recipient ledger (campaign sends + dispatch fan-outs,
 * engagement-upgraded from email_events), KPI counts, the in-flight async lane, and the filter
 * options. Read-only + fail-safe throughout. The CALLER (a staff-gated admin page) has authorized
 * the read; this composes service-role ledgers, never widening what an operator can see.
 */
export async function getControlPanel(filters: ControlPanelFilters = {}): Promise<ControlPanelData> {
  const [outreach, dispatchRows, campaigns, dispatchLabels, inFlight] = await Promise.all([
    readOutreachSends(LEDGER_LIMIT),
    readDispatchRecipients(LEDGER_LIMIT),
    listCampaigns(100).catch(() => []),
    readDispatchLabels(100),
    readInFlight(),
  ])

  const campaignLabel = new Map(campaigns.map((c) => [c.id, c.subject]))
  const dispatchLabel = new Map(dispatchLabels.map((d) => [d.id, d.label]))

  // Every campaign row's status comes from the delivery ledger (the one reading Marketing shares), never the
  // row's own `queued`, which the send never moves on.
  const sentCampaigns = new Set(campaigns.filter((c) => c.status === 'sent' || c.sentAt).map((c) => c.id))
  const states = await readCampaignStates(outreach.map((o) => o.campaign_id ?? '').filter(Boolean))

  const campaignTouches: RecipientTouch[] = outreach.map((o) => {
    const status = campaignTouchStatus(o.status, states.get(engagementKey(o.campaign_id, o.email)), !!o.campaign_id && sentCampaigns.has(o.campaign_id))
    return {
      id: `os_${o.id}`,
      source: 'campaign',
      channel: 'email',
      recipient: o.email,
      status,
      reason: o.error,
      refId: o.campaign_id,
      refLabel: o.campaign_id ? campaignLabel.get(o.campaign_id) ?? 'Campaign' : null,
      at: o.created_at,
    }
  })

  const names = await readProfileNames(
    dispatchRows.map((d) => d.profile_id).filter((p): p is string => Boolean(p)),
  )

  const dispatchTouches: RecipientTouch[] = dispatchRows.map((d) => ({
    id: `dr_${d.id}`,
    source: 'dispatch',
    channel: d.channel,
    recipient: d.email ?? (d.profile_id ? names.get(d.profile_id) ?? 'Member' : 'Member'),
    status: normalizeDispatchStatus(d.status),
    reason: d.reason,
    refId: d.dispatch_id,
    refLabel: dispatchLabel.get(d.dispatch_id) ?? 'Dispatch',
    at: d.created_at,
  }))

  const all = [...campaignTouches, ...dispatchTouches].sort(
    (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
  )
  const touches = applyTouchFilters(all, filters).slice(0, LEDGER_LIMIT)

  // KPI counts over the FILTERED ledger, so the tiles agree with what the table shows.
  const counts: ControlPanelCounts = {
    recipients: touches.length,
    delivered: touches.filter((t) => t.status === 'delivered' || t.status === 'opened' || t.status === 'clicked').length,
    opened: touches.filter((t) => t.status === 'opened' || t.status === 'clicked').length,
    clicked: touches.filter((t) => t.status === 'clicked').length,
    bounced: touches.filter((t) => t.status === 'bounced').length,
    skipped: touches.filter((t) => t.status === 'skipped' || t.status === 'suppressed').length,
    inFlight: inFlight.pending + inFlight.processing,
  }

  const refOptions = [
    ...campaigns.map((c) => ({ id: c.id, label: c.subject, kind: 'campaign' as const })),
    ...dispatchLabels.map((d) => ({ id: d.id, label: d.label, kind: 'dispatch' as const })),
  ]

  return { touches, counts, inFlight, refOptions, filters }
}

// ── THE SENT LOG ───────────────────────────────────────────────────────────────────────────
// WHAT WENT OUT (owner 2026-12-03: "Where can I see the marketing emails that have gone out"). One list, newest
// first, of every email Frequency sent to people on purpose:
//   - campaigns (one email to an audience), counted per PERSON from the delivery ledger through the one shared
//     reading (lib/email-studio/analytics.ts, readCampaignTallies), so these numbers match every other Marketing screen;
//   - personal outreach sequences (Daniel's one-to-one drips, LIVE-2930), which never touch the campaigns table:
//     each send is a conversation message, so a day's sends of one sequence become one row, with who got it,
//     who replied, and who clicked a link (their /q short links log every click).
// FAIL-SAFE throughout: a read that fails drops its rows, never the page.

/** One person who got a personal outreach email. */
export interface OutreachRecipient {
  name: string | null
  email: string
  sentAt: string
  conversationId: string
  replied: boolean
  clicked: boolean
}

export interface SentItem {
  kind: 'campaign' | 'outreach'
  /** Stable list key. */
  key: string
  /** The campaign id (campaign rows), for opening the email and its people. */
  campaignId: string | null
  title: string
  sentAt: string
  audience: string
  /** Campaign rows: people-level delivery numbers. Null for outreach rows. */
  tally: DeliveryTally | null
  /** Outreach rows. */
  recipients: OutreachRecipient[]
}

type SentRow = Record<string, unknown>
type SentQ = PromiseLike<{ data: SentRow[] | null; error: unknown }> & {
  eq: (c: string, v: unknown) => SentQ
  in: (c: string, v: string[]) => SentQ
  not: (c: string, op: string, v: unknown) => SentQ
  order: (c: string, o: { ascending: boolean }) => SentQ
  limit: (n: number) => SentQ
}
const sentDb = () => createAdminClient() as unknown as { from: (t: string) => { select: (c: string) => SentQ } }
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const CHUNK = 100

async function readIn(table: string, cols: string, col: string, ids: string[], extra?: (q: SentQ) => SentQ): Promise<SentRow[]> {
  const out: SentRow[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    let q = sentDb().from(table).select(cols).in(col, ids.slice(i, i + CHUNK))
    if (extra) q = extra(q)
    const { data, error } = await q
    if (!error && data) out.push(...data)
  }
  return out
}

/** Names for the people a hand-picked audience names (profile display names, contact names or emails). */
async function readPickedNames(segments: string[]): Promise<Map<string, string>> {
  const profileIds = new Set<string>()
  const contactIds = new Set<string>()
  for (const s of segments) {
    const picked = pickedAudienceIds(s)
    if (!picked) continue
    for (const id of picked.ids.slice(0, 3)) (picked.kind === 'profiles' ? profileIds : contactIds).add(id)
  }
  const names = new Map<string, string>()
  try {
    const [profiles, contacts] = await Promise.all([
      readIn('profiles', 'id, display_name', 'id', [...profileIds]),
      readIn('contacts', 'id, display_name, email', 'id', [...contactIds]),
    ])
    for (const p of profiles) if (str(p.display_name)) names.set(String(p.id), str(p.display_name)!)
    for (const c of contacts) {
      const n = str(c.display_name) ?? str(c.email)
      if (n) names.set(String(c.id), n)
    }
  } catch {
    /* fail-safe */
  }
  return names
}

/** The Pacific calendar day of an instant, for grouping a day's outreach sends. */
function pacificDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: HOME_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

/** Personal outreach sends of the platform Space's sequences, one row per sequence per Pacific day. */
async function readOutreachSentItems(): Promise<SentItem[]> {
  try {
    const rootId = await loadRootSpaceId()
    if (!rootId) return []
    const { data: seqs } = await sentDb().from('space_drip_sequences').select('id, name').eq('space_id', rootId)
    const seqRows = seqs ?? []
    if (!seqRows.length) return []
    const seqName = new Map(seqRows.map((s) => [String(s.id), str(s.name) ?? 'Outreach sequence']))
    const enrollments = await readIn('space_drip_enrollments', 'id, sequence_id, email, context, conversation_id', 'sequence_id', [...seqName.keys()], (q) =>
      q.not('conversation_id', 'is', null),
    )
    if (!enrollments.length) return []
    const convIds = enrollments.map((e) => String(e.conversation_id))
    const [messages, links] = await Promise.all([
      readIn('comms_messages', 'conversation_id, direction, is_internal, occurred_at', 'conversation_id', convIds, (q) => q.eq('is_internal', false)),
      readIn('qr_codes', 'title, scan_count', 'source_tag', [...seqName.keys()].map(dripLinkSourceTag)),
    ])
    const clickedEnrollments = new Set<string>()
    for (const l of links) {
      const m = /^Outreach (\S+) step/.exec(String(l.title ?? ''))
      if (m && Number(l.scan_count ?? 0) > 0) clickedEnrollments.add(m[1])
    }
    const byConv = new Map<string, SentRow[]>()
    for (const m of messages) {
      const k = String(m.conversation_id)
      const list = byConv.get(k) ?? []
      list.push(m)
      byConv.set(k, list)
    }

    const groups = new Map<string, SentItem>()
    for (const e of enrollments) {
      const conv = String(e.conversation_id)
      const ctx = (e.context && typeof e.context === 'object' ? e.context : {}) as SentRow
      const msgs = (byConv.get(conv) ?? []).slice().sort((a, b) => String(a.occurred_at).localeCompare(String(b.occurred_at)))
      const firstOut = msgs.find((m) => m.direction === 'outbound')
      const replied = !!firstOut && msgs.some((m) => m.direction === 'inbound' && String(m.occurred_at) > String(firstOut.occurred_at))
      for (const m of msgs) {
        if (m.direction !== 'outbound') continue
        const at = String(m.occurred_at)
        const seqId = String(e.sequence_id)
        const key = `outreach:${seqId}:${pacificDay(at)}`
        const item = groups.get(key) ?? {
          kind: 'outreach' as const,
          key,
          campaignId: null,
          title: seqName.get(seqId) ?? 'Outreach sequence',
          sentAt: at,
          audience: 'People picked from Deals, one to one',
          tally: null,
          recipients: [],
        }
        if (at < item.sentAt) item.sentAt = at
        item.recipients.push({
          name: str(ctx.name),
          email: String(e.email ?? ''),
          sentAt: at,
          conversationId: conv,
          replied,
          clicked: clickedEnrollments.has(String(e.id)),
        })
        groups.set(key, item)
      }
    }
    return [...groups.values()]
  } catch {
    return []
  }
}

/** Everything that went out, newest first (sent campaigns with people-level numbers, and outreach sends), plus
 *  every listed campaign's audience in plain words (drafts read it too). */
export async function getSentLog(
  campaigns: MessagingCampaignItem[],
  segmentNames: ReadonlyMap<string, string> = new Map(),
): Promise<{ items: SentItem[]; audienceById: Record<string, string> }> {
  const sent = campaigns.filter((c) => c.status === 'sent' && c.sentAt)
  const [tallies, names, outreach] = await Promise.all([
    readCampaignTallies(sent.map((c) => c.id)),
    readPickedNames(campaigns.map((c) => c.segment)),
    readOutreachSentItems(),
  ])
  const audienceById: Record<string, string> = {}
  for (const c of campaigns) audienceById[c.id] = audienceLabel(c.segment, names, segmentNames)
  const campaignItems: SentItem[] = sent.map((c) => {
    const tally = tallies.get(c.id) ?? null
    // An old send with neither send rows nor events still went to the count it recorded.
    const fixed = tally && tally.recipients === 0 && c.recipientCount > 0 ? { ...tally, recipients: c.recipientCount } : tally
    return {
      kind: 'campaign',
      key: `campaign:${c.id}`,
      campaignId: c.id,
      title: c.name.trim() || 'Untitled email',
      sentAt: c.sentAt as string,
      audience: audienceById[c.id],
      tally: fixed,
      recipients: [],
    }
  })
  const items = [...campaignItems, ...outreach].sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt))
  return { items, audienceById }
}
