'use server'


import { splitDisplayName } from '@/lib/email-studio/personalize'
import { resolveDataBlockRefs } from '@/lib/email-studio/data-blocks'
import { parseTestRecipient } from '@/lib/email-studio/test-recipient'
import { rateLimitOk } from '@/lib/rate-limit'
import { upgradeLayout, type NodeLayout } from '@/lib/entity-blocks/node-tree'
import { renderPathEnabled } from '@/lib/platform-flags'
import { parseEmailRenderLayout } from '@/lib/email-studio/render-layout'
import { getSpaceCampaignLook } from '@/lib/spaces/campaigns'
import { checkOutgoingEmail } from '@/lib/email-studio/send-check'

// PER-SPACE BLOCK-EMAIL DRAFTS (Email in the Business CRM, P1 · deliverable 2 — the Marketing editor's data
// seam). The space-scoped analog of app/(main)/admin/email-studio/actions.ts: the read + write actions behind
// the Marketing tab's rich, on-canvas WYSIWYG email editor. A block email REUSES the unified entity-block
// model exactly like the admin Email Studio — its body lives in `campaigns.block_json` as an EntityLayout
// (kind 'email'), edited by the SAME arranger (EmailCanvasEditor) and compiled to send-ready HTML by
// lib/email-studio (render + shell). We do NOT fork a second email engine; we point the one engine at a
// Space's own `campaigns` rows and seed its palette from the Space brand (spaceEmailColors).
//
// SEPARATION from the plain-text campaign composer (lib/spaces/campaigns.ts): that surface stores a campaign's
// body as PLAIN TEXT in `campaigns.body`; THIS surface stores a block layout in `campaigns.block_json`. So the
// Marketing list filters to rows WITH a block_json (`block_json is not null`), and every create here stamps
// one. The two never clobber each other's body representation. Both test-send to self AND bulk send to a
// resolved audience work end to end here (sendSpaceEmailDraft compiles block_json to branded HTML and sends
// through the shared lib/spaces/email seam), so a block draft is a first-class send path, not just the plain
// composer's.
//
// TENANCY + AUTHZ (ADR-246/328/329, mirrors campaigns.ts). Every READ + WRITE filters `space_id = spaceId`, so
// a cross-space id leaks nothing. READS are gated on canEditProfile OR a platform janitor previewing (fail-safe
// to [] / null); WRITES are gated on canEditProfile and re-validate the row belongs to the Space (fail-closed).
// The `campaigns` columns here (space_id / block_json / preheader) are covered by the regenerated types
// (ADR-246 closed), so this module reaches the table through the typed admin client, the same convention
// campaigns.ts uses; only the jsonb block_json payload keeps a narrow Json cast.

import { createAdminClient } from '@/lib/supabase/admin'
import { log, briefError } from '@/lib/log'
import type { Json, TablesUpdate } from '@/lib/database.types'
import { getMyProfileId, getCallerProfile, getCachedUser } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { isJanitor } from '@/lib/core/roles'
import { type ActionResult, ok, fail, isError } from '@/lib/action-result'
import {
  resolveAudience,
  listAudienceTags,
  type AudienceFilter,
} from '@/lib/spaces/audiences'
import {
  sendSpaceCampaign as sendViaSeam,
  SPACE_UNSUBSCRIBE_PLACEHOLDER,
  SPACE_NOT_ACTIVE_EMAIL_ERROR,
  spaceEmailHold,
  isSpaceEmailEnabled,
  DAILY_SEND_CAP,
  type SpaceRecipient,
} from '@/lib/spaces/email'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { canEmailContact } from '@/lib/crm/contact-consent'
import { isContactTopicMuted } from '@/lib/comms/contact-preferences'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { brandSignature } from '@/lib/comms/signature'
import { startConversationMessage, resolveSpaceConversationSender, brandSenderUnavailable } from '@/lib/comms/conversation-compose'
import { buildSpaceUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { SITE_URL } from '@/lib/site'
import { campaignStatusToMessaging, SENDING_LEASE_MS } from '@/lib/messaging/status'
import type { MessagingCampaignItem } from '@/lib/messaging/console'
import {
  parseEntityLayout,
  starterRows,
  type EntityLayout,
} from '@/lib/entity-blocks/layout'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import { compileEmailDoc, type EmailBrand } from '@/lib/email-studio/shell'
import { applyMergeTags } from '@/lib/email-studio/render'
import { NODE_LAYOUT_WRITE_ERROR } from '@/lib/entity-blocks/legacy-write-guard'
import { prepareEmailLayoutWrite } from '@/lib/email-studio/layout-write'
import type { EmailRenderLayout } from '@/lib/email-studio/render-layout'
import { MERGE_TAG_VARIABLES, MERGE_TAG_DEFAULT_FALLBACKS } from '@/lib/email-studio/types'
import { enqueueEmail, listUnsubscribeHeaders } from '@/lib/email'
import { isBulkSend } from '@/lib/spaces/bulk-send'
import { spaceEmailBrand } from '@/lib/spaces/email-colors'
import type { Space } from '@/lib/spaces/types'
import { campaignCarriesFrequencyFooter } from '@/lib/spaces/campaign-footer'
import { checkCampaignMonthMeter } from '@/lib/spaces/counted-meters'
import { scheduleSpaceEvent } from '@/lib/spaces/space-events'
import { designerVersion } from '@/lib/email-studio/designer-flag'
import type {
  EmailCampaignCard,
  LoadedEmailCampaign,
} from '@/app/(main)/admin/email-studio/actions'

// ── The typed `campaigns` seam (space_id/block_json are in the generated types; ADR-246 closed) ─────────────

const DRAFT_COLS = 'id, subject, preheader, block_json, status, space_id, created_at, sending_started_at, body'

type DraftRow = {
  id: string
  subject: string | null
  preheader: string | null
  block_json: unknown
  status: string | null
  space_id: string | null
  created_at: string
  sending_started_at?: string | null
  /** An older plain email keeps its words here; the editor moves them into blocks on its first save (EMAIL-192). */
  body?: string | null
}

function campaignsTable() {
  return createAdminClient().from('campaigns')
}

/** A fresh EMAIL layout (kind 'email') seeded from the `basic` starter — the shape a new draft is born with. */
function starterEmailLayout(): EntityLayout {
  return { rows: starterRows('email', 'basic') }
}

/** Parse a row's block_json into an EntityLayout, falling back to the basic starter when unusable. */
function layoutFromBlockJson(blockJson: unknown): EntityLayout {
  return parseEntityLayout(blockJson) ?? starterEmailLayout()
}

/** The example merge values used to fill a PREVIEW / TEST send so tokens read naturally. */
function exampleMergeVars(): Record<string, string> {
  return Object.fromEntries(MERGE_TAG_VARIABLES.map((v) => [v.token, v.example]))
}

/** The email BRAND for a Space (lib/spaces/email-colors.ts spaceEmailBrand, shared with the plain-text
 *  campaign and drip sends since EMAIL-024). */
function spaceBrand(space: Space): EmailBrand {
  return spaceEmailBrand(space)
}

// ── Shared authz ─────────────────────────────────────────────────────────────────────────────────────────

/** Resolve a Space + check the caller may EDIT it (owner / admin / editor). Returns the Space on success or an
 *  ActionResult error. Centralizes the write gate so every mutation fails closed identically. */
async function requireSpaceEditor(
  spaceId: string,
): Promise<{ ok: true; space: Space } | { ok: false; error: string }> {
  const profileId = await getMyProfileId()
  if (!profileId) return { ok: false, error: 'Sign in to manage your emails.' }
  const space = await getSpaceById(spaceId)
  if (!space) return { ok: false, error: 'Space not found.' }
  const caps = await getSpaceCapabilities(space, profileId)
  if (!caps.canEditProfile)
    return { ok: false, error: 'You do not have permission to manage emails for this space.' }
  return { ok: true, space }
}

/** Read one draft pinned to a Space (a cross-space id resolves to null). Service-role; fail-safe to null. */
async function readDraft(id: string, spaceId: string): Promise<DraftRow | null> {
  try {
    const { data, error } = await campaignsTable()
      .select(DRAFT_COLS)
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) return null
    return data
  } catch {
    return null
  }
}

// ── The send claim (LIVE-2329) ───────────────────────────────────────────────────────────────────────────

/** The statuses a draft may be sent from by hand. 'sending' and 'sent' are absent, so a second claim on a
 *  row another send holds, or one that has gone out, matches nothing. */
const SENDABLE_STATUSES = ['draft', 'scheduled', 'failed']

/** LIVE-2346: the claim filter for the conversations send. A sendable row, OR a 'sending' row whose lease
 *  (sending_started_at) is older than SENDING_LEASE_MS: a send that died part way, which would otherwise
 *  stay 'sending' for good. Two callers that both see the stale lease cannot both win: the first update
 *  re-stamps the lease, so the second no longer matches `lt`. A NULL lease is never stale. */
function sendableOrStaleFilter(nowMs: number = Date.now()): string {
  const staleBefore = new Date(nowMs - SENDING_LEASE_MS).toISOString()
  return `status.in.(${SENDABLE_STATUSES.join(',')}),and(status.eq.sending,sending_started_at.lt.${staleBefore})`
}

/** Claim a designed email for a campaign send. A sendable row is taken as before. A row left 'sending' by a
 *  send that died (its lease is older than SENDING_LEASE_MS) can be taken again by a person pressing Send,
 *  and then it RESUMES: whoever the ledger already holds for this email is left out, so nobody gets it
 *  twice. An unreadable ledger sends nothing and leaves the
 *  row exactly as stalled as it was, so the next press checks the ledger again. */
async function claimDraftSend(
  id: string,
  spaceId: string,
  row: DraftRow,
  recipients: SpaceRecipient[],
): Promise<{ recipients: SpaceRecipient[]; alreadySent: number } | { error: string }> {
  const patch = { status: 'sending', sending_started_at: new Date().toISOString() }
  const started = Date.parse(row.sending_started_at ?? '')
  const stalled = row.status === 'sending' && Number.isFinite(started) && Date.now() - started > SENDING_LEASE_MS
  const base = campaignsTable().update(patch).eq('id', id).eq('space_id', spaceId)
  const claim = await settleClaim(
    id,
    (stalled
      ? base.eq('status', 'sending').lt('sending_started_at', new Date(Date.now() - SENDING_LEASE_MS).toISOString())
      : base.in('status', SENDABLE_STATUSES)
    )
      .select('id')
      .maybeSingle(),
  )
  if (claim !== 'claimed') return { error: claimRefusal(claim) }
  if (!stalled) return { recipients, alreadySent: 0 }

  const { readLedgerRecipients } = await import('@/lib/spaces/campaigns-send-due')
  const ledger = await readLedgerRecipients(createAdminClient(), id).catch(() => null)
  if (!ledger) {
    await settleClaim(
      id,
      campaignsTable()
        .update({ sending_started_at: row.sending_started_at })
        .eq('id', id)
        .eq('space_id', spaceId)
        .eq('status', 'sending')
        .select('id')
        .maybeSingle(),
    )
    return { error: 'We could not check who already got this email, so nothing was sent. Try again in a moment.' }
  }
  const rest = recipients.filter(
    (r) => !(r.contactId && ledger.contactIds.has(r.contactId)) && !ledger.emails.has(r.email.trim().toLowerCase()),
  )
  return { recipients: rest, alreadySent: recipients.length - rest.length }
}

/** Settle a conditional 'sending' claim: 'claimed' when this caller got the row back, 'taken' when another
 *  send holds it or it has gone out, 'error' when the write failed (nothing is sent then). */
async function settleClaim(
  id: string,
  claim: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<'claimed' | 'taken' | 'error'> {
  try {
    const { data, error } = await claim
    if (error) {
      log.error('spaces.email_send.claim_failed', { id, error: briefError(error) })
      return 'error'
    }
    return data ? 'claimed' : 'taken'
  } catch (err) {
    log.error('spaces.email_send.claim_failed', { id, error: briefError(err) })
    return 'error'
  }
}

/** The refusal for a lost or failed claim. */
function claimRefusal(claim: 'taken' | 'error'): string {
  return claim === 'taken'
    ? 'This email is already going out, or has gone out.'
    : 'We could not start this send. Try again in a moment.'
}

/** Put a claimed draft back to the status it had, after a send that delivered nothing, so the owner can
 *  retry. Only a row still 'sending' is touched. A failed write is logged. */
async function releaseClaim(id: string, spaceId: string, status: string): Promise<void> {
  try {
    // LIVE-2346: a reclaimed stale 'sending' row goes back as 'failed' (still sendable), never as a
    // lease-less 'sending' that nothing could claim again.
    const { error } = await campaignsTable()
      .update({ status: status === 'sending' ? 'failed' : status, sending_started_at: null })
      .eq('id', id)
      .eq('space_id', spaceId)
      .eq('status', 'sending')
    if (error) log.error('spaces.email_send.release_failed', { id, error: briefError(error) })
  } catch (err) {
    log.error('spaces.email_send.release_failed', { id, error: briefError(err) })
  }
}

/** Run the send seam under a held claim. A throw, an error result, or a send that reached nobody hands the
 *  row back (releaseClaim) so the owner can retry; the caller then refuses a send that reached nobody and
 *  stamps a delivered one with stampSent. */
async function sendUnderClaim(
  id: string,
  spaceId: string,
  priorStatus: string,
  send: () => ReturnType<typeof sendViaSeam>,
): Promise<Awaited<ReturnType<typeof sendViaSeam>>> {
  let res: Awaited<ReturnType<typeof sendViaSeam>>
  try {
    res = await send()
  } catch (err) {
    log.error('spaces.email_send.seam_threw', { id, error: briefError(err) })
    await releaseClaim(id, spaceId, priorStatus)
    return fail('The send did not go out. Try again in a moment.')
  }
  if (isError(res) || !res.data.sent) await releaseClaim(id, spaceId, priorStatus)
  return res
}

/** Stamp a delivered send 'sent' with its count. A failed stamp is logged (the row then stays 'sending',
 *  never sendable again, and the log is how it is found). recipient_count feeds the campaign list and the
 *  Marketing Sent column (SCAN-705). */
async function stampSent(id: string, spaceId: string, sent: number): Promise<ActionResult<{ recipientCount: number }>> {
  try {
    const { error } = await campaignsTable()
      .update({ status: 'sent', sent_at: new Date().toISOString(), recipient_count: sent })
      .eq('id', id)
      .eq('space_id', spaceId)
    if (error) log.error('spaces.email_send.stamp_failed', { id, error: briefError(error) })
  } catch (err) {
    log.error('spaces.email_send.stamp_failed', { id, error: briefError(err) })
  }
  return ok({ recipientCount: sent })
}

// ── PUBLIC SERVER ACTIONS ────────────────────────────────────────────────────────────────────────────────

/**
 * List a Space's block-email drafts for the Marketing editor's left rail, newest first. Gated on canEditProfile
 * OR a platform janitor previewing. Filters `space_id = spaceId` AND `block_json is not null` (so the plain-text
 * campaign composer's rows never appear here). FAIL-SAFE to [].
 */
export async function listSpaceEmailDrafts(spaceId: string): Promise<EmailCampaignCard[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null)
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  try {
    const { data, error } = await campaignsTable()
      .select(DRAFT_COLS)
      .eq('space_id', spaceId)
      .not('block_json', 'is', null)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error || !data) return []
    return data.map((r) => ({
      id: r.id,
      subject: r.subject ?? '',
      status: r.status ?? 'draft',
      updatedAt: r.created_at,
    }))
  } catch {
    return []
  }
}

/**
 * List a Space's block emails as MessagingCampaignItem rows for the Marketing tab's "Everything you send"
 * table (the SAME MessagingConsole the admin CRM Marketing tab renders). Reuses listSpaceEmailDrafts's gate +
 * filter (space_id + block_json not null) but also reads recipient_count + sent_at so the table's Sent column
 * matches the admin one. FAIL-SAFE to []. The audience label is a fixed "Your contacts" (a Space always sends
 * to its own contacts); href is unused (the Marketing tab opens rows in the in-place popup, not a link).
 */
export async function listSpaceEmailMessagingItems(spaceId: string): Promise<MessagingCampaignItem[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null)
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  try {
    const { data, error } = await campaignsTable()
      .select('id, subject, status, recipient_count, sent_at, sending_started_at')
      .eq('space_id', spaceId)
      .not('block_json', 'is', null)
      .order('created_at', { ascending: false })
      .limit(100)
    if (error || !data) return []
    return data.map((r) => ({
      kind: 'campaign' as const,
      id: r.id,
      name: r.subject ?? '',
      segment: 'Your contacts',
      status: campaignStatusToMessaging(r.status ?? 'draft', r.sending_started_at ?? null),
      recipientCount: r.recipient_count ?? 0,
      sentAt: r.sent_at ?? null,
      href: '',
    }))
  } catch {
    return []
  }
}

/**
 * Create a new block-email DRAFT in a Space: a campaigns row seeded with the basic email starter in block_json,
 * an empty subject/preheader, status 'draft', stamped with space_id + created_by. Gated on canEditProfile.
 * Returns the new id (the workspace selects it).
 */
export async function createSpaceEmailDraft(spaceId: string): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return fail(gate.error)

  const profileId = await getMyProfileId()
  const layout = starterEmailLayout()
  try {
    const { data, error } = await campaignsTable()
      .insert([
        {
          space_id: spaceId,
          // The jsonb block_json payload is the one loose shape here — narrow cast to Json only.
          block_json: layout as unknown as Json,
          body: '',
          subject: '',
          preheader: '',
          status: 'draft',
          created_by: profileId,
        },
      ])
      .select(DRAFT_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not create a new email. Try again.')
    return ok({ id: data.id })
  } catch {
    return fail('Could not create a new email. Try again.')
  }
}

/**
 * Load one Space draft into the Marketing editor: subject + preheader off the row, the block layout parsed from
 * block_json (basic starter when unset), and the editor context (a standalone broadcast to the Space's contacts).
 * Gated on canEditProfile OR a janitor preview; pinned to space_id. Returns null when the row is gone.
 */
export async function loadSpaceEmailDraft(
  spaceId: string,
  id: string,
): Promise<LoadedEmailCampaign | null> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller?.id ?? null)
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return null

  const row = await readDraft(id, spaceId)
  if (!row) return null

  const subject = row.subject ?? ''
  const status = row.status ?? 'draft'
  const layout = layoutFromBlockJson(row.block_json)
  // Behind render_path_email the canvas edits a node document: a stored one as it is, a legacy one upgraded in
  // memory (nothing is written until the first edit saves it).
  const nodeLayout = (await renderPathEnabled('email')) ? (upgradeLayout(row.block_json) ?? upgradeLayout(layout)) : null
  return {
    id: row.id,
    subject,
    preheader: row.preheader ?? '',
    layout,
    ...(nodeLayout ? { nodeLayout } : {}),
    ...(designerVersion() ? { designer: designerVersion(), fromFixed: space.brandName ?? space.name } : {}),
    context: {
      kind: 'broadcast',
      campaignName: subject.trim() || 'Untitled email',
      status,
      approvalStatus: 'draft',
      audience: 'Your contacts',
      schedule: status === 'sent' ? 'Sent' : 'Not scheduled',
      step: null,
    },
  }
}

/**
 * Persist a Space draft's block layout and/or subject/preheader. This is the arranger's injected `save` (the
 * debounce lives in the shared store) AND the compose fields' save. Gated on canEditProfile + the row belonging
 * to the Space. The layout is re-sanitized (kind 'email') + rich content allowlisted server-side, never trusted
 * from the wire. When the layout changes it refreshes the cached compiled_html using the Space's OWN brand
 * palette (spaceEmailColors), so a later preview / send has send-ready, branded HTML on hand. Returns
 * `{ error? }` (the shape the store's debounced flush expects).
 */
export async function saveSpaceEmailDraft(
  spaceId: string,
  id: string,
  patch: { layout?: BuilderLayout | EntityLayout | NodeLayout; subject?: string; preheader?: string },
): Promise<{ error?: string }> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return { error: gate.error }
  const { space } = gate

  const existing = await readDraft(id, spaceId)
  if (!existing) return { error: 'That email no longer exists.' }
  // EMAIL-192: an email that has gone out (or is going) is never rewritten under its own record.
  if (existing.status === 'sent' || existing.status === 'sending') return { error: 'This email has already gone out.' }

  let prepared: EmailRenderLayout | null = null
  if (patch.layout) {
    const write = await prepareEmailLayoutWrite(patch.layout, existing.block_json, starterEmailLayout)
    if ('error' in write) return { error: NODE_LAYOUT_WRITE_ERROR }
    prepared = write.layout
  }

  const update: TablesUpdate<'campaigns'> = {}
  if (typeof patch.subject === 'string') update.subject = patch.subject.slice(0, 300)
  if (typeof patch.preheader === 'string') update.preheader = patch.preheader.slice(0, 300)

  if (patch.layout) {
    const layout = prepared ?? starterEmailLayout()
    // The jsonb block_json payload stays a narrow Json cast (the one loose shape in this module).
    update.block_json = layout as unknown as Json
    // EMAIL-192: an older plain email's words now live in blocks, so the plain body is emptied in the same write
    // (one body, never two that disagree). Every reader treats an empty body + blocks as a designed email.
    if ((existing.body ?? '').trim()) update.body = ''
    try {
      const subject = typeof patch.subject === 'string' ? patch.subject : (existing.subject ?? '')
      const preheader = typeof patch.preheader === 'string' ? patch.preheader : (existing.preheader ?? '')
      const brand = spaceBrand(space)
      const { html } = compileEmailDoc({ layout, subject, preheader }, { colors: brand.colors, brand, plain: (await getSpaceCampaignLook(spaceId, id)) === 'plain' })
      update.compiled_html = html
    } catch {
      // Compilation is best-effort caching; a failure never blocks the save of block_json.
    }
  }

  if (Object.keys(update).length === 0) return {}

  try {
    const { error } = await campaignsTable().update(update).eq('id', id).eq('space_id', spaceId).maybeSingle()
    if (error) return { error: 'Could not save your email. Try again.' }
  } catch {
    return { error: 'Could not save your email. Try again.' }
  }
  return {}
}

/**
 * WHO A DRAFT GOES TO (EMAIL-193, canvas D5 "Goes to, Change"). Stores the picked list on the draft so Review, the
 * send and a later schedule all read the same people. Editor gated, pinned to the Space, and only while the email
 * can still change (a draft or a failed one), so a send in flight never changes audience underneath it.
 */
export async function setSpaceEmailAudience(spaceId: string, id: string, filter: AudienceFilter): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return fail(gate.error)
  try {
    const { data, error } = await campaignsTable()
      .update({ audience_filter: filter as unknown as Json })
      .eq('id', id)
      .eq('space_id', spaceId)
      .in('status', ['draft', 'failed'])
      .select('id')
      .maybeSingle()
    if (error) return fail('Could not change who gets it. Try again.')
    if (!data) return fail('This email can no longer change.')
  } catch {
    return fail('Could not change who gets it. Try again.')
  }
  return ok()
}

/**
 * THE EDITOR'S EMAIL CHECK (EMAIL-192, canvas D3 Checks). Compiles the stored draft exactly as it would go out
 * (live cards refreshed, the Space's look) and runs the same email check every send runs (lib/email-studio/
 * send-check.ts), so the side panel says early what the send would refuse or flag, and how big the message is.
 * Read only; editor gated and pinned to the Space. Null when it cannot be read.
 */
export async function checkSpaceEmailDraft(
  spaceId: string,
  id: string,
): Promise<{ fix: string[]; look: string[]; kb: number } | null> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return null
  const row = await readDraft(id, spaceId)
  if (!row) return null
  try {
    const brand = spaceBrand(gate.space)
    const stored = row.block_json
    const layout = parseEmailRenderLayout(stored) ?? starterEmailLayout()
    const compiled = compileEmailDoc(
      { layout: await resolveDataBlockRefs(layout), subject: row.subject ?? '', preheader: row.preheader ?? '' },
      { colors: brand.colors, brand, unsubscribeUrl: SPACE_UNSUBSCRIBE_PLACEHOLDER, plain: (await getSpaceCampaignLook(spaceId, id)) === 'plain' },
    )
    const result = checkOutgoingEmail({ kind: 'campaign', subject: row.subject ?? '', body: compiled.text, footerAddedLater: true })
    return {
      fix: result.blocks.map((b) => b.detail),
      look: result.warnings.map((w) => w.detail),
      kb: Math.max(1, Math.round(new TextEncoder().encode(compiled.html).length / 1024)),
    }
  } catch {
    return null
  }
}

/**
 * TEST send: deliver ONE copy of a Space draft to the signed-in operator's own address. Gated on canEditProfile
 * + the row belonging to the Space. Compiles with the Space's OWN brand palette (spaceEmailColors) and example
 * merge values, then queues a single email through the durable outbox. Never sends to a list, never touches the Space's
 * contacts or suppression ledger.
 */
export async function sendSpaceTestEmail(
  spaceId: string,
  id: string,
  toRaw?: string,
): Promise<ActionResult<{ to: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return fail(gate.error)
  const { space } = gate

  const user = await getCachedUser()
  const target = parseTestRecipient(toRaw, user?.email ?? null)
  if (!target.ok) return fail(target.error)
  const to = target.to
  // A test to somebody else is the one door here that mails an outsider, so it is throttled per editor.
  if (!target.own && !(await rateLimitOk('space-email-test', `${spaceId}:${user?.id ?? 'anon'}`, 10, '1 h'))) {
    return fail('That is a lot of test emails to other people. Try again in an hour, or send the test to yourself.')
  }

  const row = await readDraft(id, spaceId)
  if (!row) return fail('That email no longer exists.')

  const brand = spaceBrand(space)
  const layout = parseEmailRenderLayout(row.block_json) ?? starterEmailLayout()
  const compiled = compileEmailDoc(
    { layout: await resolveDataBlockRefs(layout), subject: row.subject ?? '', preheader: row.preheader ?? '' },
    { colors: brand.colors, brand, plain: (await getSpaceCampaignLook(spaceId, id)) === 'plain' },
  )
  if (!compiled.html.trim()) return fail('Add some content before sending a test.')

  const vars = exampleMergeVars()
  const fallbacks = MERGE_TAG_DEFAULT_FALLBACKS
  const subject = applyMergeTags(compiled.subject || 'Your email', vars, { fallbacks, escape: false })
  const html = applyMergeTags(compiled.html, vars, { fallbacks })
  const text = applyMergeTags(compiled.text, vars, { fallbacks, escape: false })

  try {
    // Queue it: an inline provider call is refused once durable acceptance is on (needs a trusted queue job).
    await enqueueEmail({ to, subject: `[Test] ${subject}`, html, text })
  } catch {
    return fail('Could not send the test email. Try again.')
  }
  return ok({ to })
}

/**
 * Delete a Space DRAFT email. Gated on canEditProfile + the row belonging to the Space, and restricted to
 * status 'draft' so a scheduled / sent email can never be removed here.
 */
export async function deleteSpaceEmailDraft(spaceId: string, id: string): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return fail(gate.error)

  const existing = await readDraft(id, spaceId)
  if (!existing) return fail('That email no longer exists.')
  if ((existing.status ?? 'draft') !== 'draft') return fail('Only a draft can be deleted.')

  try {
    const { error } = await campaignsTable()
      .delete()
      .eq('id', id)
      .eq('space_id', spaceId)
      .eq('status', 'draft')
      .maybeSingle()
    if (error) return fail('Could not delete this draft. Try again.')
  } catch {
    return fail('Could not delete this draft. Try again.')
  }
  return ok()
}

// ── AUDIENCE + REAL SEND (the "New email" popup's send rail) ───────────────────────────────────────────────
//
// The block-email composer sends through the SAME anti-spam delivery core the plain-text campaign composer
// uses (sendSpaceCampaign from @/lib/spaces/email): kill-switch, per-Space daily cap, consent + suppression,
// per-recipient RFC 8058 one-click unsubscribe, and the outreach_sends ledger all live there, so there is ONE
// send path, never a fork. The only difference from lib/spaces/campaigns.ts sendSpaceCampaign is the body: a
// block draft compiles its block_json to branded HTML (compileEmailDoc, Space palette) instead of rendering a
// plain-text body. The audience count (countSpaceAudience, behind the shared AudiencePicker) + the send
// resolve over the SAME audience seam (@/lib/spaces/audiences), so the number the owner confirms is the
// number who get the email.

/** The distinct tags this Space's audience can be filtered by (the send rail's tag options). Gated on
 *  canEditProfile OR a janitor preview. FAIL-SAFE to []. */
export async function listSpaceEmailAudienceTags(spaceId: string): Promise<string[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null)
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  return listAudienceTags(spaceId)
}

/** Give each recipient the first and last name its contact row holds, so a send that sets `mergeTags` can
 *  greet people by name. A recipient with no contact row, or an unreadable roster, keeps no name and reads the
 *  tag's default fallback, exactly as a broadcast always did. Scoped to this Space's own contacts. */
async function withRecipientNames(spaceId: string, recipients: SpaceRecipient[]): Promise<SpaceRecipient[]> {
  const ids = recipients.map((r) => r.contactId).filter((v): v is string => !!v)
  if (ids.length === 0) return recipients
  try {
    const db = createAdminClient()
    const { data } = await db.from('contacts').select('id, display_name').eq('space_id', spaceId).in('id', ids)
    const names = new Map((data ?? []).map((c) => [String(c.id), c.display_name as string | null]))
    return recipients.map((r) => (r.contactId ? { ...r, ...splitDisplayName(names.get(r.contactId)) } : r))
  } catch {
    return recipients
  }
}

/**
 * SEND a block-email draft NOW to a resolved audience. Gated on canEditProfile + the row belonging to the
 * Space. Compiles the block layout to branded HTML with the Space's OWN palette (spaceEmailColors) and a
 * per-recipient unsubscribe placeholder, resolves the recipients over the Space's own contacts, and hands
 * them to the shared send seam (which owns the kill-switch, cap, suppression, unsubscribe, and ledger). The
 * row is claimed as 'sending' first (LIVE-2329), so a second send is refused; on success it is stamped
 * status='sent' + sent_at (a failed stamp is logged). Fail-closed on any gate / validation miss.
 */
export async function sendSpaceEmailDraft(
  spaceId: string,
  id: string,
  filter: AudienceFilter = {},
): Promise<ActionResult<{ recipientCount: number; notReached?: number }>> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return fail(gate.error)
  const { space } = gate

  const row = await readDraft(id, spaceId)
  if (!row) return fail('That email no longer exists.')
  if ((row.status ?? 'draft') === 'sent') return fail('This email has already gone out.')
  if (!(row.subject ?? '').trim()) return fail('Give your email a subject before sending.')

  const brand = spaceBrand(space)
  const layout = parseEmailRenderLayout(row.block_json) ?? starterEmailLayout()
  const compiled = compileEmailDoc(
    { layout: await resolveDataBlockRefs(layout), subject: row.subject ?? '', preheader: row.preheader ?? '' },
    { colors: brand.colors, brand, unsubscribeUrl: SPACE_UNSUBSCRIBE_PLACEHOLDER, sentWithFrequency: campaignCarriesFrequencyFooter(space.plan), plain: (await getSpaceCampaignLook(spaceId, id)) === 'plain' },
  )
  if (!compiled.html.trim()) return fail('Add some content before sending.')

  // The same gates the plain campaign send runs (SCAN-866): campaigns a month (space_campaigns_month,
  // LIVE-751) and, below, a send that reached nobody is not stamped sent.
  const meter = await checkCampaignMonthMeter(spaceId)
  if (!meter.ok) return fail(meter.error)

  // The subject and body go to the seam with their merge tags intact: it fills {{contact.*}} per recipient
  // (a nameless one degrades to the tag's default fallback) and sets each person's unsubscribe link.
  const subject = compiled.subject || 'Your email'
  const html = compiled.html

  // Resolve the recipients over THIS Space's contacts (the exact shape the send seam consumes). The count
  // the owner confirmed in the rail resolves the same way, so it can never disagree with this list.
  const recipients = await withRecipientNames(spaceId, await resolveAudience(spaceId, filter))
  if (recipients.length === 0)
    return fail('No one matched that audience yet. Add contacts or pick a different filter.')

  // LIVE-2329: CLAIM the row before a single email goes out. The status read above is not a lock: two
  // tabs, a double press, or Send now racing the scheduled-send cron all pass it. Only the caller this
  // conditional update hands the row back to sends; the other is refused.
  const claim = await claimDraftSend(id, spaceId, row, recipients)
  if ('error' in claim) return fail(claim.error)
  // The send that died had already reached everyone; only its final stamp was lost.
  if (claim.recipients.length === 0) return stampSent(id, spaceId, claim.alreadySent)

  const res = await sendUnderClaim(id, spaceId, row.status ?? 'draft', () =>
    sendViaSeam(spaceId, { campaignId: id, subject, html, recipients: claim.recipients, mergeTags: true }),
  )
  if (isError(res)) return res
  // SCAN-704's rule, as the plain send has it: every recipient suppressed means nothing went out.
  if (!res.data.sent && !claim.alreadySent) return fail('Nobody on this list has opted in to email yet, so nothing was sent.')
  const stamped = await stampSent(id, spaceId, res.data.sent + claim.alreadySent)
  scheduleSpaceEvent('space.campaign_sent', { spaceId, recipientCount: res.data.sent }) // LIVE-2335
  // EMAIL-206: a send the daily or monthly limit cut short says who it never tried (LIVE-4644's note, in the app).
  if (isError(stamped) || !res.data.notReached) return stamped
  return ok({ recipientCount: stamped.data.recipientCount, notReached: res.data.notReached })
}

/**
 * SEND a block-email draft NOW to an EXPLICIT recipient list (not an audience filter). The 1:1 / small-set
 * sibling of sendSpaceEmailDraft: the Space Resonance member composer resolves the chosen members to their
 * Space contacts and hands them here directly, instead of resolving a tag / segment audience. Everything
 * else is IDENTICAL to sendSpaceEmailDraft (editor-gated + space-scoped, compiled with the Space's OWN brand
 * palette + a per-recipient unsubscribe placeholder, sent through the shared anti-spam seam that owns the
 * kill-switch, daily cap, consent + suppression, unsubscribe, and ledger; then stamped status='sent'). We do
 * NOT fork the send path — this is the one Space send seam with the audience already resolved. Fail-closed.
 */
export async function sendSpaceEmailDraftToRecipients(
  spaceId: string,
  id: string,
  recipients: SpaceRecipient[],
): Promise<ActionResult<{ recipientCount: number }>> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return fail(gate.error)
  const { space } = gate

  if (!Array.isArray(recipients) || recipients.length === 0)
    return fail('Add at least one recipient before sending.')

  const row = await readDraft(id, spaceId)
  if (!row) return fail('That email no longer exists.')
  if ((row.status ?? 'draft') === 'sent') return fail('This email has already gone out.')
  if (!(row.subject ?? '').trim()) return fail('Give your email a subject before sending.')

  const brand = spaceBrand(space)
  const layout = parseEmailRenderLayout(row.block_json) ?? starterEmailLayout()
  const compiled = compileEmailDoc(
    { layout: await resolveDataBlockRefs(layout), subject: row.subject ?? '', preheader: row.preheader ?? '' },
    { colors: brand.colors, brand, unsubscribeUrl: SPACE_UNSUBSCRIBE_PLACEHOLDER, sentWithFrequency: campaignCarriesFrequencyFooter(space.plan), plain: (await getSpaceCampaignLook(spaceId, id)) === 'plain' },
  )
  if (!compiled.html.trim()) return fail('Add some content before sending.')

  // The same gates the plain campaign send runs (SCAN-866): campaigns a month (space_campaigns_month,
  // LIVE-751) and, below, a send that reached nobody is not stamped sent.
  const meter = await checkCampaignMonthMeter(spaceId)
  if (!meter.ok) return fail(meter.error)

  const subject = compiled.subject || 'Your email'
  const html = compiled.html

  const named = await withRecipientNames(spaceId, recipients)

  // LIVE-2329: the same claim as sendSpaceEmailDraft, so a double press sends once.
  const claim = await claimDraftSend(id, spaceId, row, named)
  if ('error' in claim) return fail(claim.error)
  if (claim.recipients.length === 0) return stampSent(id, spaceId, claim.alreadySent)

  const res = await sendUnderClaim(id, spaceId, row.status ?? 'draft', () =>
    sendViaSeam(spaceId, { campaignId: id, subject, html, recipients: claim.recipients, mergeTags: true }),
  )
  if (isError(res)) return res
  // SCAN-704's rule, as the plain send has it: every recipient suppressed means nothing went out.
  if (!res.data.sent && !claim.alreadySent) return fail('Nobody on this list has opted in to email yet, so nothing was sent.')
  return stampSent(id, spaceId, res.data.sent + claim.alreadySent)
}

/**
 * SEND a block-email draft as TICKETED CONVERSATIONS (ADR-822) — the Space "Message Member" path.
 * The owner's ruling: Space emails ride the ticketed system, shared by seat holders. Each recipient
 * gets (or reuses) a SPACE-LANE conversation via the ONE shared compose primitive, so the designed
 * email goes out brand-signed with the per-conversation Reply-To + Message-ID, the reply threads
 * back into the Space's Conversations workspace, and every manager (seat holder) can read, assign,
 * and answer it. Consent is the 1:1 stack (ADR-821), NOT the bulk marketing gate: the contact lane
 * blocks only on unsubscribe/suppression, the per-space marketing topic mute applies, and a member's
 * platform preference gates as lifecycle. A recipient with no contact row in THIS space is skipped
 * (a conversation needs a counterparty; the composer only offers this space's own contacts).
 * Editor-gated + space-scoped; stamps the draft sent when anything went out. Fail-closed. The row is
 * claimed as 'sending' first (LIVE-2346, the LIVE-2329 claim), so a double press or a second tab is
 * refused; a claim older than the sending lease is a dead send and can be claimed again.
 */
export async function sendSpaceEmailDraftAsConversations(
  spaceId: string,
  id: string,
  recipients: SpaceRecipient[],
): Promise<ActionResult<{ recipientCount: number; skippedCount: number }>> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return fail(gate.error)
  const { space } = gate
  // (LIVE-727) This path mails through the conversation system, not the campaign seam, so it carries its
  // own copy of the seam's Space-status gate: a suspended or archived Space sends nothing from here either.
  if (spaceEmailHold(space.status)) return fail(SPACE_NOT_ACTIVE_EMAIL_ERROR)
  const actorProfileId = await getMyProfileId()
  if (!actorProfileId) return fail('Sign in to send email for this space.')

  if (!Array.isArray(recipients) || recipients.length === 0)
    return fail('Add at least one recipient before sending.')

  // LIVE-2325: the same Space gates the campaign seam runs (lib/spaces/email.ts sendSpaceCampaign), so this
  // 1:1 path cannot mail a designed email from a Space whose plan, role or email switch says no, nor fan one
  // send out past the Space's daily cap or its campaigns-a-month meter. Consent stays the 1:1 stack (ADR-821).
  const caps = await getSpaceCapabilities(space, actorProfileId)
  if (!spaceFunctionAccess(space, 'email', caps.role))
    return fail('Email is not available on this space plan, or your role cannot use it.')
  if (!(await isSpaceEmailEnabled(spaceId)))
    return fail('Email is turned off for this space. Turn it on in settings before sending.')
  if (recipients.length > DAILY_SEND_CAP)
    return fail(`One send can reach at most ${DAILY_SEND_CAP} people. Pick fewer and try again.`)

  const row = await readDraft(id, spaceId)
  if (!row) return fail('That email no longer exists.')
  if ((row.status ?? 'draft') === 'sent') return fail('This email has already gone out.')
  if (!(row.subject ?? '').trim()) return fail('Give your email a subject before sending.')

  const meter = await checkCampaignMonthMeter(spaceId)
  if (!meter.ok) return fail(meter.error)

  const brand = spaceBrand(space)
  const layout = parseEmailRenderLayout(row.block_json) ?? starterEmailLayout()
  const compiled = compileEmailDoc(
    { layout: await resolveDataBlockRefs(layout), subject: row.subject ?? '', preheader: row.preheader ?? '' },
    { colors: brand.colors, brand, unsubscribeUrl: SPACE_UNSUBSCRIBE_PLACEHOLDER },
  )
  if (!compiled.html.trim()) return fail('Add some content before sending.')

  const fallbacks = MERGE_TAG_DEFAULT_FALLBACKS
  const subject = applyMergeTags(compiled.subject || 'Your email', {}, { fallbacks, escape: false })
  const baseHtml = applyMergeTags(compiled.html, {}, { fallbacks })
  const baseText = applyMergeTags(compiled.text, {}, { fallbacks, escape: false })

  // Resolve each recipient to THIS space's own contact row (id + linked profile), lane-pinned.
  const emails = recipients.map((r) => r.email).filter(Boolean)
  const byEmail = new Map<string, { contactId: string; profileId: string | null }>()
  try {
    const db = createAdminClient()
    const { data } = await db.from('contacts').select('id, email, profile_id').eq('space_id', spaceId).in('email', emails)
    for (const c of data ?? []) {
      const e = (c.email ?? '').trim().toLowerCase()
      if (e && c.id && !byEmail.has(e)) byEmail.set(e, { contactId: String(c.id), profileId: c.profile_id ?? null })
    }
  } catch {
    // fall through: unmatched recipients are skipped below (fail-closed)
  }

  const brandName = space.brandName ?? space.name
  let sender: { from: string; identityId: string | null }
  try {
    sender = await resolveSpaceConversationSender(spaceId, brandName)
  } catch (err) {
    return fail(brandSenderUnavailable(err))
  }
  const signature = brandSignature(brandName)

  // LIVE-2346: CLAIM the row before a single conversation opens. The status read above is not a lock: a
  // double press or a second tab both pass it and would mail every picked person twice. Only the caller
  // this conditional update hands the row back to sends; the other is refused.
  const claim = await settleClaim(
    id,
    campaignsTable()
      .update({ status: 'sending', sending_started_at: new Date().toISOString() })
      .eq('id', id)
      .eq('space_id', spaceId)
      .or(sendableOrStaleFilter())
      .select('id')
      .maybeSingle(),
  )
  if (claim !== 'claimed') return fail(claimRefusal(claim))
  const priorStatus = row.status ?? 'draft'

  let sent = 0
  let skipped = 0
  let threw = false
  const bulk = isBulkSend(recipients.length)
  try {
    for (const rec of recipients) {
      const email = (rec.email ?? '').trim().toLowerCase()
      const counterpart = email ? byEmail.get(email) : undefined
      if (!counterpart) {
        skipped++ // no contact in this space's lane: a conversation needs a counterparty
        continue
      }
      // The 1:1 consent stack (ADR-821): contact lane transactional, per-space topic mute, member lifecycle.
      // EMAIL-073: past a handful of people this is a campaign in a 1:1 lane, so the contact lane asks for
      // the marketing yes instead (lib/spaces/bulk-send.ts). A contact who never opted in is skipped.
      const emailable = (await canEmailContact(email, bulk ? 'marketing' : 'transactional', spaceId)).allowed
      const muted = emailable ? await isContactTopicMuted({ email, spaceId, topic: 'marketing' }) : false
      let memberBlocked = false
      if (emailable && !muted && counterpart.profileId) {
        // The Space is the subject, so a member who muted THIS Space in /settings is skipped too:
        // the gate only consults that mute when the send names its subject (meta-scan B9 D2).
        memberBlocked = !(await resolveSendGate(counterpart.profileId, 'email', 'lifecycle', {
          email,
          subject: { subjectType: 'space', subjectId: spaceId },
        })).allowed
      }
      if (!emailable || muted || memberBlocked) {
        skipped++
        continue
      }

      // Per-recipient unsubscribe link substituted into the compiled footer (the same placeholder the
      // campaign seam substitutes), so the designed email keeps an honest opt-down even as a 1:1.
      const unsubscribeUrl = buildSpaceUnsubscribeUrl({ baseUrl: SITE_URL, spaceId, email })
      const html = baseHtml.split(SPACE_UNSUBSCRIBE_PLACEHOLDER).join(unsubscribeUrl)

      const started = await startConversationMessage({
        ownerProfileId: space.ownerProfileId ?? actorProfileId,
        actorProfileId,
        actorAuthorKind: 'staff',
        from: sender.from,
        identityId: sender.identityId,
        signature,
        email,
        contactId: counterpart.contactId,
        profileId: counterpart.profileId,
        spaceId,
        subject,
        body: baseText || subject,
        bodyHtml: html,
        metadata: { source: 'space_member_composer', campaign_id: id },
        // EMAIL-073: a bulk send carries the one-click unsubscribe headers, the same per-Space link as its footer.
        extraHeaders: bulk ? listUnsubscribeHeaders(unsubscribeUrl) : undefined,
      })
      if (started) sent++
      else skipped++
    }
  } catch (err) {
    threw = true
    log.error('spaces.email_send.conversations_threw', { id, sent, error: briefError(err) })
  }

  // Nothing went out: hand the claim back so the owner can retry. Something did: stamp it sent with how
  // many it reached (a failed stamp is logged, stampSent).
  if (sent === 0) {
    await releaseClaim(id, spaceId, priorStatus)
    if (threw) return fail('The send did not go out. Try again in a moment.')
    return ok({ recipientCount: 0, skippedCount: skipped })
  }
  await stampSent(id, spaceId, sent)
  return ok({ recipientCount: sent, skippedCount: threw ? recipients.length - sent : skipped })
}

/**
 * Discard a Space draft ONLY if it is still pristine — the abandoned-draft cleanup for the "New email" popup,
 * which mints a draft the instant it opens. Called when the popup closes: a draft with a subject, preheader,
 * or any authored block content is KEPT (the owner may resume it); a pristine, never-edited one is removed so
 * it never clutters the "Everything you send" list. Editor-gated + space-scoped + status-guarded (only a
 * 'draft' is ever touched), so it can never remove real work or a sent email. Best-effort: a miss is harmless.
 */
export async function discardSpaceEmailDraftIfEmpty(spaceId: string, id: string): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if (!gate.ok) return ok() // best-effort on close; never surface a gate miss

  const row = await readDraft(id, spaceId)
  if (!row) return ok()
  if ((row.status ?? 'draft') !== 'draft') return ok()

  const emptyText = !(row.subject ?? '').trim() && !(row.preheader ?? '').trim()
  const content =
    row.block_json && typeof row.block_json === 'object'
      ? (row.block_json as { content?: Record<string, unknown> }).content
      : undefined
  const hasAuthoredContent = !!content && Object.keys(content).length > 0
  if (!emptyText || hasAuthoredContent) return ok()

  try {
    await campaignsTable().delete().eq('id', id).eq('space_id', spaceId).eq('status', 'draft').maybeSingle()
  } catch {
    // best-effort: leaving a pristine draft behind is harmless.
  }
  return ok()
}
