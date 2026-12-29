// PER-SPACE CAMPAIGNS (ENTITY-SPACES-BUILD §C Phase 3, "campaign composer + schedule"). The library
// plus server actions behind the Space email composer, the per-Space analog of lib/spaces/memberships.ts.
// CRUD over the existing `campaigns` table (subject + body + status), scoped to a Space.
// `campaigns.space_id` + `campaigns.scheduled_for` (and topic) are covered by the regenerated DB
// types (ADR-246 closed), so every column is reached through the typed admin client; only the jsonb
// audience_filter keeps a narrow Json cast.
//
// TENANCY + AUTHZ (ADR-246/328/329). A Space A caller never sees or edits Space B's campaigns: every
// READ filters `space_id = spaceId`, and every read of a single campaign by id ALSO filters space_id
// so a cross-space id leaks nothing. WRITES are gated on canEditProfile (owner / admin / editor) via
// getSpaceCapabilities and re-validate the campaign belongs to the Space before mutating. Reads
// FAIL-SAFE (empty / null); writes FAIL-CLOSED on a permission miss.
//
// SHAPE: pure validation helpers (no Supabase/Next imports) so they are unit-testable, a thin IO layer
// of typed admin-client reads/writes, and the action implementations as plain async functions. This
// module has NO 'use server' directive (so it can ALSO export the pure helpers + types the surfaces
// import). The thin 'use server' wrappers the CLIENT calls live in lib/spaces/campaigns-actions.ts.
//
// SENDING is wired to the send backbone. sendSpaceCampaign(...) here resolves the audience over this
// Space's contacts and hands them to the send seam (sendSpaceCampaign from @/lib/spaces/email), which
// owns the kill-switch, daily cap, suppression, per-recipient unsubscribe, and the outreach_sends ledger.

import { createAdminClient } from '@/lib/supabase/admin'
import type { Json, TablesUpdate } from '@/lib/database.types'
import { getMyProfileId, getCallerProfile, getCachedUser } from '@/lib/auth'
import { enqueueEmail } from '@/lib/email'
import { rateLimitOk } from '@/lib/rate-limit'
import { SITE_URL } from '@/lib/site'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { isJanitor } from '@/lib/core/roles'
import { type ActionResult, ok, fail, isError } from '@/lib/action-result'
import { normalizeFollowUp, resolveAudiencePlan, type AudienceFilter } from '@/lib/spaces/audiences'
import { storedAudience } from '@/lib/spaces/stored-audience'
import { sendSpaceCampaign as sendViaSeam, SPACE_UNSUBSCRIBE_PLACEHOLDER } from '@/lib/spaces/email'
import { normalizeEmailTopic } from '@/lib/spaces/email-topics'
import type { NotificationTopic } from '@/lib/notification-preferences'
import { campaignCarriesFrequencyFooter } from '@/lib/spaces/campaign-footer'
import { spaceEmailBrand } from '@/lib/spaces/email-colors'
import { renderCampaignHtml as renderBrandedCampaignHtml } from '@/lib/spaces/campaign-html'
import { checkCampaignMonthMeter } from '@/lib/spaces/counted-meters'
import { log, briefError } from '@/lib/log'
import { scheduleSpaceEvent } from '@/lib/spaces/space-events'

// The plain-text body's render lives in lib/spaces/campaign-html.ts (EMAIL-024): the Studio shell wearing the
// Space's brand, the per-Space unsubscribe placeholder the send seam swaps per recipient, the CAN-SPAM postal
// line. Re-exported for the event broadcast action, which rides this same render + send seam.
export { renderCampaignHtml } from '@/lib/spaces/campaign-html'
import { normalizeCampaignLook, type CampaignLook } from '@/lib/spaces/campaign-look'
import { blockLayoutOf } from '@/lib/spaces/block-campaign'

// ── Types ─────────────────────────────────────────────────────────────────────────────────────

/** A campaign's lifecycle as the Space surfaces use it. `draft` = being written; `scheduled` = a
 *  send time is set (scheduled_for) but it has not gone out; `sending` = the cron holds the lease and
 *  is fanning out right now; `sent` = delivered; `failed` = the cron could not resolve or send it
 *  (why is in sendError). Unknown DB values fall back to 'draft' so a future status never reads as
 *  sent. SCAN-706: sending and failed used to fold to draft, so the owner saw a plain Draft with no
 *  reason and could edit or resend a campaign that was going out. */
export type CampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed'

/** One Space campaign as the app consumes it (camelCased). `body` is plain text (blank lines become
 *  paragraphs at send, like the global composer). scheduledFor / sentAt are ISO strings or null. */
interface SpaceCampaign {
  id: string
  subject: string
  body: string
  status: CampaignStatus
  recipientCount: number
  scheduledFor: string | null
  sentAt: string | null
  createdAt: string | null
  /** The topic tag (marketing / events / dispatches) — gates each recipient's per-topic mute (ADR-799 C). */
  topic: NotificationTopic
  /** Why a `failed` campaign did not go out (campaigns.send_error), or null. */
  sendError: string | null
  /** The Preview line the inbox shows beside the subject (campaigns.preheader), '' when unset (EMAIL-165). */
  preheader: string
}

/** The fields the composer can set on create / update. Both optional on update; subject is required
 *  on create (validated). */
export interface CampaignInput {
  subject: string
  body: string
  /** The topic tag; absent -> 'marketing' (the pre-topic default). */
  topic?: NotificationTopic
  /** Who it is for. Saved with the draft, so reopening it never falls back to everyone (LIVE-4735). */
  filter?: AudienceFilter
  /** The Preview line (campaigns.preheader), absent leaves it as it is (EMAIL-165). */
  preheader?: string
}

const MAX_SUBJECT_LEN = 200
const MAX_BODY_LEN = 50_000
const MAX_PREHEADER_LEN = 150

const STATUSES: readonly CampaignStatus[] = ['draft', 'scheduled', 'sending', 'sent', 'failed'] as const

// ── PURE: validation / normalization (no IO, testable) ──────────────────────────────────────────

/** Trim + length-cap a subject; returns '' if absent/blank (the caller rejects an empty subject on
 *  create). Pure. */
export function normalizeSubject(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, MAX_SUBJECT_LEN) : ''
}

/** One line, trimmed and capped: the Preview line an inbox shows beside the subject (EMAIL-165). Pure. */
function normalizePreheader(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PREHEADER_LEN) : ''
}

/** Length-cap a body, preserving internal newlines (blank lines become paragraphs at send). Pure. */
export function normalizeBody(raw: unknown): string {
  return typeof raw === 'string' ? raw.slice(0, MAX_BODY_LEN) : ''
}

/** A campaign nobody may edit, schedule or resend: it has gone out, or the cron is sending it right
 *  now (SCAN-706). A `failed` campaign stays open so the owner can fix the audience and try again. */
export function isLocked(status: CampaignStatus): boolean {
  return status === 'sent' || status === 'sending'
}

function lockedMessage(status: CampaignStatus): string {
  return status === 'sending'
    ? 'This campaign is going out right now.'
    : 'This campaign has already gone out.'
}

/** Coerce a DB status string to a known CampaignStatus; unknown -> 'draft' (never reads as sent). */
export function toCampaignStatus(raw: unknown): CampaignStatus {
  return typeof raw === 'string' && (STATUSES as readonly string[]).includes(raw)
    ? (raw as CampaignStatus)
    : 'draft'
}

/** Parse a schedule time to an ISO string in the FUTURE, or null if it is missing / unparseable /
 *  in the past / a zone-less wall time. Pure (takes `now` for testability). A past or invalid time
 *  fails closed to null so a schedule can never silently send immediately; a zone-less string fails
 *  closed too, because the client is the only side that knows the owner's zone and must convert
 *  before calling (SCAN-702). */
export function parseScheduleTime(raw: unknown, now: Date = new Date()): string | null {
  if (typeof raw !== 'string' && !(raw instanceof Date)) return null
  // A string names an INSTANT only when it ends in a zone: `Z` or a `+HH:MM` / `-HHMM` offset. A
  // bare datetime-local wall time (`2026-06-21T14:30`) has none, and `new Date` on the server
  // reads it as UTC, hours off from what the owner picked. Refuse it; the client converts.
  if (typeof raw === 'string' && !/(Z|[+-]\d{2}:?\d{2})$/i.test(raw.trim())) return null
  const d = raw instanceof Date ? raw : new Date(raw)
  const ms = d.getTime()
  if (!Number.isFinite(ms)) return null
  if (ms <= now.getTime()) return null
  return d.toISOString()
}

// ── IO: the typed admin-client seam (campaigns.space_id/scheduled_for are in the types; ADR-246 closed) ──

// The `campaigns` columns the Space surfaces read.
const CAMPAIGN_COLS =
  'id, subject, body, status, recipient_count, scheduled_for, sent_at, created_at, space_id, topic, send_error, preheader'

type CampaignRow = {
  id: string
  subject: string
  body: string | null
  status: string
  recipient_count: number | null
  scheduled_for: string | null
  sent_at: string | null
  created_at: string | null
  space_id: string | null
  topic: string | null
  send_error?: string | null
  preheader?: string | null
}

/** The typed `campaigns` query builder. */
function campaignsTable() {
  return createAdminClient().from('campaigns')
}

/** Map a DB row to a typed SpaceCampaign. */
function mapCampaign(r: CampaignRow): SpaceCampaign {
  return {
    id: r.id,
    subject: r.subject,
    body: r.body ?? '',
    status: toCampaignStatus(r.status),
    recipientCount: typeof r.recipient_count === 'number' ? r.recipient_count : 0,
    scheduledFor: r.scheduled_for ?? null,
    sentAt: r.sent_at ?? null,
    createdAt: r.created_at ?? null,
    topic: normalizeEmailTopic(r.topic),
    sendError: typeof r.send_error === 'string' && r.send_error ? r.send_error : null,
    preheader: r.preheader ?? '',
  }
}

/** Read one campaign by id, PINNED to a Space (so a cross-space id resolves to null). Service-role;
 *  FAIL-SAFE to null. */
async function readCampaign(id: string, spaceId: string): Promise<CampaignRow | null> {
  try {
    const { data, error } = await campaignsTable()
      .select(CAMPAIGN_COLS)
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) return null
    return data
  } catch {
    return null
  }
}

/** EMAIL-193: whether a campaign keeps its words in blocks (a designed email). Read on its own; fail-safe to false. */
async function hasBlocks(id: string, spaceId: string): Promise<boolean> {
  try {
    const { data } = await campaignsTable().select('block_json').eq('id', id).eq('space_id', spaceId).maybeSingle()
    return blockLayoutOf(data?.block_json) !== null
  } catch {
    return false
  }
}

/** EMAIL-168: a campaign's look, read ON ITS OWN (not in CAMPAIGN_COLS) so a database that does not have the
 *  column yet reads as Theme instead of failing every campaign read. FAIL-SAFE to 'theme'. */
async function readCampaignLook(id: string, spaceId: string): Promise<CampaignLook> {
  try {
    const { data, error } = await campaignsTable().select('look').eq('id', id).eq('space_id', spaceId).maybeSingle()
    if (error || !data) return 'theme'
    return normalizeCampaignLook(data.look)
  } catch {
    return 'theme'
  }
}

/** The look of one of this Space's campaigns, for the writer (EMAIL-168). Editor gated; 'theme' otherwise. */
export async function getSpaceCampaignLook(spaceId: string, id: string): Promise<CampaignLook> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return 'theme'
  return readCampaignLook(id, spaceId)
}

/** Set a draft's look, Theme or Plain (EMAIL-168). Editor gated, pinned to the Space, and only while the
 *  campaign can still be edited, so a send in flight never changes look underneath it. Fail-closed. */
export async function setSpaceCampaignLook(spaceId: string, id: string, look: CampaignLook): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  try {
    const { data, error } = await campaignsTable()
      .update({ look: normalizeCampaignLook(look) })
      .eq('id', id)
      .eq('space_id', spaceId)
      .in('status', SENDABLE_STATUSES)
      .select('id')
    if (error || !data || data.length === 0) return fail('Could not change the look. Try again.')
    return ok()
  } catch {
    return fail('Could not change the look. Try again.')
  }
}

/**
 * True when a campaign is a DESIGNED email: its words live in blocks (block_json) and the plain body is
 * empty. Those open in the email designer on the Marketing page, never in the plain writer, which would
 * show them blank. Read on its own and fail-safe (false), like readCampaignLook.
 */
export async function isDesignedCampaign(id: string, spaceId: string): Promise<boolean> {
  try {
    const { data, error } = await campaignsTable()
      .select('body, block_json')
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) return false
    return !(data.body ?? '').trim() && data.block_json != null
  } catch {
    return false
  }
}

// ── Shared authz: resolve the Space + the editor gate in one place ──────────────────────────────

/** Resolve a Space and check the caller may EDIT it (owner / admin / editor) AND that the Space's plan
 *  includes campaigns. Returns ok, or an ActionResult error to return. Centralizes both write gates so
 *  every mutation fails closed identically.
 *
 *  🔴 THE PLAN CHECK LIVES HERE, not on the surface (ADR-914). Campaigns are one of the three walls in
 *  the value ladder, and a wall enforced only where it renders is not a wall — every one of these
 *  actions is directly callable. Putting it at the single chokepoint every mutation already passes
 *  through means a new campaign action cannot forget it.
 *
 *  ADR-1709 (LIVE-751): the gate's code floor is free; campaigns are metered instead (2 a month with a
 *  Frequency footer on the free Space, counted at schedule and send by checkCampaignMonthMeter). The
 *  gate stays so an operator override that raises it still binds. Reading it is deliberately
 *  NOT gated (listSpaceCampaigns is untouched), so a free Space sees the surface and what it does
 *  rather than a locked door: a used feature with a ceiling converts, a locked preview does not.
 *
 *  Inert until the grace window closes — `featureAllowed` short-circuits to granted while
 *  featureGatesLive() is false, and that resolver is fail-safe to false on any error. */
async function requireSpaceEditor(spaceId: string): Promise<{ ok: true } | ActionResult<never>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage your campaigns.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile) return fail('You do not have permission to manage campaigns for this space.')
  const [{ featureAllowed }, { featureGatesLive }, { asSpacePlan }] = await Promise.all([
    import('@/lib/pricing/gates'),
    import('@/lib/pricing/settings'),
    import('@/lib/pricing/plans'),
  ])
  const allowed = await featureAllowed(
    'space_campaigns',
    { plan: asSpacePlan(space.plan) },
    { gatesLive: await featureGatesLive() },
  )
  // LIVE-822: a staff comp Space clears the gate at Collective. Read only on a refusal.
  const waived = allowed ? false : await (await import('@/lib/pricing/space-allowance')).spaceLimitsWaived(spaceId)
  if (!allowed && !waived) {
    return fail('Campaigns come with Business. You can still email your people directly from this Space.')
  }
  return { ok: true }
}

// ── PUBLIC SERVER ACTIONS (all gated / validated server-side) ──────────────────────────────────

/**
 * A Space's campaigns, newest first. Gated on canEditProfile (owner / admin / editor) OR a platform
 * janitor previewing as staff (so the staff preview reads the real list). FAIL-SAFE to [] for an
 * anonymous / unauthorized caller or any error. Filters space_id, so it only ever returns THIS
 * Space's campaigns.
 */
export async function listSpaceCampaigns(spaceId: string): Promise<SpaceCampaign[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  try {
    const { data, error } = await campaignsTable()
      .select(CAMPAIGN_COLS)
      .eq('space_id', spaceId)
      .order('created_at', { ascending: false })
    if (error || !data) return []
    return data.map(mapCampaign)
  } catch {
    return []
  }
}

/**
 * Create a draft campaign in a Space. Gated on canEditProfile. Requires a non-empty subject; the body
 * may be empty (the owner can fill it in the editor). Stamps space_id + created_by + status 'draft'.
 * Returns the new campaign id. Fail-closed on permission / validation.
 */
export async function createSpaceCampaign(
  spaceId: string,
  input: CampaignInput,
): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate

  const subject = normalizeSubject(input.subject)
  if (!subject) return fail('Give your campaign a subject.')
  const body = normalizeBody(input.body)

  const profileId = await getMyProfileId()
  try {
    const { data, error } = await campaignsTable()
      .insert([
        {
          space_id: spaceId,
          subject,
          body,
          status: 'draft',
          created_by: profileId,
          topic: normalizeEmailTopic(input.topic),
          preheader: normalizePreheader(input.preheader),
          ...(input.filter ? { audience_filter: input.filter as Json } : {}),
        },
      ])
      .select(CAMPAIGN_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not create the campaign. Try again.')
    return ok({ id: data.id })
  } catch {
    return fail('Could not create the campaign. Try again.')
  }
}

/**
 * Update a draft campaign's subject / body. Gated on canEditProfile AND the campaign belonging to the
 * Space (re-read pinned to space_id). A SENT campaign is immutable (you can't edit something already
 * delivered). Fail-closed.
 */
export async function updateSpaceCampaign(
  spaceId: string,
  id: string,
  input: Partial<CampaignInput>,
): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate

  const existing = await readCampaign(id, spaceId)
  if (!existing) return fail('Campaign not found.')
  if (isLocked(toCampaignStatus(existing.status)))
    return fail(`${lockedMessage(toCampaignStatus(existing.status))} It cannot be edited.`)

  const patch: TablesUpdate<'campaigns'> = {}
  if (input.subject !== undefined) {
    const subject = normalizeSubject(input.subject)
    if (!subject) return fail('Give your campaign a subject.')
    patch.subject = subject
  }
  if (input.body !== undefined) patch.body = normalizeBody(input.body)
  if (input.topic !== undefined) patch.topic = normalizeEmailTopic(input.topic)
  if (input.filter !== undefined) patch.audience_filter = input.filter as Json
  if (input.preheader !== undefined) patch.preheader = normalizePreheader(input.preheader)
  if (Object.keys(patch).length === 0) return ok()

  // The status read above is not a lock: the send may start in between. The write itself only lands on a
  // row that is still open, so a campaign going out is never changed underneath its send.
  try {
    const { data, error } = await campaignsTable()
      .update(patch)
      .eq('id', id)
      .eq('space_id', spaceId)
      .in('status', SENDABLE_STATUSES)
      .select('id')
      .maybeSingle()
    if (error) return fail('Could not save the campaign. Try again.')
    if (!data) return fail(`${MOVED_ON} It cannot be edited.`)
  } catch {
    return fail('Could not save the campaign. Try again.')
  }
  return ok()
}

/**
 * Schedule a campaign to send at `when` (an ISO string or Date, must be in the future). Gated on
 * canEditProfile AND the campaign belonging to the Space. Sets scheduled_for + status 'scheduled' and
 * PERSISTS the chosen audience (`filter`) so the scheduled-send cron can resolve recipients with no
 * live picker. A past / unparseable time is rejected (fail-closed) so a schedule never silently sends
 * now. A sent campaign cannot be re-scheduled.
 *
 * The scheduled-send cron (lib/spaces/campaigns-send-due.ts, R4) picks up due scheduled campaigns
 * (scheduled_for in the past, status 'scheduled'), claims each exactly once, resolves the stored
 * audience_filter, and delivers. This action only records the intent; it never sends.
 */
export async function scheduleSpaceCampaign(
  spaceId: string,
  id: string,
  when: string | Date,
  filter: AudienceFilter = {},
): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate

  const existing = await readCampaign(id, spaceId)
  if (!existing) return fail('Campaign not found.')
  if (isLocked(toCampaignStatus(existing.status)))
    return fail(`${lockedMessage(toCampaignStatus(existing.status))} It cannot be scheduled.`)
  if (!normalizeSubject(existing.subject)) return fail('Give your campaign a subject before scheduling.')
  // EMAIL-193: a designed email keeps its words in blocks, so blocks count as written; the cron compiles them.
  if (!normalizeBody(existing.body ?? '').trim() && !(await hasBlocks(id, spaceId)))
    return fail('Write your campaign before scheduling.')

  const iso = parseScheduleTime(when)
  if (!iso) return fail('Pick a send time in the future.')

  // Campaigns a month (space_campaigns_month, LIVE-751). Rescheduling one already scheduled holds its place.
  const meter = await checkCampaignMonthMeter(spaceId, {
    alreadyCounted: toCampaignStatus(existing.status) === 'scheduled',
  })
  if (!meter.ok) return fail(meter.error)

  // Only a row still open may go back to 'scheduled'. Without the status in the write, a schedule racing
  // a send would flip a 'sending' or 'sent' row back and the cron would send the campaign a second time.
  try {
    const { data, error } = await campaignsTable()
      .update({ scheduled_for: iso, status: 'scheduled', audience_filter: filter as Json, send_error: null })
      .eq('id', id)
      .eq('space_id', spaceId)
      .in('status', SENDABLE_STATUSES)
      .select('id')
      .maybeSingle()
    if (error) return fail('Could not schedule the campaign. Try again.')
    if (!data) return fail(`${MOVED_ON} It cannot be scheduled.`)
  } catch {
    return fail('Could not schedule the campaign. Try again.')
  }
  return ok()
}

/**
 * Cancel a scheduled campaign: it goes back to a draft with no send time, so nothing goes out until the
 * owner sends or schedules it again. Gated on canEditProfile. The write only matches a row that is still
 * 'scheduled', so a cancel that loses the race to the cron says so instead of pretending it worked.
 */
export async function cancelScheduledSpaceCampaign(spaceId: string, id: string): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const existing = await readCampaign(id, spaceId)
  if (!existing) return fail('Campaign not found.')
  try {
    const { data, error } = await campaignsTable()
      .update({ status: 'draft', scheduled_for: null })
      .eq('id', id)
      .eq('space_id', spaceId)
      .eq('status', 'scheduled')
      .select('id')
      .maybeSingle()
    if (error) return fail('Could not cancel the send. Try again.')
    if (!data) return fail('This campaign is no longer waiting to send. Refresh to see where it is.')
  } catch {
    return fail('Could not cancel the send. Try again.')
  }
  return ok()
}

/**
 * Copy a campaign as a new draft (EMAIL-157, screen D2g "Duplicate"). Any status may be copied: the copy is
 * a fresh draft with the same subject, words, kind and saved audience, and nothing sends until the owner
 * sends or schedules it through the usual checks. Gated on canEditProfile; the source is pinned to the Space.
 */
export async function duplicateSpaceCampaign(spaceId: string, id: string): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const existing = await readCampaign(id, spaceId)
  if (!existing) return fail('Campaign not found.')
  const plan = await readSendPlan(id, spaceId)
  return createSpaceCampaign(spaceId, {
    subject: existing.subject,
    body: existing.body ?? '',
    preheader: existing.preheader ?? '',
    topic: normalizeEmailTopic(existing.topic),
    ...(plan ? { filter: storedAudience(plan.audience_filter) } : {}),
  })
}

/**
 * A follow-up to a SENT email (EMAIL-221, canvas D8c "Email these 38 people", D8d / P8e "Send it again to people who
 * did not click"). A new draft aimed at the first email's own people (the `followUp` audience facet, read from its
 * ledger at send time). `copy` keeps the first email's words, design, look, preview line and topic under a fresh
 * subject; otherwise the draft starts empty. Gated on canEditProfile and pinned to the Space; the source must have
 * gone out. It only makes a draft: nothing sends until the writer reviews and sends it, through every usual gate.
 */
export async function followUpSpaceCampaign(
  spaceId: string,
  sourceId: string,
  input: { who: 'quiet' | 'clicked' | 'almost'; link: string | null; subject: string; copy: boolean; body?: string },
): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const source = await readCampaign(sourceId, spaceId)
  if (!source || (source.status !== 'sent' && source.status !== 'sending')) return fail('Only an email that went out can be followed up.')
  const subject = normalizeSubject(input.subject)
  if (!subject) return fail('Give it a subject.')
  const followUp = normalizeFollowUp({ campaign: sourceId, who: input.who, link: input.link })
  if (!followUp) return fail('Pick who it goes to.')
  const created = await createSpaceCampaign(spaceId, {
    subject,
    // EMAIL-235: the nudge sheet hands its own short note in (never with copy: that keeps the first email's words).
    body: input.copy ? source.body ?? '' : (input.body ?? '').slice(0, 2000),
    preheader: input.copy ? source.preheader ?? '' : '',
    topic: normalizeEmailTopic(source.topic),
    filter: { followUp },
  })
  if (isError(created) || !input.copy) return created
  try {
    const { data } = await campaignsTable().select('block_json, look').eq('id', sourceId).eq('space_id', spaceId).maybeSingle()
    if (data && (data.block_json != null || data.look)) {
      await campaignsTable()
        .update({ ...(data.block_json != null ? { block_json: data.block_json } : {}), ...(data.look ? { look: normalizeCampaignLook(data.look) } : {}) })
        .eq('id', created.data.id)
        .eq('space_id', spaceId)
        .eq('status', 'draft')
    }
  } catch {
    // The draft keeps the words; a design that did not copy is redrawn in the writer.
  }
  return created
}

/**
 * Delete a draft (EMAIL-157, screen D2g "Delete"). Only a draft or a campaign that did not send may go: the
 * write itself matches only those statuses, so a campaign that started sending in between is never removed.
 * Gated on canEditProfile and pinned to the Space.
 */
export async function deleteSpaceDraftCampaign(spaceId: string, id: string): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  try {
    const { data, error } = await campaignsTable()
      .delete()
      .eq('id', id)
      .eq('space_id', spaceId)
      .in('status', ['draft', 'failed'])
      .select('id')
      .maybeSingle()
    if (error) return fail('Could not delete the draft. Try again.')
    if (!data) return fail('Only a draft can be deleted. Refresh to see where this email is.')
  } catch {
    return fail('Could not delete the draft. Try again.')
  }
  return ok()
}

/** One campaign the owner can still write: a draft or a failed one, with its text. Null for anything
 *  else (another Space's id, a scheduled or sent campaign, a caller who may not edit). */
export async function loadEditableSpaceCampaign(
  spaceId: string,
  id: string,
): Promise<(SpaceCampaign & { filter: AudienceFilter }) | null> {
  const profileId = await getMyProfileId()
  const space = profileId ? await getSpaceById(spaceId) : null
  if (!space) return null
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile) return null
  const row = await readCampaign(id, spaceId)
  if (!row) return null
  const campaign = mapCampaign(row)
  if (campaign.status !== 'draft' && campaign.status !== 'failed') return null
  // The saved audience comes back with it. If it cannot be read, do not open: an editor that quietly fell
  // back to everyone would widen the send.
  const plan = await readSendPlan(id, spaceId)
  return plan ? { ...campaign, filter: storedAudience(plan.audience_filter) } : null
}

/**
 * Send the editor one copy of what they are writing, to their own address (LIVE-4735). Gated on
 * canEditProfile. It renders exactly as the campaign will, touches no contact, and saves nothing. Its
 * unsubscribe link opens the Space's page, because a test has no contact to unsubscribe.
 */
export async function sendSpaceCampaignTest(
  spaceId: string,
  input: Pick<CampaignInput, 'subject' | 'body' | 'preheader'> & { look?: CampaignLook },
): Promise<ActionResult<{ to: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const subject = normalizeSubject(input.subject)
  const body = normalizeBody(input.body)
  if (!subject || !body.trim()) return fail('Add a subject and a message before sending a test.')

  const user = await getCachedUser()
  if (!user?.email) return fail('We could not find an email on your account to send the test to.')
  if (!(await rateLimitOk('space-campaign-test', `${spaceId}:${user.id}`, 20, '1 h'))) {
    return fail('That is a lot of tests. Try again in an hour.')
  }
  const space = await getSpaceById(spaceId)
  const html = renderBrandedCampaignHtml(body, {
    brand: space ? spaceEmailBrand(space) : undefined,
    sentWithFrequency: campaignCarriesFrequencyFooter(space?.plan),
    preheader: normalizePreheader(input.preheader),
    look: normalizeCampaignLook(input.look),
  })
    .split(SPACE_UNSUBSCRIBE_PLACEHOLDER)
    .join(`${SITE_URL}/spaces/${encodeURIComponent(space?.slug ?? '')}`)
  try {
    await enqueueEmail({ to: user.email, subject: `[Test] ${subject}`, html, text: body })
  } catch {
    return fail('Could not send the test. Try again.')
  }
  return ok({ to: user.email })
}

/**
 * Send a campaign now to a resolved audience. Gated on canEditProfile AND the campaign belonging to
 * the Space. Resolves the recipients over the Space's own contacts (resolveAudience), then hands them
 * to the send seam (sendSpaceCampaign from @/lib/spaces/email).
 *
 * The send seam owns suppression, per-recipient unsubscribe, the kill-switch (isSpaceEmailEnabled),
 * and the per-Space daily cap. Before the seam runs, the row is claimed as 'sending' (LIVE-2329) so a
 * second send of the same campaign is refused; on a successful send this action stamps status='sent' +
 * sent_at (a failed stamp is logged). Fail-closed on any gate / validation miss.
 */
export async function sendSpaceCampaign(
  spaceId: string,
  id: string,
  filter: AudienceFilter = {},
): Promise<ActionResult<{ recipientCount: number; notReached?: number }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate

  const existing = await readCampaign(id, spaceId)
  if (!existing) return fail('Campaign not found.')
  if (isLocked(toCampaignStatus(existing.status)))
    return fail(lockedMessage(toCampaignStatus(existing.status)))
  if (!normalizeSubject(existing.subject)) return fail('Give your campaign a subject before sending.')
  if (!normalizeBody(existing.body).trim()) return fail('Write your campaign before sending.')

  // Campaigns a month (space_campaigns_month, LIVE-751). Sending one already scheduled holds its place.
  const meter = await checkCampaignMonthMeter(spaceId, {
    alreadyCounted: toCampaignStatus(existing.status) === 'scheduled',
  })
  if (!meter.ok) return fail(meter.error)

  // Resolve the recipients over THIS Space's contacts (the exact shape the send seam consumes), AND
  // the topic that audience forces. One call, because the two must never drift apart: a MEMBER-SEGMENT
  // audience (a tier, a circle, an event's RSVPs — LIVE-293) always rides `marketing`, the strictest
  // consent bar, whatever topic the composer picked. The rule lives in the resolver so no send path can
  // reach the recipients without it.
  const { recipients, topic, unreadable } = await resolveAudiencePlan(spaceId, filter, existing.topic)
  if (unreadable) return fail('We could not read the whole audience, so nothing was sent. Try again in a moment.')
  if (recipients.length === 0)
    return fail('No one matched that audience yet. Add contacts or pick a different filter.')

  // Hand the resolved recipients to the send seam: it owns the kill-switch (fail-closed if email is
  // off), the per-Space daily cap, suppression filtering, the per-recipient RFC 8058 one-click
  // unsubscribe, and the outreach_sends ledger. The body's SPACE_UNSUBSCRIBE_PLACEHOLDER is swapped
  // for each recipient's own unsubscribe URL inside the seam.
  // The body wears the Space's brand (its palette, wordmark and logo) and, on a free plan, the quiet
  // "Sent with Frequency" line (EMAIL-024).
  const sender = await getSpaceById(spaceId)
  const look = await readCampaignLook(id, spaceId)

  // LIVE-2329: CLAIM the row before a single email goes out. The status read above is not a lock: two
  // tabs, a double press, or Send now racing the scheduled-send cron all pass it. This conditional
  // update flips the row to 'sending' only while it is still sendable, so exactly one caller gets the
  // row back and sends; the other is refused. It stamps the same lease the cron takes, so a send that
  // dies part way reads as stalled, not live.
  // The claim also saves the audience and a send time of now. If this process dies part way, the
  // scheduled-send cron finds the expired lease and finishes the send through the ledger, to the people
  // the owner chose and nobody twice. Before this a Send now that died stayed 'sending' for good.
  const prior = await readSendPlan(id, spaceId)
  if (!prior) return fail('We could not start this send. Try again in a moment.')
  const priorStatus = existing.status
  const release = () => releaseCampaignClaim(id, spaceId, { status: priorStatus, ...prior })
  const claim = await claimCampaignForSend(id, spaceId, filter)
  if (claim === 'error') return fail('We could not start this send. Try again in a moment.')
  if (claim === 'taken') return fail(lockedMessage('sending'))

  let res: Awaited<ReturnType<typeof sendViaSeam>>
  try {
    res = await sendViaSeam(spaceId, {
      campaignId: id,
      subject: existing.subject,
      html: renderBrandedCampaignHtml(existing.body ?? '', {
        brand: sender ? spaceEmailBrand(sender) : undefined,
        sentWithFrequency: campaignCarriesFrequencyFooter(sender?.plan),
        preheader: existing.preheader ?? '',
        look,
      }),
      topic,
      recipients,
    })
  } catch (err) {
    log.error('spaces.campaign_send.seam_threw', { id, spaceId, error: briefError(err) })
    await release()
    return fail('The send did not go out. Try again in a moment.')
  }
  // Nothing went out: hand the row back to its old status so the owner can fix it and retry.
  if (isError(res)) {
    await release()
    return res
  }

  // SCAN-704: a campaign whose every recipient was suppressed (no opt-in yet) delivered nothing. It
  // is not sent; say so instead of stamping it and telling the owner it is on its way.
  if (!res.data.sent) {
    await release()
    return fail('Nobody on this list has opted in to email yet, so nothing was sent.')
  }

  // Stamp the campaign as sent with how many it reached. The emails already went out, so a failed write
  // does not surface as a send failure, but it is logged: the row stays 'sending' (never sendable
  // again) and the log is how an operator finds it. recipient_count is what the campaign list and the
  // Marketing Sent column print; without it every sent campaign reads 0 (SCAN-705).
  try {
    const { error } = await campaignsTable()
      .update({ status: 'sent', sent_at: new Date().toISOString(), recipient_count: res.data.sent })
      .eq('id', id)
      .eq('space_id', spaceId)
    if (error) log.error('spaces.campaign_send.stamp_failed', { id, spaceId, error: briefError(error) })
  } catch (err) {
    log.error('spaces.campaign_send.stamp_failed', { id, spaceId, error: briefError(err) })
  }

  scheduleSpaceEvent('space.campaign_sent', { spaceId, recipientCount: res.data.sent }) // LIVE-2335
  return ok({ recipientCount: res.data.sent, ...(res.data.notReached ? { notReached: res.data.notReached } : {}) })
}

/** The statuses a campaign may be sent from by hand (LIVE-2329). 'sending' and 'sent' are absent, so a
 *  second claim on a row someone else holds or already sent matches nothing. */
const SENDABLE_STATUSES = ['draft', 'scheduled', 'failed']

/** The refusal when a write finds the row already taken by a send. */
const MOVED_ON = 'This campaign is going out or has already gone out.'

/** The schedule and audience a campaign holds before a send claims it, so a send that reached nobody can
 *  put them back. Null when the read fails, and then nothing is sent. */
async function readSendPlan(
  id: string,
  spaceId: string,
): Promise<{ scheduled_for: string | null; audience_filter: Json } | null> {
  try {
    const { data, error } = await campaignsTable()
      .select('scheduled_for, audience_filter')
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) return null
    return { scheduled_for: data.scheduled_for ?? null, audience_filter: data.audience_filter ?? null }
  } catch {
    return null
  }
}

/** Atomically take a campaign for sending: flip it to 'sending' where it is still sendable and return
 *  whether this caller won. 'taken' means another send holds it or it has gone out; 'error' means the
 *  write itself failed, so nothing is sent. */
async function claimCampaignForSend(id: string, spaceId: string, filter: AudienceFilter): Promise<'claimed' | 'taken' | 'error'> {
  const now = new Date().toISOString()
  try {
    const { data, error } = await campaignsTable()
      .update({ status: 'sending', sending_started_at: now, scheduled_for: now, audience_filter: filter as Json })
      .eq('id', id)
      .eq('space_id', spaceId)
      .in('status', SENDABLE_STATUSES)
      .select('id')
      .maybeSingle()
    if (error) {
      log.error('spaces.campaign_send.claim_failed', { id, spaceId, error: briefError(error) })
      return 'error'
    }
    return data ? 'claimed' : 'taken'
  } catch (err) {
    log.error('spaces.campaign_send.claim_failed', { id, spaceId, error: briefError(err) })
    return 'error'
  }
}

/** Put a claimed campaign back to the status, schedule and audience it had before the claim, after a send that delivered
 *  nothing, so the owner can retry. Only a row still 'sending' is touched. A failed write is logged. */
async function releaseCampaignClaim(
  id: string,
  spaceId: string,
  before: { status: string; scheduled_for: string | null; audience_filter: Json },
): Promise<void> {
  try {
    const { error } = await campaignsTable()
      .update({ ...before, sending_started_at: null })
      .eq('id', id)
      .eq('space_id', spaceId)
      .eq('status', 'sending')
    if (error) log.error('spaces.campaign_send.release_failed', { id, spaceId, error: briefError(error) })
  } catch (err) {
    log.error('spaces.campaign_send.release_failed', { id, spaceId, error: briefError(err) })
  }
}

/** EMAIL-200: the stored platform audience (`segment`) of one email on this Space. Callers gate first (the Email app
 *  reads it only for the root Space, after its editor gate). Null when unreadable. */
export async function readCampaignSegment(spaceId: string, id: string): Promise<string | null> {
  const { data } = await createAdminClient().from('campaigns').select('segment').eq('id', id).eq('space_id', spaceId).maybeSingle()
  return (data as { segment: string | null } | null)?.segment ?? null
}

/** EMAIL-200: store a platform audience on a draft of this Space. Callers gate first (writerGate) and check the key
 *  is offered. Only a draft or failed email changes; anything scheduled or sent is left alone. */
export async function setDraftCampaignSegment(spaceId: string, id: string, segment: string): Promise<ActionResult> {
  const { data, error } = await createAdminClient()
    .from('campaigns')
    .update({ segment })
    .eq('id', id)
    .eq('space_id', spaceId)
    .in('status', ['draft', 'failed'])
    .select('id')
  if (error) return fail('Could not change the list.')
  if (!data || data.length === 0) return fail('Only a draft can change its list.')
  return ok()
}

/** EMAIL-218 (D5d / P6d): hand a Frequency email (the root Space) to the people who approve. Draft to ready only;
 *  ready never sends (lib/outbound/approvals isSendable), and an edit takes it back to draft (EMAIL-081). Callers
 *  gate first (writerGate, the root Space). True when it is waiting now, including when it already was. */
export async function markCampaignAwaitingApproval(spaceId: string, id: string): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient()
      .from('campaigns')
      .update({ approval_status: 'ready' })
      .eq('id', id)
      .eq('space_id', spaceId)
      .eq('status', 'draft')
      .in('approval_status', ['draft', 'ready'])
      .select('id')
    return !error && Array.isArray(data) && data.length > 0
  } catch (err) {
    log.error('spaces.campaign_approval.ask_failed', { id, spaceId, error: briefError(err) })
    return false
  }
}

/** EMAIL-218: one email's place on the approval spine ('draft', 'ready', ...). Callers gate first. Null if unreadable. */
export async function readCampaignApproval(spaceId: string, id: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient().from('campaigns').select('approval_status').eq('id', id).eq('space_id', spaceId).maybeSingle()
    return data?.approval_status ?? null
  } catch {
    return null
  }
}

/** EMAIL-218: the drafts on this Space someone asked to have approved, oldest first. Callers gate first (Home reads
 *  it for the root Space's approvers only). FAIL-SAFE to []. */
export async function listCampaignsAwaitingApproval(spaceId: string): Promise<{ id: string; subject: string }[]> {
  try {
    const { data, error } = await createAdminClient()
      .from('campaigns')
      .select('id, subject')
      .eq('space_id', spaceId)
      .eq('status', 'draft')
      .eq('approval_status', 'ready')
      .order('created_at', { ascending: true })
    if (error || !data) return []
    return data.map((r) => ({ id: r.id, subject: r.subject ?? '' }))
  } catch {
    return []
  }
}

/** EMAIL-218: who can approve Frequency's own emails (the approver gate: admin or janitor web role), first names
 *  for "Ask Emily to approve". FAIL-SAFE to []. */
export async function listEmailApprovers(): Promise<{ id: string; name: string }[]> {
  try {
    const { data, error } = await createAdminClient()
      .from('profiles')
      .select('id, display_name, web_role')
      .in('web_role', ['admin', 'janitor'])
      .order('web_role', { ascending: true })
    if (error || !data) return []
    return data.map((r) => ({ id: r.id, name: String(r.display_name ?? '').trim().split(/\s+/)[0] || 'An admin' }))
  } catch {
    return []
  }
}
