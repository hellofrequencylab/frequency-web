// Email Studio (2026) — the campaign SEND pipeline (Phase 4). Turns a block-based
// EmailDoc campaign into a real, gated, per-recipient send WITHOUT building a new queue
// or gate: it reuses the app's proven send infrastructure verbatim.
//
//   • resolveSegment (lib/studio/campaigns)      — WHO (segment -> Recipient[])
//   • resolveSendGate (lib/comms/send-gate)      — the ONE unified consent + suppression
//                                                  + preference decision per recipient
//   • enqueueEmail   (lib/email)                 — the durable outbox (never inline send)
//   • the approval spine (lib/outbound/approvals) — a campaign carrying a phase_id still
//                                                  routes through assertApproved before send
//
// The ONLY thing new here vs. the marketing composer's sendCampaign loop is that the body
// is RENDERED from the campaign's `block_json` (EntityLayout) via compileEmailDoc, and per
// recipient merge tags (contact first name etc.) are applied at send time.
//
// Server-only, but NOT a 'use server' module (it exports a pure state machine + a size
// guard used by the unit test). The thin server-action entrypoints live in
// app/(main)/admin/email-studio/send-actions.ts. Voice canon: no em dashes in any copy.

import { createAdminClient } from '@/lib/supabase/admin'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { resolveSegment, type SegmentKey } from '@/lib/studio/campaigns'
import { keepConsentedRecipients } from '@/lib/email-studio/consent'
import {
  FINGERPRINT_MISMATCH_COPY,
  FINGERPRINT_UNREADABLE_COPY,
  checkApprovalFingerprint,
  resetChangedCampaign,
  stampApprovalFingerprint,
} from '@/lib/email-studio/approval-fingerprint'
import { loadCampaignPurpose, sendCategoryForPurpose } from '@/lib/email-studio/campaign-purpose'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { isSuppressed } from '@/lib/suppression'
import { enqueueEmail, enqueueEmailBatch, listUnsubscribeHeaders } from '@/lib/email'
import { bulkRunAfter } from '@/lib/queue/outbox'
import { buildConversationReplyAddress, conversationSigningAvailable } from '@/lib/comms/reply-address'
import { openOrGetConversation, appendConversationMessage, newConversationMessageId } from '@/lib/comms/conversations'
import { conversationFrom, withDisplayName } from '@/lib/comms/from-address'
import { envString } from '@/lib/env/string'
import { isSendingLeaseStale, SENDING_LEASE_MS } from '@/lib/messaging/status'
import { FAN_OUT_CHUNK, FAN_OUT_CONCURRENCY, campaignDedupeKey, mapLimit, parseDailyLimit } from './fan-out'
import { buildUnsubscribeUrl, buildSpaceUnsubscribeUrl, buildManageEmailsUrl } from '@/lib/unsubscribe-tokens'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { assertApproved } from '@/lib/outbound/approvals'
import { releaseCampaignSends, reserveCampaignSend } from './campaign-cap'
import { PERSONAL_LIST_SEGMENT, personalListSenderError } from './personal-list'
import { SITE_URL } from '@/lib/site'
import { parseEmailRenderLayout, type EmailRenderDoc } from './render-layout'
import { compileEmailDoc } from './shell'
import { legacySpaceLayoutWriteError } from '@/lib/entity-blocks/legacy-write-guard'
import { upgradeLayout } from '@/lib/entity-blocks/node-tree'
import { applyMergeTags } from './render'
import { appendCampaignUtm as appendUtm } from './utm'
import {
  broadcastsEnabled,
  sendCampaignAsBroadcast,
  traceCampaignOnTimeline,
  toResendMergeTags,
  resolveStaticMergeTags,
  RESEND_UNSUBSCRIBE_PLACEHOLDER,
  MANAGE_URL_PLACEHOLDER,
  type BroadcastRecipient,
} from './broadcast'
import { resolveProductRefs, productVarsFromLayout } from './product-block'
import { resolveDataBlockRefs } from './data-blocks'
import { MERGE_TAG_DEFAULT_FALLBACKS } from './types'
import { checkOutgoingEmail, emailCheckSummary } from './send-check'
import { lintVoice } from './voice-lint'
import { isQuietSegment, quietDedupeKey, QUIET_ONE_SHOT_REFUSAL, QUIET_SEGMENT_DAYS } from './quiet'
import type { EntityLayout } from '@/lib/entity-blocks/layout'

// ── Sender FROM name (per-campaign display name, envelope address unchanged) ─────
// An operator can set a friendly From NAME per campaign (e.g. "Riverside Studio"). Only the DISPLAY name is
// customizable; the envelope ADDRESS stays the verified sending domain (noreply@send.frequencylocal.com), so
// deliverability / DKIM are untouched. The name is sanitized before it reaches the From header, and a blank /
// missing name falls back to the platform default (so a pre-migration row with no from_name still sends).

/** The platform default From (mirrors lib/email.ts EMAIL_FROM). The address inside `< >` is the verified
 *  sending identity; only the display name in front of it is operator-settable. */
// 2026-09-05 (scan2 L3-02): blank counts as unset.
const DEFAULT_FROM = envString('EMAIL_FROM', 'Frequency <noreply@send.frequencylocal.com>')

/**
 * Sanitize an operator-set From display name so it can never break (or inject into) an email From header.
 * Strips CR / LF / tab (header-injection guard) and other control chars, then the address delimiters and
 * separators (`"` `<` `>` `\` `@` `,` `;` `:`) that would let the name look like or split an address; collapses
 * whitespace and bounds the length. Returns '' when nothing usable remains (→ the caller falls back to the
 * default From). Pure + total.
 */
export function sanitizeFromName(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/[\r\n\t]+/g, ' ') // newlines / tabs → a single space (never a header break)
    .replace(/[\x00-\x1F\x7F]/g, '') // other control chars
    .replace(/["<>\\@,;:]/g, '') // address delimiters + separators
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 78) // keep the assembled header well within the RFC 5322 line length
}

/**
 * The default envelope From for a BROADCAST (global Email Studio campaign), distinct from the platform default
 * so a warm list can send from a real person's verified address while transactional mail stays on noreply.
 * Overridable with EMAIL_BROADCAST_FROM ("Daniel Tyack <daniel@danieltyack.com>"); falls back to EMAIL_FROM.
 * The address's domain MUST be verified in Resend or the send fails authentication.
 */
const BROADCAST_FROM = process.env.EMAIL_BROADCAST_FROM?.trim() || DEFAULT_FROM

/**
 * The From header for a conversation-mode campaign (EMAIL-170). With EMAIL_BROADCAST_FROM set, the address is
 * that marketing sender's and the display name is the campaign's (falling back to the configured name), so a
 * blast never rides the 1:1 conversational subdomain. Unset, it is the shared conversational From as before.
 * Reads process.env at call time. Pure otherwise.
 */
export function campaignConversationFrom(displayName: string | null): string {
  const broadcast = process.env.EMAIL_BROADCAST_FROM?.trim()
  if (!broadcast) return conversationFrom(displayName, { via: false })
  return buildCampaignFrom(displayName ?? '', broadcast)
}

/**
 * Sanitize an operator-set full From ADDRESS (the envelope identity a broadcast sends from). Strips CR/LF/tab
 * (header-injection guard) and requires a single, well-formed addr-spec (one `@`, a dotted domain, none of the
 * header-breaking or list-separator chars). Returns '' when the value is not a safe address (→ the caller falls
 * back to the broadcast/default From). Format-only: Resend-domain VERIFICATION is an ops step we cannot check
 * here. Pure + total.
 */
export function sanitizeFromAddress(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const v = raw.replace(/[\r\n\t]+/g, '').trim()
  if (!/^[^\s<>@",;:\\]+@[^\s<>@",;:\\]+\.[^\s<>@",;:\\]+$/.test(v)) return ''
  return v.slice(0, 254)
}

/**
 * Build the send From header from an optional per-campaign display name, KEEPING the verified envelope address
 * from `base` (default EMAIL_FROM) and swapping only the friendly name. `base` may be a bare address
 * (`daniel@danieltyack.com`) or a full `Name <address>` header — either way the address inside is preserved.
 * A blank / unusable name returns `base` unchanged. Pure + total.
 */
export function buildCampaignFrom(fromName: unknown, base: string = DEFAULT_FROM): string {
  const name = sanitizeFromName(fromName)
  if (!name) return base
  const match = base.match(/<([^>]+)>/)
  const address = match ? match[1] : base
  return `${name} <${address}>`
}

/**
 * Load a campaign's optional per-campaign envelope From ADDRESS (campaigns.from_address). Mirrors
 * loadCampaignFromName: selected via a string-typed column name so the not-yet-regenerated types never trip the
 * compiler, and fail-safe (returns null pre-migration or on any error). Returns the sanitized address, or null.
 */
async function loadCampaignFromAddress(campaignId: string): Promise<string | null> {
  try {
    const db = createAdminClient()
    const col: string = 'from_address'
    const { data, error } = await db.from('campaigns').select(col).eq('id', campaignId).maybeSingle()
    if (error || !data) return null
    const v = (data as unknown as Record<string, unknown>)[col]
    const clean = sanitizeFromAddress(v)
    return clean || null
  } catch {
    return null
  }
}

/**
 * The SINGLE source of truth for a campaign's From header, used by BOTH the real send (sendCampaignNow) and the
 * test send (sendTestEmail) so a test shows EXACTLY the From a recipient will see — they can never diverge.
 * Precedence: per-campaign `from_address` → `EMAIL_BROADCAST_FROM` → platform default, with the friendly
 * `from_name` swapped on top. Fail-safe pre-migration (both reads return null → the broadcast/platform default).
 */
export async function resolveCampaignFromHeader(campaignId: string): Promise<string> {
  const fromAddress = await loadCampaignFromAddress(campaignId)
  const fromBase = fromAddress ?? BROADCAST_FROM
  return buildCampaignFrom(await loadCampaignFromName(campaignId), fromBase)
}

/**
 * Best-effort read of a campaign's per-send From NAME (the `from_name` column, added by the
 * 20261166000000_campaign_from_name migration). FAIL-SAFE: before that migration is applied the column does
 * not exist and PostgREST returns an error, which we swallow and treat as "no name set" (→ default From). The
 * column is selected via a `string`-typed variable (not a literal) so the not-yet-generated type never trips
 * the compiler. Returns the trimmed name, or null.
 */
export async function loadCampaignFromName(campaignId: string): Promise<string | null> {
  try {
    const db = createAdminClient()
    const col: string = 'from_name'
    const { data, error } = await db.from('campaigns').select(col).eq('id', campaignId).maybeSingle()
    if (error || !data) return null
    const v = (data as unknown as Record<string, unknown>)[col]
    return typeof v === 'string' && v.trim() ? v : null
  } catch {
    return null
  }
}

/**
 * The BRAND reply address for a broadcast. A recipient hits Reply and reaches the Frequency inbox, never
 * an individual's personal account. This is the address Resend inbound is pointed at (ADR-629): once inbound
 * is configured, every reply lands as a ticket on the CRM Inbox timeline (/admin/crm/inbox) and alerts the
 * owner. Override per-deployment with the EMAIL_REPLY_TO env var.
 */
const BRAND_REPLY_TO = 'hello@frequencylocal.com'

/**
 * Resolve the Reply-To for a campaign. It is ALWAYS the brand inbox (EMAIL_REPLY_TO env, else BRAND_REPLY_TO)
 * so replies feed the CRM Inbox as tickets, not anyone's private mailbox. The `campaignId` is accepted for a
 * future per-campaign/per-Space override but is intentionally unused today. Fail-safe: returns undefined only
 * if the configured value is not a valid address (the send then falls back to the noreply envelope).
 */
async function loadCampaignReplyTo(_campaignId: string): Promise<string | undefined> {
  const override = process.env.EMAIL_REPLY_TO
  const addr = (override && override.trim()) || BRAND_REPLY_TO
  return addr.includes('@') ? addr : undefined
}

/**
 * Best-effort read of a campaign's reply_mode (20261210000000_conversations_spine migration, ADR-812).
 * FAIL-SAFE: before that migration the column does not exist and PostgREST errors — swallowed and treated
 * as 'broadcast' (today's behavior), so an unmigrated DB never breaks a send. Selected via a string-typed
 * variable (not a literal) so the not-yet-generated type never trips the compiler.
 */
export async function loadCampaignReplyMode(campaignId: string): Promise<'broadcast' | 'conversation'> {
  try {
    const db = createAdminClient()
    const col: string = 'reply_mode'
    const { data, error } = await db.from('campaigns').select(col).eq('id', campaignId).maybeSingle()
    if (error || !data) return 'broadcast'
    return (data as unknown as Record<string, unknown>)[col] === 'conversation' ? 'conversation' : 'broadcast'
  } catch {
    return 'broadcast'
  }
}

/** The campaign creator profile id — the sender-trail owner for conversation mode. Fail-safe null. */
async function loadCampaignCreatorProfileId(campaignId: string): Promise<string | null> {
  try {
    const db = createAdminClient()
    const { data, error } = await db.from('campaigns').select('created_by').eq('id', campaignId).maybeSingle()
    if (error || !data) return null
    const v = (data as unknown as Record<string, unknown>).created_by
    return typeof v === 'string' && v ? v : null
  } catch {
    return null
  }
}

// ── Size guard (Gmail clips a message past ~102 KB) ─────────────────────────────
// We warn a touch under the clip so an operator can trim before the footer / unsubscribe
// gets cut off. Measured on the compiled HTML's UTF-8 byte length (what the mailbox sees).

/** Warn when the compiled HTML crosses this many bytes (95 KB, safely under Gmail's 102 KB clip). */
export const EMAIL_SIZE_WARN_BYTES = 95 * 1024

/** Pure: does this compiled HTML exceed the size guard? Unit-tested. */
export function exceedsEmailSizeGuard(html: string): boolean {
  return emailHtmlByteLength(html) > EMAIL_SIZE_WARN_BYTES
}

/** UTF-8 byte length of the compiled HTML (what a mailbox provider measures). Pure. */
export function emailHtmlByteLength(html: string): number {
  return Buffer.byteLength(html, 'utf8')
}

/** The human warning copy for an oversized email (voice canon: plain, no em dashes). */
export function emailSizeWarning(bytes: number): string {
  const kb = Math.round(bytes / 1024)
  return `This email is ${kb} KB. Gmail clips messages over about 102 KB, so the footer and unsubscribe link may be hidden. Trim the content before you send.`
}

// ── Voice lint (docs/CONTENT-VOICE.md §10.8 in code, lib/email-studio/voice-lint) ──
// The machine-checkable floor under every campaign an operator sends (LIVE-066). The module's own
// contract sets the severities and the send path honors them exactly: the EM / EN DASH is "the HARD
// rule (`hasEmDash`) ... the one a caller may refuse on" and copy carrying one "is not shippable as
// written", so scheduleCampaign and sendCampaignNow REFUSE on it; the banned-phrase and exclamation
// findings are "Warnings: a human decides", so they surface to the operator (the send panel's voice
// preflight) and never block a send.

/** A campaign doc's AUTHORED copy as one lintable string: subject + preheader + the per-block content
 *  map — the same assembly the preset suite holds every shipped template to (presets.test.ts). Pure. */
export function campaignAuthoredCopy(doc: EmailRenderDoc): string {
  const content = legacySpaceLayoutWriteError(doc.layout, null)
    ? upgradeLayout(doc.layout)?.rows.flatMap(row => row.cells.flat()).filter(node => !node.hidden).map(node => node.content ?? {})
    : (doc.layout as EntityLayout).content ?? {}
  return [doc.subject, doc.preheader, JSON.stringify(content)].join('\n')
}

/** The operator-facing refusal for the lint's one hard rule. Plain voice, actionable. */
export const VOICE_EM_DASH_ERROR =
  'This email contains an em or en dash. We keep those out of everything we send, so swap each one for a period, comma, or parentheses, then try again.'

/** How every email check refusal starts, so a caller can tell it from any other refusal. */
export const EMAIL_CHECK_REFUSAL = 'Fix this before it sends:'

/** THE EMAIL CHECK on a Frequency campaign (LIVE-3052): the compiled email with every merge tag at its fallback, read
 *  the way a recipient does. Frequency's voice, live prices and the lock rule; the shell owns the legal footer. Returns
 *  the refusal, or null when it passes. Pure over the doc. */
function campaignCheckError(doc: EmailRenderDoc): string | null {
  const compiled = compileEmailDoc(doc)
  const res = checkOutgoingEmail({
    kind: 'campaign',
    frequencyVoice: true,
    footerAddedLater: true,
    subject: applyMergeTags(doc.subject, {}, { fallbacks: MERGE_TAG_DEFAULT_FALLBACKS, escape: false }),
    body: applyMergeTags(compiled.html ?? '', {}, { fallbacks: MERGE_TAG_DEFAULT_FALLBACKS }),
  })
  return res.blocks.length > 0 ? `${EMAIL_CHECK_REFUSAL} ${emailCheckSummary(res)}` : null
}

/** Lint a stored campaign's authored copy. Returns the hard-rule flag plus the soft findings as
 *  operator-facing lines (the em dash line is excluded: it is the refusal, not a warning). */
export async function lintCampaignVoice(
  campaignId: string,
): Promise<ActionResult<{ hasEmDash: boolean; warnings: string[] }>> {
  const row = await loadCampaign(campaignId)
  if (!row) return fail('That campaign no longer exists.')
  const doc: EmailRenderDoc = { ...docFromRow(row), subject: row.subject }
  const lint = lintVoice(campaignAuthoredCopy(doc))
  return ok({
    hasEmDash: lint.hasEmDash,
    warnings: lint.violations.filter((v) => v.rule !== 'em-dash').map((v) => v.detail),
  })
}

// ── The pure lifecycle state machine ────────────────────────────────────────────
// draft -> scheduled -> sending -> sent ; scheduled -> cancelled ; sending -> paused -> sending

/** The send-lifecycle status held on `campaigns.status`. */
export type CampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'paused' | 'cancelled' | 'failed'

/** A lifecycle action an operator (or the sender) can take on a campaign. */
export type CampaignAction = 'schedule' | 'send' | 'complete' | 'pause' | 'resume' | 'cancel'

/** The allowed transitions. Anything not listed is refused (returns null). */
const TRANSITIONS: Record<CampaignStatus, Partial<Record<CampaignAction, CampaignStatus>>> = {
  draft: { schedule: 'scheduled', send: 'sending', cancel: 'cancelled' },
  scheduled: { send: 'sending', schedule: 'scheduled', pause: 'paused', cancel: 'cancelled' },
  sending: { complete: 'sent', pause: 'paused' },
  paused: { resume: 'sending', cancel: 'cancelled' },
  sent: {},
  cancelled: {},
  // A send that errored (stamped by the scheduled-send cron). RECOVERABLE: an operator can re-send it
  // or re-schedule it once the cause is fixed, instead of the campaign being stuck forever (before this,
  // 'failed' had no transitions, so the composer's Send/Schedule refused it — a dead end).
  failed: { send: 'sending', schedule: 'scheduled', cancel: 'cancelled' },
}

/**
 * The whole lifecycle policy as one pure function: given the current status and an action,
 * return the next status, or null when the transition is not allowed. Deterministic + total;
 * the truth table lives in the unit test.
 */
export function nextCampaignStatus(current: string, action: CampaignAction): CampaignStatus | null {
  const row = TRANSITIONS[current as CampaignStatus]
  if (!row) return null
  return row[action] ?? null
}

// ── Row loading + the EmailDoc it carries ───────────────────────────────────────

interface CampaignSendRow {
  id: string
  subject: string
  preheader: string | null
  block_json: EntityLayout | null
  segment: string
  status: string
  phase_id: string | null
  sent_at: string | null
  scheduled_for: string | null
  /** How many emails the LAST attempt queued (stamped by recordSendFailed / the sent write). Read
   *  by the re-send ledger check: a row that already queued someone is a prior attempt (LIVE-172). */
  recipient_count: number
}

const SEND_COLS =
  'id, subject, preheader, block_json, segment, status, phase_id, sent_at, scheduled_for, recipient_count'

// ── The send lease (scan2 L5-04, 2026-09-05) ────────────────────────────────────
// A campaign is claimed to 'sending' before the recipient loop and must NEVER be left there once
// sendCampaignNow returns: success writes 'sent', any failure writes 'failed' with the count queued
// so far and the error. The one way a row can still sit at 'sending' is a process that died mid-loop
// (a function timeout), and for that the claim stamps `sending_started_at`, the SAME lease column the
// scheduled-send cron and the drip runner use (scan2 L6-10, migration 20270345000800, the shared
// isSendingLeaseStale / SENDING_LEASE_MS in lib/messaging/status.ts), so the console's 'stalled'
// reading and this refusal agree. A 'sending' row whose stamp is older than the lease is treated as
// abandoned and may be re-sent. A row with NO stamp is treated as in flight (fail closed), exactly as
// the cron treats it: pre-migration the column does not exist, and a row stranded before the column
// existed is moved by hand (the note at the bottom of that migration).

/** Whether a 'sending' row's lease has run out. Untyped read of `sending_started_at` (the generated
 *  types are regenerated separately, ADR-246). FAIL CLOSED: unreadable / missing / pre-migration = in
 *  flight. */
async function sendLeaseExpired(campaignId: string, now: number = Date.now()): Promise<boolean> {
  try {
    const db = createAdminClient()
    const col: string = 'sending_started_at'
    const { data, error } = await db.from('campaigns').select(col).eq('id', campaignId).maybeSingle()
    if (error || !data) return false
    const v = (data as unknown as Record<string, unknown>)[col]
    return typeof v === 'string' && isSendingLeaseStale(v, now)
  } catch {
    return false
  }
}

/** Best-effort write of the lease / error columns (`sending_started_at`, `send_error`), untyped because
 *  they are newer than the generated types. Pre-migration the update errors and the send goes on
 *  without a lease, exactly as before. Never throws. */
async function stampSendColumns(campaignId: string, patch: Record<string, unknown>): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAdminClient() as unknown as { from: (t: string) => any }
    const { error } = await db.from('campaigns').update(patch).eq('id', campaignId)
    return !error
  } catch {
    return false
  }
}

/** Record a send that did not complete: status 'failed', `recipient_count` = how many emails were
 *  queued before it stopped, and the error on `send_error`. The status write is what gets the row out
 *  of 'sending', so it is tried twice before giving up; the error note is best-effort. */
async function recordSendFailed(campaignId: string, queuedSoFar: number, message: string): Promise<boolean> {
  const db = createAdminClient()
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { error } = await db
      .from('campaigns')
      .update({ status: 'failed', recipient_count: queuedSoFar })
      .eq('id', campaignId)
    if (!error) {
      await stampSendColumns(campaignId, { send_error: message.slice(0, 500) })
      return true
    }
    console.error('[email-studio] could not record the failed send', { campaignId, attempt, error: error.message })
  }
  return false
}

/** Operator copy for a send that stopped part-way: what was queued, what the status is now, and what
 *  sending again does. Exported for the test. Plain voice, no em dashes. */
export function sendStoppedCopy(queued: number, recorded: boolean): string {
  const status = recorded
    ? 'The campaign is marked failed.'
    : 'The campaign status could not be updated, so it may still show as sending.'
  if (queued === 0) return `The send stopped before any email was queued. ${status} Fix the cause and send again.`
  const n = queued === 1 ? '1 email was' : `${queued} emails were`
  // LIVE-172: this used to end "Sending again reaches the whole audience, including the people
  // already queued", which was true and is now not: every queued recipient has a ledger row, and
  // the next send skips them.
  return `The send stopped after ${n} queued. ${status} Sending again picks up where it stopped and skips the people already queued.`
}

/** What is recorded on `send_error` when the ledger cannot be read on a re-send (LIVE-172). */
const LEDGER_UNREADABLE_ERROR =
  'Could not read the send ledger, so the people already queued could not be identified. Nothing was sent.'

/** Operator copy for a re-send that refused because the ledger could not be read. Sending to a
 *  whole audience twice is worse than sending late, so the refusal is the safe answer. Exported for
 *  the test. Plain voice, no em dashes. */
export function ledgerUnreadableCopy(recorded: boolean): string {
  const status = recorded
    ? 'The campaign is marked failed.'
    : 'The campaign status could not be updated, so it may still show as sending.'
  return `Nothing was sent. This campaign was sent before, and the record of who already received it could not be read, so sending now could reach those people twice. ${status} Try again in a few minutes.`
}

/** Operator copy for the rarer case: every email was queued but the 'sent' write failed. */
export function sentUnrecordedCopy(queued: number, recorded: boolean): string {
  const status = recorded ? 'It is marked failed with a note instead.' : 'It may still show as sending.'
  return `All ${queued} emails were queued, but the campaign could not be marked sent. ${status} Do not send it again: those emails already went out.`
}

async function loadCampaign(campaignId: string): Promise<CampaignSendRow | null> {
  const db = createAdminClient()
  const { data } = await db.from('campaigns').select(SEND_COLS).eq('id', campaignId).maybeSingle()
  if (!data) return null
  return {
    id: String(data.id),
    subject: String(data.subject ?? ''),
    preheader: (data.preheader as string) ?? null,
    block_json: (data.block_json as EntityLayout | null) ?? null,
    segment: String(data.segment ?? ''),
    status: String(data.status ?? 'draft'),
    phase_id: (data.phase_id as string) ?? null,
    sent_at: (data.sent_at as string) ?? null,
    scheduled_for: (data.scheduled_for as string) ?? null,
    recipient_count: Number(data.recipient_count ?? 0) || 0,
  }
}

/** The EmailDoc a campaign row carries: block_json is the body layout; subject + preheader
 *  live on their own columns. Fail-safe: a null block_json yields an empty layout. */
function docFromRow(row: CampaignSendRow): EmailRenderDoc {
  // Legacy campaign reads historically compile the stored layout directly; retain that output.
  const layout = legacySpaceLayoutWriteError(row.block_json, null)
    ? parseEmailRenderLayout(row.block_json) ?? { rows: [] }
    : row.block_json ?? { rows: [] }
  return { layout, subject: row.subject ?? '', preheader: row.preheader ?? '' }
}

// ── Per-recipient merge variables ────────────────────────────────────────────────
// The curated safe set (types.ts MERGE_TAG_VARIABLES): a contact's first / last name +
// email. We derive first / last from the contact's display_name (there is no split name
// column). All values are HTML-escaped by applyMergeTags, so a merge value cannot inject.

interface ContactVars {
  firstName: string
  lastName: string
  email: string
}

/** Split a display name into first / rest. Pure. */
function splitName(displayName: string | null): { firstName: string; lastName: string } {
  const trimmed = (displayName ?? '').trim()
  if (!trimmed) return { firstName: '', lastName: '' }
  const parts = trimmed.split(/\s+/)
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') }
}

/** Build the `{{contact.*}}` variable bag for one recipient. Pure. */
function mergeVars(c: ContactVars): Record<string, string> {
  return {
    'contact.first_name': c.firstName,
    'contact.last_name': c.lastName,
    'contact.email': c.email,
  }
}

/** Load display_name for a set of contact ids so the send loop can personalize. Fail-safe to {}. */
async function loadContactNames(contactIds: string[]): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>()
  if (!contactIds.length) return map
  const db = createAdminClient()
  // 100 ids per read: ids ride in the request URL, and one `.in()` of thousands overflows it.
  for (let i = 0; i < contactIds.length; i += FAN_OUT_CHUNK) {
    const { data } = await db.from('contacts').select('id, display_name').in('id', contactIds.slice(i, i + FAN_OUT_CHUNK))
    for (const r of data ?? []) map.set(String(r.id), (r.display_name as string) ?? null)
  }
  return map
}

// ── Audience count ───────────────────────────────────────────────────────────────

export interface AudienceResult {
  segment: string
  count: number
  /** The email account's daily sending cap (EMAIL_DAILY_SEND_LIMIT), or null when not set. */
  dailyLimit: number | null
}

/** Resolve an explicit segment key to a count (used by the send-panel preview). */
export async function countAudience(segment: SegmentKey): Promise<ActionResult<AudienceResult>> {
  try {
    // EMAIL-085: an account-less contact counts only with a permission record (contact_consents).
    const recipients = await keepConsentedRecipients(await resolveSegment(segment))
    return ok({ segment, count: recipients.length, dailyLimit: parseDailyLimit(process.env.EMAIL_DAILY_SEND_LIMIT) })
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not resolve that audience.')
  }
}

// ── scheduleCampaign: validate + arm a future send ───────────────────────────────

/**
 * Schedule a campaign: validate the doc compiles + has a subject + a non-empty audience,
 * then set status 'scheduled' and store the chosen segment + send time. Scheduling reuses
 * the existing `campaigns.scheduled_for` timestamp column (no migration). It deliberately
 * does NOT touch approval_status: a spine-tracked campaign's approval is governed by the
 * spine and is re-checked at the real send (assertApproved).
 */
export async function scheduleCampaign(
  campaignId: string,
  input: { segment: SegmentKey; scheduledAt: string },
): Promise<ActionResult<{ scheduledFor: string; count: number }>> {
  const row = await loadCampaign(campaignId)
  if (!row) return fail('That campaign no longer exists.')

  const next = nextCampaignStatus(row.status, 'schedule')
  if (!next) return fail(`A ${row.status} campaign cannot be scheduled.`)

  const when = new Date(input.scheduledAt)
  if (Number.isNaN(when.getTime())) return fail('Pick a valid date and time to send.')
  if (when.getTime() <= Date.now()) return fail('The send time has to be in the future.')

  const doc: EmailRenderDoc = { ...docFromRow(row), subject: row.subject }
  if (!doc.subject.trim()) return fail('Add a subject line before you schedule.')
  const compiled = compileEmailDoc(doc)
  if (!compiled.html) return fail('This email has no content to send.')

  // Voice floor (voice-lint): scheduling ARMS a send, so the one hard rule is enforced here too.
  if (lintVoice(campaignAuthoredCopy(doc)).hasEmDash) return fail(VOICE_EM_DASH_ERROR)
  const checkError = campaignCheckError(doc)
  if (checkError) return fail(checkError)

  // EMAIL-082: the personal list only gets mail sent as Daniel.
  const personalError = input.segment === PERSONAL_LIST_SEGMENT ? personalListSenderError(input.segment, await loadCampaignFromName(campaignId)) : null
  if (personalError) return fail(personalError)

  const audience = await countAudience(input.segment)
  if ('error' in audience) return audience
  if (audience.data.count === 0) return fail('This audience is empty. Pick a segment with recipients.')

  const db = createAdminClient()
  const { error } = await db
    .from('campaigns')
    .update({ status: next, segment: input.segment, scheduled_for: when.toISOString() })
    .eq('id', campaignId)
  if (error) return fail('Could not schedule this campaign.')

  // EMAIL-086: scheduling locks the exact content and audience. Without the lock the send would go out unguarded,
  // so a lock that cannot be written un-schedules the campaign instead.
  if (!(await stampApprovalFingerprint(campaignId))) {
    await db.from('campaigns').update({ status: row.status }).eq('id', campaignId)
    return fail('Could not lock this campaign for sending. It was not scheduled. Try again.')
  }

  return ok({ scheduledFor: when.toISOString(), count: audience.data.count })
}

// ── The per-recipient send ledger (LIVE-172) ─────────────────────────────────────
//
// A send that stops part way is recorded 'failed' with the count queued so far (scan2 L5-04) and the
// operator can send it again, so "send again" is a NORMAL path, not a rare one. Nothing used to skip
// the people already queued: the second attempt re-sent to everyone the first attempt had reached,
// and the operator copy said so out loud. The Space campaign runner had already solved this
// (lib/spaces/campaigns-send-due.ts: a resumed fan-out sends only to recipients with no
// outreach_sends row for the campaign), so this is that pattern, on this sender:
//   • BEFORE the loop, read every recipient this campaign already has a ledger row for;
//   • skip them;
//   • after each enqueue, write the recipient's row at 'queued' — the same status and the same
//     meaning the Space seam gives it (lib/spaces/email.ts recordSend: a row exists the moment the
//     outbox has the job, because the send itself happens later, in the drain).
// The ledger row is keyed on the campaign, so a global campaign and a Space campaign that share the
// `campaigns` table also share this protection.

/** How many outreach_sends rows one ledger page holds. PostgREST caps an unranged select at 1000,
 *  and a truncated read would re-send to people who already got it. */
const LEDGER_PAGE = 1000

/** The recipients of `campaignId` that already have an outreach_sends row in any status but
 *  'failed' (queued, sent, delivered, bounced, complained, suppressed all mean "do not send
 *  again"), keyed both ways. Paged, so a large fan-out is read in full. NULL on a read error, which
 *  the caller must treat as "cannot tell" rather than "nobody". */
async function readLedgerRecipients(
  campaignId: string,
): Promise<{ contactIds: Set<string>; emails: Set<string> } | null> {
  const contactIds = new Set<string>()
  const emails = new Set<string>()
  try {
    const db = createAdminClient()
    for (let from = 0; ; from += LEDGER_PAGE) {
      const { data, error } = await db
        .from('outreach_sends')
        .select('contact_id, email')
        .eq('campaign_id', campaignId)
        .neq('status', 'failed')
        .range(from, from + LEDGER_PAGE - 1)
      if (error) return null
      const page = data ?? []
      for (const r of page) {
        if (r.contact_id) contactIds.add(String(r.contact_id))
        if (r.email) emails.add(String(r.email).toLowerCase())
      }
      if (page.length < LEDGER_PAGE) break
    }
    return { contactIds, emails }
  } catch {
    return null
  }
}

/** Commit a chunk of recipients to the ledger, at 'queued', in ONE insert: the outbox has the jobs, the
 *  sends happen in the drain. Best-effort and never throws, exactly like the Space seam's recordSend,
 *  because the emails are already enqueued by this point and a ledger blip must not fail a send that is
 *  going out (the outbox dedupe key, lib/email-studio/fan-out campaignDedupeKey, is what still stops a
 *  second copy). Needs a space to hang the rows on (outreach_sends.space_id is NOT NULL); with no root
 *  space resolved there is nothing to write, and the caller has already logged that. One retry, because
 *  a lost chunk of ledger rows is a chunk the next run re-evaluates. */
async function recordLedgerSends(
  spaceId: string,
  campaignId: string,
  recipients: { contactId: string | null; email: string }[],
  /** A broadcast send (EMAIL-077): the rows land 'sent' carrying the Resend broadcast id in resend_id,
   *  so the webhook can map data.broadcast_id plus the recipient back to this campaign and row. */
  broadcast?: { broadcastId: string },
): Promise<void> {
  if (recipients.length === 0) return
  const rows = recipients.map((r) => ({
    space_id: spaceId,
    campaign_id: campaignId,
    contact_id: r.contactId,
    email: r.email,
    status: broadcast ? 'sent' : 'queued',
    ...(broadcast ? { resend_id: broadcast.broadcastId } : {}),
  }))
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const db = createAdminClient()
      const { error } = await db.from('outreach_sends').insert(rows)
      if (!error) return
      console.error('[email-studio] ledger write failed', { campaignId, attempt, rows: rows.length, error: error.message })
    } catch (err) {
      console.error('[email-studio] ledger write failed', {
        campaignId,
        attempt,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}

/** One recipient, for the quiet-member sender (a handful per run). */
async function recordLedgerSend(input: {
  spaceId: string
  campaignId: string
  contactId: string | null
  email: string
}): Promise<void> {
  await recordLedgerSends(input.spaceId, input.campaignId, [{ contactId: input.contactId, email: input.email }])
}

/** Whether the campaign is still 'sending' (an operator may pause it while a long fan-out runs).
 *  Unreadable counts as still sending: pausing is best-effort, and a blip must not strand a send. */
async function stillSending(campaignId: string): Promise<boolean> {
  try {
    const db = createAdminClient()
    const { data, error } = await db.from('campaigns').select('status').eq('id', campaignId).maybeSingle()
    if (error || !data) return true
    return String((data as { status?: unknown }).status) === 'sending'
  } catch {
    return true
  }
}

/** Options a caller with a clock passes to sendCampaignNow. */
interface SendCampaignOptions {
  /** True once the caller's time budget is spent. The fan-out checks it between chunks and, when it
   *  fires, hands the unsent rest to the next cron run instead of running into the platform limit. */
  exhausted?: () => boolean
}

// ── sendCampaignNow: the real, gated, per-recipient send ─────────────────────────

/**
 * THE SEND. Idempotent (refuses an already-sent campaign). For a spine-tracked campaign
 * (phase_id set) it calls assertApproved FIRST, so nothing sends without approval. It compiles the
 * body from block_json, resolves the segment, and for each recipient runs the ONE unified
 * send-gate (suppression + consent + preference) before enqueuing a per-recipient email on
 * the durable outbox, with merge tags + one-click unsubscribe headers applied. Marks the
 * row 'sending' up front (so a double click cannot re-enter) then 'sent' with the count.
 * 2026-09-05 (scan2 L5-04): and NEVER leaves it at 'sending' on return. A failure after the claim
 * writes 'failed' with the count queued so far and the error; a failed 'sent' write is reported to
 * the operator instead of being discarded with an `ok`. The "already sending" refusal below applies
 * only while the send lease (SENDING_LEASE_MS, lib/messaging/status.ts) is live, so a row abandoned
 * by a dead process is re-sendable instead of stuck.
 * 2026-09-06 (LIVE-172): and a re-send never repeats a recipient. Every enqueue writes an
 * outreach_sends row for the campaign, and the loop skips anyone who already has one, so the
 * re-send an operator is invited to make picks up where the failed one stopped.
 */
export async function sendCampaignNow(
  campaignId: string,
  options: SendCampaignOptions = {},
): Promise<ActionResult<{ recipientCount: number; complete?: false }>> {
  const row = await loadCampaign(campaignId)
  if (!row) return fail('That campaign no longer exists.')

  // A quiet-member audience is evergreen (LIVE-2265): the daily trigger sends it, never this one-shot button.
  if (isQuietSegment(row.segment)) return fail(QUIET_ONE_SHOT_REFUSAL)

  // Idempotency: never double-send.
  if (row.status === 'sent' || row.sent_at) return fail('This campaign has already been sent.')
  if (row.status === 'sending' && !(await sendLeaseExpired(campaignId))) {
    return fail('This campaign is already sending.')
  }

  // An abandoned 'sending' row (lease expired) is re-claimed in place; the state machine has no
  // sending -> sending edge on purpose, so the re-claim is explicit here.
  const next = row.status === 'sending' ? 'sending' : nextCampaignStatus(row.status, 'send')
  if (!next) return fail(`A ${row.status} campaign cannot be sent.`)

  // THE GOVERNING RULE for a spine-tracked campaign: refuse unless the spine has approved this row.
  if (row.phase_id) {
    try {
      await assertApproved({ type: 'campaign', id: campaignId })
    } catch (err) {
      return fail(err instanceof Error ? err.message : 'Refused: this campaign is not approved.')
    }
  }

  const rawDoc: EmailRenderDoc = { ...docFromRow(row), subject: row.subject }
  const subjectTemplate = rawDoc.subject.trim()
  if (!subjectTemplate) return fail('The campaign has no subject to send.')

  // Voice floor (voice-lint, LIVE-066): the module's ONE hard rule. Copy with an em or en dash "is not
  // shippable as written", so the real send refuses BEFORE the row is claimed; the soft findings
  // (banned phrases, exclamations) are warnings the panel surfaces and never block.
  if (lintVoice(campaignAuthoredCopy(rawDoc)).hasEmDash) return fail(VOICE_EM_DASH_ERROR)
  const checkError = campaignCheckError(rawDoc)
  if (checkError) return fail(checkError)

  // EMAIL-082: the personal list only gets mail sent as Daniel (re-checked here, so a From name changed after
  // scheduling cannot slip through).
  const personalError = row.segment === PERSONAL_LIST_SEGMENT ? personalListSenderError(row.segment, await loadCampaignFromName(campaignId)) : null
  if (personalError) return fail(personalError)

  // EMAIL-086: the approval lock. A campaign approved or scheduled carries a fingerprint of its content and audience;
  // if either changed since, refuse BEFORE the claim and put it back in draft. Unlocked campaigns (Send now) pass.
  const lock = await checkApprovalFingerprint(campaignId)
  if (lock === 'unreadable') return fail(FINGERPRINT_UNREADABLE_COPY)
  if (lock === 'mismatch') {
    await resetChangedCampaign(campaignId)
    return fail(FINGERPRINT_MISMATCH_COPY)
  }

  // Resolve the data-bound Product card ONCE (before the recipient loop) so every recipient's email ships the
  // current catalog data, and expose its `{{product.*}}` tokens as merge fallbacks (Phase 4). The Event and
  // Circle cards refresh the same way (EMAIL-025).
  const doc: EmailRenderDoc = { ...rawDoc, layout: await resolveDataBlockRefs(await resolveProductRefs(rawDoc.layout)) }
  const productVars = productVarsFromLayout(doc.layout)

  // The send From: a per-campaign envelope ADDRESS (from_address) if set, else the broadcast default
  // (EMAIL_BROADCAST_FROM), else the platform noreply — then the friendly display NAME (from_name) swapped on
  // top. Fail-safe: pre-migration both reads return null and we send from the broadcast/platform default. The
  // from_address domain must be Resend-verified (an ops step); sanitizeFromAddress only format-checks it.
  const fromHeader = await resolveCampaignFromHeader(campaignId)

  // Reply-To so a recipient can just hit Reply and reach a human (the envelope From stays the verified
  // noreply domain). Precedence: EMAIL_REPLY_TO (a platform reply address — point it at the CRM inbound-
  // parse address to capture replies on the Inbox timeline) → else the campaign creator's own email, so a
  // reply lands in their inbox with zero setup. Null when neither resolves (replies fall back to noreply).
  const replyTo = await loadCampaignReplyTo(campaignId)

  // CONVERSATION mode (ADR-812): a ticketed 1:1 send. Each recipient gets a per-conversation Reply-To so
  // their reply routes back to the exact thread, and the send is recorded as an outbound conversation
  // message. DORMANT unless the composer set reply_mode='conversation' — the default 'broadcast' leaves
  // the recipient enqueue byte-for-byte identical to today. Requires an owner (the campaign creator) to
  // hang the sender trail on; if that cannot be resolved we fall back to broadcast so a send is never
  // blocked. The conversational From is a display-name swap onto the verified conversational identity.
  // 2026-09-05 (scan2 L3-06): conversation mode also needs the reply-address signing secret; without it
  // (production, CONVERSATION_TOKEN_SECRET unset) buildConversationReplyAddress throws mid-loop. Fall back
  // to broadcast the same way a missing owner does, so the send still lands (the predicate logs it).
  const replyMode = await loadCampaignReplyMode(campaignId)
  const ownerProfileId = replyMode === 'conversation' ? await loadCampaignCreatorProfileId(campaignId) : null
  const conversationMode = replyMode === 'conversation' && !!ownerProfileId && conversationSigningAvailable()
  // 2026-09-05 (scan2 L3-01 + L3-02): the conversational From comes from the shared helper, which takes
  // the ADDRESS out of EMAIL_CONVERSATION_FROM / EMAIL_FROM (either form, blank = unset) and puts the
  // campaign's display name in front of it, quoted when RFC 5322 needs it. Brand form (no "via").
  // EMAIL-170: a campaign is bulk mail even when replies come back as conversations, so when the
  // marketing sender (EMAIL_BROADCAST_FROM) is configured the From ADDRESS stays on it and only the
  // display name is the campaign's. Replies still route by the signed Reply-To, never by the From.
  const conversationFromHeader = conversationMode
    ? campaignConversationFrom(sanitizeFromName(await loadCampaignFromName(campaignId)) || null)
    : fromHeader

  const db = createAdminClient()

  // ATOMIC CLAIM (not a bare update): flip → 'sending' ONLY while the row is still in the status we
  // read above, and require a row to come back. Two concurrent approver clicks both pass the
  // read-checks at the top, but only ONE wins this conditional update — the loser sees 0 rows and
  // bails, so the recipient loop runs exactly once. (A bare `.eq('id', …)` update, as before, let
  // both callers proceed and double-sent the whole campaign.) Mirrors the space-campaigns cron claim.
  // A re-claim of an abandoned 'sending' row also re-asserts that the lease is STILL expired, so of two
  // runs that both saw it expire only the first wins (the winner's fresh stamp is no longer stale).
  const claimQuery = db.from('campaigns').update({ status: 'sending' }).eq('id', campaignId).eq('status', row.status)
  const { data: claimed } = await (row.status === 'sending'
    ? claimQuery.lt('sending_started_at', new Date(Date.now() - SENDING_LEASE_MS).toISOString())
    : claimQuery
  ).select('id')
  if (!claimed || (claimed as unknown[]).length === 0) {
    return fail('This campaign is already sending.')
  }
  // The lease: the moment this send took the row (scan2 L5-04). Best-effort, untyped, pre-migration no-op.
  await stampSendColumns(campaignId, { sending_started_at: new Date().toISOString(), send_error: null })

  let count = 0
  // Recipients this send skipped because an earlier attempt at this campaign already queued them
  // (LIVE-172). Counted outside the try so the terminal stamp can record the campaign's TOTAL
  // reach rather than only what this attempt added.
  let skippedTotal = 0
  // One clock for the whole fan-out, so the drip (bulkRunAfter below) is measured from when the
  // send STARTED, not from each enqueue — otherwise a slow render would stretch the stagger.
  const fanOutStartedAt = new Date()
  try {
    // EMAIL-085: an account-less contact is mailed only with a permission record (contact_consents).
    const recipients = await keepConsentedRecipients(await resolveSegment(row.segment))
    // The send-gate category depends on the campaign's PURPOSE first (a promotion is marketing whoever it is
    // addressed to, lib/email-studio/campaign-purpose), then on the AUDIENCE (sendCategoryForSegment):
    // `subscribed_members` is the opt-IN marketing audience → 'marketing' (email_marketing, opt-in);
    // `members` / `site_signups` / trait / place / event / direct-set are the operator's own
    // account-holders → 'lifecycle' (opt-OUT member newsletter each member can still unsubscribe from).
    const sendCategory = sendCategoryForPurpose(row.segment, await loadCampaignPurpose(db, campaignId))
    // Root space id for the profile-less path (the `all_contacts` audience). Resolved once: profile-less
    // imported leads are suppression-gated against the root space and unsubscribe via a root-space token.
    const rootSpaceId = await loadRootSpaceId()

    // RE-SEND SAFETY (LIVE-172): who has this campaign already been queued to? A first send finds
    // nothing here and behaves exactly as before. A RE-SEND (the operator sending a 'failed' row
    // again, or a dead sender's expired lease being re-claimed) finds the recipients the earlier
    // attempt reached and skips them below.
    // FAIL-CLOSED on an unreadable ledger, but only where it can do harm: if an earlier attempt
    // queued nothing there is nothing to double-send, so a first send proceeds. A double send is
    // the one outcome worse than a late one.
    const priorAttempt = row.status === 'failed' || row.status === 'sending' || row.recipient_count > 0
    const already = await readLedgerRecipients(campaignId)
    if (!already && priorAttempt) {
      // Keep the earlier attempt's count on the row: it is the evidence that a prior attempt
      // queued people, and zeroing it would make the NEXT try look like a first send.
      const recorded = await recordSendFailed(campaignId, row.recipient_count, LEDGER_UNREADABLE_ERROR)
      return fail(ledgerUnreadableCopy(recorded))
    }
    // Nothing to write the ledger against (no root space) means the NEXT re-send cannot skip
    // anyone. Say so in the log rather than sending in silence.
    if (!rootSpaceId) {
      console.warn('[email-studio] no root space: this send cannot be ledgered, a re-send would repeat it', {
        campaignId,
      })
    }
    // EMAIL-084 (Daniel, 2026-11-19, "One per 7 days"): a campaign or newsletter to an audience reserves each person's
    // weekly marketing slot after the send gate allows them. A 1:1 conversation send and a one-person audience are
    // personal mail, not marketing, so they do not count.
    const capOn = !conversationMode && recipients.length > 1
    const pending: typeof recipients = []
    for (const r of recipients) {
      // Already queued by an earlier attempt at this campaign: skip. Matched on the contact id AND
      // the address, because a segment can yield a recipient with no contact id.
      if (already && (already.contactIds.has(r.contactId) || already.emails.has(r.email.toLowerCase()))) skippedTotal++
      else pending.push(r)
    }

    // BROADCAST PATH (EMAIL-076, owner ruling 2026-11-18). Behind EMAIL_BROADCASTS_ENABLED, a broadcast-mode
    // campaign goes out as ONE Resend broadcast on the Marketing plan instead of one outbox email per person,
    // so it never spends the Transactional plan's daily allowance. The same send gate decides who is allowed;
    // the html is compiled once with Resend placeholders (lib/email-studio/broadcast.ts). Conversation mode
    // stays on the outbox: each recipient there needs their own reply address.
    if (broadcastsEnabled() && !conversationMode) {
      const allowed: { r: (typeof recipients)[number]; contact: BroadcastRecipient }[] = []
      for (let i = 0; i < pending.length; i += FAN_OUT_CHUNK) {
        const chunk = pending.slice(i, i + FAN_OUT_CHUNK)
        const names = await loadContactNames(chunk.map((r) => r.contactId))
        const gated = await mapLimit(chunk, FAN_OUT_CONCURRENCY, async (r) => {
          let manageUrl: string
          if (r.profileId) {
            const decision = await resolveSendGate(r.profileId, 'email', sendCategory, { email: r.email })
            if (!decision.allowed) return null
            // An opt-out made on Resend's own unsubscribe page lands as a root-Space suppression (the
            // contact.updated webhook), so a member is checked against it here too.
            if (rootSpaceId && (await isSuppressed(r.email, rootSpaceId))) return null
            manageUrl = buildManageEmailsUrl({ baseUrl: SITE_URL, profileId: r.profileId, category: 'lifecycle' })
          } else {
            if (!rootSpaceId) return null
            if (await isSuppressed(r.email, rootSpaceId)) return null
            manageUrl = buildSpaceUnsubscribeUrl({ baseUrl: SITE_URL, spaceId: rootSpaceId, email: r.email })
          }
          if (capOn && !(await reserveCampaignSend(db, { campaignId, email: r.email, profileId: r.profileId }))) return null
          const { firstName, lastName } = splitName(names.get(r.contactId) ?? null)
          return { r, contact: { email: r.email, firstName, lastName, manageUrl } }
        })
        for (const g of gated) if (g) allowed.push(g)
      }
      if (allowed.length > 0) {
        const fallbacks = { ...MERGE_TAG_DEFAULT_FALLBACKS, ...productVars }
        const compiled = compileEmailDoc(doc, { unsubscribeUrl: RESEND_UNSUBSCRIBE_PLACEHOLDER, manageUrl: MANAGE_URL_PLACEHOLDER })
        // EMAIL-077: keep the broadcast id. Resend reports each recipient's delivery, open and click with
        // data.broadcast_id, and the ledger rows below carry it so the webhook can attribute them.
        let broadcastId: string
        try {
          const sent = await sendCampaignAsBroadcast({
            campaignId,
            from: fromHeader,
            replyTo,
            subject: resolveStaticMergeTags(subjectTemplate, fallbacks),
            html: appendUtm(toResendMergeTags(compiled.html, fallbacks), { siteUrl: SITE_URL, campaignId }),
            text: toResendMergeTags(compiled.text, fallbacks, { escape: false }),
            recipients: allowed.map((a) => a.contact),
          })
          broadcastId = sent.broadcastId
        } catch (err) {
          // EMAIL-084: nothing went out, so give the weekly slots back before the failure is recorded.
          if (capOn) await releaseCampaignSends(db, campaignId, allowed.map((a) => a.r.email))
          throw err
        }
        count = allowed.length
        if (rootSpaceId) {
          await recordLedgerSends(
            rootSpaceId,
            campaignId,
            allowed.map((a) => ({ contactId: a.r.contactId || null, email: a.r.email })),
            { broadcastId },
          )
        }
        // SCAN-1386: the send shows on each person's timeline (the deal card reads it).
        await traceCampaignOnTimeline({
          campaignId,
          ownerProfileId: await loadCampaignCreatorProfileId(campaignId),
          spaceId: rootSpaceId ?? null,
          subject: resolveStaticMergeTags(subjectTemplate, fallbacks),
          recipients: allowed.map((a) => ({ contactId: a.r.contactId || null, profileId: a.r.profileId ?? null })),
        })
      }
    } else {
      // One recipient's email, or null when the gate refuses them. Pure per recipient, so a chunk builds
      // its recipients concurrently.
      const buildOne = async (r: (typeof recipients)[number], names: Map<string, string | null>) => {
        let unsubscribeUrl: string
        // "Manage emails" opens the preference page (adjust categories / resubscribe), kept DISTINCT from the
        // one-click unsubscribe so it never fires the opt-out on load.
        let manageUrl: string
        if (r.profileId) {
          // Member / profile-bearing contact: the ONE unified send-gate (suppression + consent +
          // preference) — the same seam the marketing composer and the beta send ride, run under the
          // audience's consent category (see above).
          const decision = await resolveSendGate(r.profileId, 'email', sendCategory, { email: r.email })
          if (!decision.allowed) return null
          // The unsubscribe link toggles the lifecycle preference (the broad email opt-out); a global
          // broadcast unsubscribe is a hard opt-out regardless of the send's gate category.
          unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: SITE_URL, profileId: r.profileId, category: 'lifecycle' })
          manageUrl = buildManageEmailsUrl({ baseUrl: SITE_URL, profileId: r.profileId, category: 'lifecycle' })
        } else {
          // Profile-less imported lead (only the `all_contacts` audience yields these). There is no profile
          // to run the member send-gate against, so gate by the hard suppression list (global OR root-space)
          // and rely on resolveSegment's not-unsubscribed filter — the opt-out subscriber model the owner
          // asked for. Unsubscribe rides the per-address root-space token (records a root-space suppression,
          // which isSuppressed then honors on the next send). A missing root space id → skip (fail-closed).
          if (!rootSpaceId) return null
          if (await isSuppressed(r.email, rootSpaceId)) return null
          unsubscribeUrl = buildSpaceUnsubscribeUrl({ baseUrl: SITE_URL, spaceId: rootSpaceId, email: r.email })
          // The per-Space /unsubscribe?s=&e= landing IS a preference center (opt down individual topics or
          // unsubscribe from everything), so "Manage emails" points a profile-less lead at that same token page.
          manageUrl = unsubscribeUrl
        }
        // EMAIL-084: the weekly marketing slot, reserved only once the gate has allowed this person.
        if (capOn && !(await reserveCampaignSend(db, { campaignId, email: r.email, profileId: r.profileId }))) return null
        const { firstName, lastName } = splitName(names.get(r.contactId) ?? null)
        // Per-recipient contact vars, plus the shared product vars resolved above (a product is the same for
        // every recipient, so it rides the fallbacks bag).
        const vars = mergeVars({ firstName, lastName, email: r.email })
        const fallbacks = { ...MERGE_TAG_DEFAULT_FALLBACKS, ...productVars }

        // Compile per recipient so the footer carries THIS recipient's unsubscribe link, then
        // resolve merge tags: HTML gets escaped values (default), text + subject stay raw.
        const compiled = compileEmailDoc(doc, { unsubscribeUrl, manageUrl })
        // Links back to this site carry utm_source/medium/campaign so first-touch attribution names the email.
        const html = appendUtm(applyMergeTags(compiled.html, vars, { fallbacks }), { siteUrl: SITE_URL, campaignId })
        const text = applyMergeTags(compiled.text, vars, { fallbacks, escape: false })
        const subject = applyMergeTags(subjectTemplate, vars, { fallbacks, escape: false })

        // Tag the campaign id so its delivery/engagement events attribute EXACTLY (not by the old
        // segment+window heuristic). It rides two channels Resend echoes back on the webhook: a
        // custom header and a tag. The recorder (lib/suppression.recordEmailEvent) writes whichever
        // it finds to email_events.campaign_id, and getCampaignMetrics counts by it.
        // The send identity. BROADCAST (default) is unchanged: the campaign From, the brand Reply-To, and the
        // one-click unsubscribe headers. CONVERSATION swaps in the conversational From, a per-recipient
        // reply address that routes back to this recipient's thread, a Message-ID for client threading, and
        // DROPS List-Unsubscribe (this is transactional 1:1 human mail, not bulk).
        let emailFrom = fromHeader
        let emailReplyTo: string | undefined = replyTo
        let emailHeaders: Record<string, string> = { ...listUnsubscribeHeaders(unsubscribeUrl), 'X-Campaign-Id': campaignId }

        if (conversationMode) {
          const conv = await openOrGetConversation({
            kind: 'crm',
            externalEmail: r.email,
            ownerProfileId: ownerProfileId!,
            subject,
            contactId: r.contactId,
            memberProfileId: r.profileId ?? null,
            // Scope spine (ADR-827): first-class campaign scope, dual-written next to the legacy
            // metadata.campaign_id convention the workspace/webhook readers still consume.
            scopeKind: 'campaign',
            scopeId: campaignId,
            metadata: { campaign_id: campaignId },
          })
          // A DB hiccup (or an unmigrated table) → conv is null; fall back to the broadcast identity for THIS
          // recipient so the send still lands (the reply just won't thread).
          if (conv) {
            const messageId = newConversationMessageId(conv.ref)
            emailFrom = conversationFromHeader
            // The campaign's display name masks the signed reply address (owner ruling 2026-10-12).
            emailReplyTo = withDisplayName(conversationFromHeader, buildConversationReplyAddress(conv.ref))
            emailHeaders = { 'Message-ID': messageId, 'X-Campaign-Id': campaignId }
            await appendConversationMessage({
              conversationId: conv.id,
              direction: 'outbound',
              authorKind: 'leader',
              authorId: ownerProfileId!,
              body: text,
              bodyHtml: html,
              externalMessageId: messageId,
              mirror: {
                ownerProfileId: ownerProfileId!,
                subjectKind: r.profileId ? 'profile' : 'contact',
                subjectId: r.profileId ?? r.contactId,
                subject,
                // The mirrored touch carries the campaign lane too (ADR-827 scope spine).
                scope: { kind: 'campaign', id: campaignId },
              },
            })
          }
        }
        return {
          r,
          payload: {
            to: r.email,
            from: emailFrom,
            ...(emailReplyTo ? { replyTo: emailReplyTo } : {}),
            subject,
            html,
            text,
            headers: emailHeaders,
            tags: [{ name: 'campaign_id', value: campaignId }],
          },
        }
      }

      // THE FAN-OUT, in chunks (lib/email-studio/fan-out.ts). Per chunk: build the emails with bounded
      // concurrency, queue them in ONE insert, write their ledger rows in ONE insert, checkpoint the
      // progress and the lease. Between chunks: stop if an operator paused the campaign, and hand the rest
      // to the next cron run when this run's clock is spent. A serial per-recipient loop did ~1 a second and
      // died at the 300 s limit 300 people into the 585 person launch send.
      let traceOwner: string | null | undefined
      for (let i = 0; i < pending.length; i += FAN_OUT_CHUNK) {
        if (i > 0) {
          if (!(await stillSending(campaignId))) {
            // Paused (or cancelled) while sending: leave the status the operator chose, report what went out.
            return ok({ recipientCount: count })
          }
          if (options.exhausted?.()) {
            // OUT OF TIME: hand the rest to the next run. Back to 'scheduled', due now, ONLY while the row is
            // still 'sending' (a pause must win). Everyone queued so far has a ledger row and an outbox
            // dedupe key, so the next run sends to the rest and to nobody twice. If this write fails the row
            // stays 'sending' with a live lease and the cron resumes it when the lease runs out.
            const progress = count + skippedTotal
            const { error: handoffError } = await db
              .from('campaigns')
              .update({ status: 'scheduled', recipient_count: progress, scheduled_for: new Date().toISOString() })
              .eq('id', campaignId)
              .eq('status', 'sending')
            if (handoffError) {
              console.error('[email-studio] could not hand the send to the next run', { campaignId, error: handoffError.message })
            }
            console.info('[email-studio] send handed to the next run', { campaignId, queued: count, remaining: pending.length - i })
            return ok({ recipientCount: count, complete: false as const })
          }
        }
        const chunk = pending.slice(i, i + FAN_OUT_CHUNK)
        const names = await loadContactNames(chunk.map((r) => r.contactId))
        const built = (await mapLimit(chunk, FAN_OUT_CONCURRENCY, (r) => buildOne(r, names))).filter(
          (b): b is NonNullable<typeof b> => b !== null,
        )
        if (built.length > 0) {
          // The BULK lane, dripped. A campaign is mail nobody is sitting and waiting for, so it must
          // never be the reason a welcome email misses the daily sending quota (LIVE-091: on
          // 2026-07-17 a 356-recipient campaign took the quota and two welcomes dead-lettered behind
          // it). `bulkRunAfter` staggers when each job becomes DUE so the fan-out cannot fill the
          // claim window either — the claim is ordered by run_after and knows nothing about lanes.
          try {
            await enqueueEmailBatch(
              built.map((b, k) => ({
                payload: b.payload,
                runAfter: bulkRunAfter(count + k, fanOutStartedAt),
                dedupeKey: campaignDedupeKey(campaignId, b.r),
              })),
              { lane: 'bulk' },
            )
          } catch (err) {
            // EMAIL-084: this chunk never queued, so its weekly slots go back before the failure is recorded.
            if (capOn) await releaseCampaignSends(db, campaignId, built.map((b) => b.r.email))
            throw err
          }
          count += built.length
          // COMMITTED: the outbox has the jobs, so these recipients must never be enqueued again for this
          // campaign. Written after the enqueue and best-effort, the same order and posture as the Space
          // seam (lib/spaces/email.ts): the emails are already going out, and a ledger blip must not fail
          // a send that succeeded.
          if (rootSpaceId) {
            await recordLedgerSends(
              rootSpaceId,
              campaignId,
              built.map((b) => ({ contactId: b.r.contactId || null, email: b.r.email })),
            )
          }
          // SCAN-1386: the send shows on each person's timeline. Conversation mode already mirrors
          // each message there (appendConversationMessage), so only the plain campaign is traced here.
          if (!conversationMode) {
            traceOwner ??= await loadCampaignCreatorProfileId(campaignId)
            await traceCampaignOnTimeline({
              campaignId,
              ownerProfileId: traceOwner,
              spaceId: rootSpaceId ?? null,
              // The subject with shared tokens filled and names left generic: one line for everyone.
              subject: resolveStaticMergeTags(subjectTemplate, { ...MERGE_TAG_DEFAULT_FALLBACKS, ...productVars }),
              recipients: built.map((b) => ({ contactId: b.r.contactId || null, profileId: b.r.profileId ?? null })),
            })
          }
        }
        // Checkpoint: the console shows live progress, a crash keeps its count, and a long run keeps its lease.
        await db.from('campaigns').update({ recipient_count: count + skippedTotal }).eq('id', campaignId)
        await stampSendColumns(campaignId, { sending_started_at: new Date().toISOString() })
      }
    }
    if (skippedTotal > 0) {
      console.info('[email-studio] re-send skipped recipients already queued', {
        campaignId,
        skipped: skippedTotal,
        queued: count,
      })
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[email-studio] sendCampaignNow send loop failed', { campaignId, queuedSoFar: count, error: message })
    // The atomic claim above already flipped the row to 'sending'. A failure AFTER the claim (the
    // likely one: resolveSegment / loadContactNames throwing before any recipient is enqueued) must
    // NOT strand the row in 'sending' — it could then never be re-sent (sendCampaignNow refuses a
    // 'sending' row, and there is no 'sending' -> draft/scheduled transition). Reset the status back to
    // the pre-claim value so the campaign is re-sendable. Best-effort; nothing is ever marked 'sent'.
    // 2026-09-05 (scan2 L5-04): that reset was fire-and-forget (its result discarded) and it erased
    // the evidence: a send that had already queued N emails went back to 'draft' as if nothing
    // happened. It is now recorded as 'failed' (re-sendable: failed -> send) with the count queued so
    // far on recipient_count and the error on send_error, the write is checked and retried, and the
    // operator copy says exactly what happened.
    // The count is this campaign's TOTAL reach (what this attempt queued plus what an earlier one
    // already had), so a second failure cannot walk the number backwards.
    const recorded = await recordSendFailed(campaignId, count + skippedTotal, message)
    return fail(sendStoppedCopy(count + skippedTotal, recorded))
  }

  // 2026-09-05 (scan2 L5-04): this write's result used to be discarded, so a failed update returned
  // `ok` while the row stayed at 'sending' forever (and could never be re-sent). Check it; if it fails,
  // get the row out of 'sending' the other way and tell the operator the truth.
  const { error: sentError } = await db
    .from('campaigns')
    .update({ status: 'sent', recipient_count: count + skippedTotal, sent_at: new Date().toISOString() })
    .eq('id', campaignId)
  if (sentError) {
    console.error('[email-studio] sendCampaignNow could not mark the campaign sent', {
      campaignId,
      queued: count,
      error: sentError.message,
    })
    const recorded = await recordSendFailed(
      campaignId,
      count + skippedTotal,
      `Queued ${count} emails but could not record the sent status: ${sentError.message}`,
    )
    return fail(sentUnrecordedCopy(count, recorded))
  }

  return ok({ recipientCount: count })
}

// ── Quiet-member re-engagement (LIVE-2265) ─────────────────────────────────────────

interface QuietSendResult {
  queued: number
  /** Members still due after the batch cap; the next run takes them. */
  remaining: number
}

/**
 * Send one EVERGREEN quiet-member campaign to the members who newly crossed its line (lib/email-studio/quiet.ts).
 * Called only by /api/cron/quiet-reengage. Refuses unless the approval spine approved the row (assertApproved) and the
 * row is not paused, cancelled or sent. Each person gets it once: the campaign's send ledger skips anyone it already
 * reached, and the outbox dedupe key stops two overlapping runs. FAIL-CLOSED on an unreadable ledger, because a
 * second copy is worse than a day's delay. Broadcast identity only (no conversation mode); the same send gate,
 * footer, unsubscribe headers and bulk lane as sendCampaignNow.
 */
export async function sendQuietCampaign(campaignId: string, limit: number): Promise<ActionResult<QuietSendResult>> {
  const row = await loadCampaign(campaignId)
  if (!row) return fail('That campaign no longer exists.')
  if (!isQuietSegment(row.segment)) return fail('This campaign is not aimed at a quiet-member audience.')
  if (['paused', 'cancelled', 'sent'].includes(row.status)) return fail(`A ${row.status} campaign is not sent by the trigger.`)
  try {
    await assertApproved({ type: 'campaign', id: campaignId })
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Refused: this campaign is not approved.')
  }
  const rawDoc: EmailRenderDoc = { ...docFromRow(row), subject: row.subject }
  const subjectTemplate = rawDoc.subject.trim()
  if (!subjectTemplate) return fail('The campaign has no subject to send.')
  if (lintVoice(campaignAuthoredCopy(rawDoc)).hasEmDash) return fail(VOICE_EM_DASH_ERROR)
  const checkError = campaignCheckError(rawDoc)
  if (checkError) return fail(checkError)

  const rootSpaceId = await loadRootSpaceId()
  if (!rootSpaceId) return fail('No root Space: a quiet-member send cannot be ledgered, so it does not run.')
  const already = await readLedgerRecipients(campaignId)
  if (!already) return fail(LEDGER_UNREADABLE_ERROR)

  const due = (await resolveSegment(row.segment)).filter(
    (r) => r.profileId && !already.contactIds.has(r.contactId) && !already.emails.has(r.email.toLowerCase()),
  )
  const batch = due.slice(0, Math.max(0, limit))
  if (!batch.length) return ok({ queued: 0, remaining: 0 })

  const doc: EmailRenderDoc = { ...rawDoc, layout: await resolveDataBlockRefs(await resolveProductRefs(rawDoc.layout)) }
  const productVars = productVarsFromLayout(doc.layout)
  const fromHeader = await resolveCampaignFromHeader(campaignId)
  const replyTo = await loadCampaignReplyTo(campaignId)
  const names = await loadContactNames(batch.map((r) => r.contactId))
  const startedAt = new Date()
  const capDb = createAdminClient()
  let queued = 0
  for (const r of batch) {
    const profileId = r.profileId as string
    const decision = await resolveSendGate(profileId, 'email', 'marketing', { email: r.email })
    if (!decision.allowed) continue
    // EMAIL-084: one marketing email per person per 7 days. A capped member is not ledgered, so tomorrow's run tries again.
    if (!(await reserveCampaignSend(capDb, { campaignId, email: r.email, profileId }))) continue
    const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: SITE_URL, profileId, category: 'lifecycle' })
    const manageUrl = buildManageEmailsUrl({ baseUrl: SITE_URL, profileId, category: 'lifecycle' })
    const { firstName, lastName } = splitName(names.get(r.contactId) ?? null)
    const vars = mergeVars({ firstName, lastName, email: r.email })
    const fallbacks = { ...MERGE_TAG_DEFAULT_FALLBACKS, ...productVars }
    const compiled = compileEmailDoc(doc, { unsubscribeUrl, manageUrl })
    const html = appendUtm(applyMergeTags(compiled.html, vars, { fallbacks }), { siteUrl: SITE_URL, campaignId })
    const text = applyMergeTags(compiled.text, vars, { fallbacks, escape: false })
    const subject = applyMergeTags(subjectTemplate, vars, { fallbacks, escape: false })
    try {
      await enqueueEmail(
        {
          to: r.email,
          from: fromHeader,
          ...(replyTo ? { replyTo } : {}),
          subject,
          html,
          text,
          headers: { ...listUnsubscribeHeaders(unsubscribeUrl), 'X-Campaign-Id': campaignId },
          tags: [{ name: 'campaign_id', value: campaignId }],
        },
        { lane: 'bulk', runAfter: bulkRunAfter(queued, startedAt), dedupeKey: quietDedupeKey(campaignId, r.contactId) },
      )
    } catch (err) {
      await releaseCampaignSends(capDb, campaignId, [r.email])
      throw err
    }
    queued++
    await recordLedgerSend({ spaceId: rootSpaceId, campaignId, contactId: r.contactId || null, email: r.email })
  }
  if (queued > 0) {
    const db = createAdminClient()
    await db
      .from('campaigns')
      .update({ recipient_count: row.recipient_count + queued })
      .eq('id', campaignId)
  }
  return ok({ queued, remaining: due.length - batch.length })
}

// ── Lifecycle transitions: pause / cancel ────────────────────────────────────────

/**
 * Pause a campaign. Best-effort while sending (the in-flight loop is not interrupted, but a
 * scheduled campaign will not fire and the status reflects the hold). Guarded by the pure
 * state machine: only a scheduled or sending campaign can pause.
 */
export async function pauseCampaign(campaignId: string): Promise<ActionResult<{ status: CampaignStatus }>> {
  const row = await loadCampaign(campaignId)
  if (!row) return fail('That campaign no longer exists.')
  const next = nextCampaignStatus(row.status, 'pause')
  if (!next) return fail(`A ${row.status} campaign cannot be paused.`)
  const db = createAdminClient()
  const { error } = await db.from('campaigns').update({ status: next }).eq('id', campaignId)
  if (error) return fail('Could not pause this campaign.')
  return ok({ status: next })
}

/** Cancel a campaign (terminal). A scheduled or paused campaign can be cancelled; an
 *  in-flight send cannot (pause it first). Guarded by the state machine. */
export async function cancelCampaign(campaignId: string): Promise<ActionResult<{ status: CampaignStatus }>> {
  const row = await loadCampaign(campaignId)
  if (!row) return fail('That campaign no longer exists.')
  const next = nextCampaignStatus(row.status, 'cancel')
  if (!next) return fail(`A ${row.status} campaign cannot be cancelled.`)
  const db = createAdminClient()
  const { error } = await db.from('campaigns').update({ status: next, scheduled_for: null }).eq('id', campaignId)
  if (error) return fail('Could not cancel this campaign.')
  return ok({ status: next })
}

/** The approved, still-running campaigns aimed at a quiet audience, oldest first. Lives here, beside the other
 *  admin-client reads in this module, so the cron route itself stays off the service-role ratchet. */
export async function listApprovedQuietCampaigns(): Promise<{ data: { id: unknown }[]; error: string | null }> {
  const db = createAdminClient()
  const { data, error } = await db
    .from('campaigns')
    .select('id, segment')
    .in('segment', Object.keys(QUIET_SEGMENT_DAYS))
    .in('approval_status', ['approved', 'scheduled'])
    .not('status', 'in', '(paused,cancelled,sent)')
    .order('created_at', { ascending: true })
  return { data: data ?? [], error: error ? error.message : null }
}
