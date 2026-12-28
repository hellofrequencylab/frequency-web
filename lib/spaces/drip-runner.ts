// PER-SPACE DRIP RUNNER (the FIRE job, ADR-561). Drains DUE drip enrollments: for each enrollment whose
// next_run_at has passed, send the CURRENT step through the Space's system send seam (all anti-spam
// gates + consent), then advance current_step / next_run_at, or mark 'done' at the end. Called from
// /api/cron/space-drips on a Vercel Cron (every 5 min), guarded by CRON_SECRET. Server-only.
//
// IDEMPOTENCY IS THE WHOLE POINT (mirrors campaigns-send-due.ts). Two overlapping cron runs must never
// double-send the same step. The mechanism is a CLAIM: for each due enrollment we run a CONDITIONAL
// update that flips status 'enrolled' -> 'sending' AND re-asserts status='enrolled' in the WHERE clause,
// returning the claimed row. Postgres serializes the two concurrent updates, so exactly ONE run's update
// matches the (still-'enrolled') row and gets it back; the other's WHERE no longer matches and returns
// nothing. The winner alone proceeds to send. After the send it advances (back to 'enrolled' with the
// next step + due time) or completes ('done'); on a consent/unsubscribe stop it marks 'stopped'.
// 2026-09-05 (scan2 L6-10): the claim now stamps sending_started_at (a LEASE, SENDING_LEASE_MINUTES in
// lib/messaging/status.ts). A 'sending' row whose lease has expired is a dead sender: the pass re-claims
// it (re-asserting status='sending' AND the stale stamp, so two passes still cannot both win) and resumes.
// If the ledger already holds a send to this contact from after the stale lease started, the step went
// out before the crash and the enrollment only ADVANCES; otherwise the step is sent.
//
// The send goes through the SAME system seam the scheduled-campaign cron uses (sendSpaceCampaignSystem,
// lib/spaces/email.ts), which re-runs EVERY anti-spam gate (email function enabled, kill-switch, daily
// cap, per-recipient consent + suppression, the outreach_sends ledger) with NO caller session. So the
// drip runner adds NO new send path and inherits all gating for free.
//
// A SUSPENDED OR ARCHIVED SPACE HOLDS, IT DOES NOT STOP (LIVE-727, ADR-1662). The seam refuses a Space
// that is not active with SPACE_NOT_ACTIVE_EMAIL_ERROR. Every other refusal stops the enrollment, which
// for a suspension would silently throw away every contact's place in the sequence. So that one refusal
// releases the claim back to 'enrolled' at the SAME step, due again in SPACE_HOLD_RECHECK_MS, and logs
// the hold. When staff reactivate the Space, the next pass after the recheck sends the step it was on.
//
// PERSONAL SEQUENCES (LIVE-2930). A sequence with mode 'personal' does NOT go through the campaign seam.
// Each step is a one-to-one note from a person (sequence.from_name), sent through the Space conversation
// path (startConversationMessage, the same primitive the Deal composer's send reaches) at the
// TRANSACTIONAL consent bar, which still refuses an unsubscribed, suppressed or bounced address. Plain
// text, no tracking, never batched; every body ends with the postal line and a "no thanks" way out. It
// goes out ONLY from the separate outreach subdomain (OUTREACH_FROM_DOMAIN; unset = every personal step
// holds, never the main domain). It sends only Tue to Thu 8 to 10am Pacific (a step due outside waits for
// the next window, spread across it), at most sequence.daily_cap (1 to 30, default 30) a Space per Pacific
// day, and at most one to a contact per day. The
// first step opens a conversation and the enrollment keeps its id; a later step marked reply_in_thread
// answers in it. EMAIL-107: with OUTREACH_GMAIL_ENABLED on, the founder lane (the root Frequency Space)
// sends instead from the Google Workspace outreach inboxes through the Gmail API (lib/comms/gmail-api.ts),
// capped per inbox by its warm-up ramp (outreach_mailboxes) rather than per Space; replies come back through
// the outreach-replies cron (EMAIL-108). Marketing mode is unchanged. Stop rules (reply, booking, claim, opt-out) live in
// lib/spaces/drip-enroll.ts stopDripEnrollments; advance and hold below only write a row still held in
// 'sending', so a stop that lands mid-pass is never undone.

import { notifyApprovalsWaiting } from '@/lib/spaces/approval-notice'
import type { WaitingEmail } from '@/lib/spaces/approval-notice-copy'
import { autopilotOwnGate, stampAutopilotSend, type OwnCache } from '@/lib/spaces/autopilot-own'
import { CREATOR_CALL_SPACE_SLUG, CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { SITE_URL } from '@/lib/site'
import { buildSpaceUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { listUnsubscribeHeaders } from '@/lib/email'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  sendSpaceCampaignSystem,
  SPACE_NOT_ACTIVE_EMAIL_ERROR,
} from '@/lib/spaces/email'
import {
  normalizeDripMode,
  normalizeFromName,
  inPersonalSendWindow,
  nextPersonalSendAt,
  inGmailOutreachWindow,
  nextGmailOutreachSendAt,
  GMAIL_OUTREACH_WINDOW_MS,
  pacificDayStart,
  personalCapRemaining,
  personalEmailBody,
  outreachFromAddress,
  personalEmailGate,
  founderFromLine,
  type DripMode,
} from '@/lib/spaces/drip-personal'
import { dripMergeValues, fillDripMergeFields, fillDripMergeFieldsHtml } from '@/lib/spaces/drip-merge'
import { compileBlockStep } from '@/lib/spaces/block-campaign'
import { autopilotStarter, starterSendLane } from '@/lib/spaces/autopilot-starters'
import { checkDripDraft, dripStepDraft, dripStepTemplate } from '@/lib/spaces/drip-check'
import { checkOutgoingEmail } from '@/lib/email-studio/send-check'
import { checkFounderRecipient } from '@/lib/crm/recipient-check'
import { claimEventVerdict, claimTokenFromLink, type ClaimEventFacts } from '@/lib/crm/claim-event-check'
import { envFlag, envStringOrNull } from '@/lib/env/string'
import { normalizeDelayHours } from '@/lib/spaces/automation'
import {
  APPROVAL_RECHECK_MS,
  approvalGate,
  normalizeApprovalMode,
  withApprovalHold,
  withoutApproval,
  withLetGo,
  type ApprovalMode,
} from '@/lib/spaces/drip-approval'
import { isError } from '@/lib/action-result'
import { log, briefError } from '@/lib/log'
import { SENDING_LEASE_MS } from '@/lib/messaging/status'
import { spaceEmailBrand } from '@/lib/spaces/email-colors'
import { renderCampaignHtml, type CampaignHtmlOptions } from '@/lib/spaces/campaign-html'
import { conditionTarget } from '@/lib/spaces/drip-condition'
import { hostingSpaceId } from '@/lib/events/belonging'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { previewCardUrl, previewEmailHtml, wantsPreviewCard } from '@/lib/spaces/preview-email'
import { FOUNDER_FROM_NAME } from '@/lib/crm/founder-outreach-copy'

/** How long a held enrollment (its Space is suspended or archived) waits before the runner looks at it
 *  again. Short enough that a reactivated Space resumes within the hour; long enough that a suspended
 *  Space's enrollments are not re-read on every 5-minute pass. */
export const SPACE_HOLD_RECHECK_MS = 60 * 60 * 1000

/** What one drip-fire pass reports. */
export interface DripRunResult {
  /** Due enrollments the pass looked at (before claiming). */
  due: number
  /** Enrollments this pass successfully CLAIMED (enrolled -> sending) and processed. */
  claimed: number
  /** Steps delivered (a send accepted by the seam). */
  sent: number
  /** Enrollments completed this pass (reached the end of their sequence). */
  completed: number
  /** Enrollments stopped this pass (consent revoked / sequence gone / send failed terminally). */
  stopped: number
  /** Enrollments HELD this pass because their Space is suspended or archived (LIVE-727): released back
   *  to 'enrolled' at the same step, due again after SPACE_HOLD_RECHECK_MS. */
  held: number
  /** The part of `held` that waits because the owner turned its personal sequence OFF. That is the owner's
   *  choice, not a stall, so the follow-up alarm counts it as handled at any hour (SCAN-1560). */
  paused: number
  /** The part of `held` that waits because the send rules scheduled it (window, once a day, daily or inbox
   *  cap, 72h spacing). Deliberate, so the follow-up alarm counts it as handled at any hour (SCAN-1590). */
  deferred: number
}

/** The subset of columns the fire path reads off a due enrollment. */
interface DueEnrollmentRow {
  id: string
  space_id: string | null
  sequence_id: string
  contact_id: string
  email: string
  current_step: number
  /** 'enrolled' (a fresh claim) or 'sending' (a stale lease being re-claimed, scan2 L6-10). */
  status: string
  /** The stale lease's start, on a re-claimed row; the resume check reads sends from this instant. */
  sending_started_at: string | null
  /** Personal mode (LIVE-2930): the last send, the opened conversation, the lead's line and the facts bag.
   *  Absent until the migration is applied (the legacy read leaves them undefined). */
  last_sent_at?: string | null
  conversation_id?: string | null
  personal_line?: string | null
  context?: Record<string, unknown> | null
}

/** A sequence's send settings (LIVE-2930). Before the migration every sequence reads as marketing. */
const PAUSED_RECHECK_MS = 60 * 60_000

interface SequenceMode {
  mode: DripMode
  fromName: string | null
  dailyCap: number | null
  /** The sequence's on/off switch. A personal sequence that is off holds its people (LIVE-2936). */
  enabled: boolean
  /** EMAIL-132: 'ask' holds each email for the owner's OK; 'auto' (the default) sends on schedule. */
  approvalMode: ApprovalMode
}

/** One drip step, as read for a send. */
interface StepRow {
  step_order: number
  delay_hours: number
  subject: string
  body: string
  enabled: boolean
  /** Personal mode: answer in the conversation the first step opened (LIVE-2930). */
  reply_in_thread?: boolean
  /** EMAIL-167: 'condition' sends nothing and branches on an RSVP. */
  kind?: string | null
  /** EMAIL-167: where a condition's yes jumps. */
  skip_to?: number | null
  /** EMAIL-202: the designed blocks from the Email app writer (null = the plain body). */
  block_json?: unknown
  /** EMAIL-202: a designed step's preview line. */
  preheader?: string | null
}

/** The Space's email brand for a drip step (EMAIL-024): its palette, wordmark and logo. A failed read sends
 *  the Frequency shell, never a held step. */
async function dripBrand(spaceId: string): Promise<CampaignHtmlOptions> {
  try {
    const { data } = await createAdminClient()
      .from('spaces')
      .select('name, brand_name, brand_logo_url, brand_accent, preferences')
      .eq('id', spaceId)
      .maybeSingle()
    const row = data as { name?: string | null; brand_name?: string | null; brand_logo_url?: string | null; brand_accent?: string | null; preferences?: unknown } | null
    if (!row) return {}
    return { brand: spaceEmailBrand({ name: row.name ?? '', brandName: row.brand_name, brandLogoUrl: row.brand_logo_url, brandAccent: row.brand_accent, preferences: row.preferences }) }
  } catch {
    return {}
  }
}

/** The enabled steps of a sequence, ascending by order. */
function orderedEnabled(steps: StepRow[]): StepRow[] {
  return steps.filter((s) => s.enabled !== false).sort((a, b) => a.step_order - b.step_order)
}

/**
 * Send every drip step whose enrollment is due. Idempotent: each enrollment is CLAIMED with a
 * conditional 'enrolled' -> 'sending' update before its step is sent, so two concurrent passes never
 * double-send. `limit` caps how many enrollments one pass claims. Fail-safe: a single enrollment's
 * error stops THAT enrollment ('stopped') and moves on; the pass never throws.
 */
export async function runDueSpaceDrips(limit = 200): Promise<DripRunResult> {
  const empty: DripRunResult = { due: 0, claimed: 0, sent: 0, completed: 0, stopped: 0, held: 0, paused: 0, deferred: 0 }
  const db = createAdminClient() as unknown as { from: (t: string) => Record<string, (...a: unknown[]) => unknown> }
  const nowIso = new Date().toISOString()
  // A 'sending' row claimed before this instant is a dead sender (scan2 L6-10): eligible to re-claim.
  const staleBefore = new Date(Date.now() - SENDING_LEASE_MS).toISOString()

  // Find due enrollments (status enrolled, next_run_at reached). Read-only; the claim below is the gate.
  // 2026-09-05 (scan2 L6-10): ALSO a 'sending' row whose lease expired. A NULL lease (a row claimed
  // before the column existed) is never matched by `lt`, so a pre-lease stranded row is left alone.
  let dueRows: DueEnrollmentRow[] = []
  // LIVE-2930: the personal columns are read when they exist; before the migration the select errors and
  // the pass reads the original columns, so marketing sequences never notice.
  const baseCols = 'id, space_id, sequence_id, contact_id, email, current_step, status, sending_started_at'
  const personalCols = `${baseCols}, last_sent_at, conversation_id, personal_line, context`
  try {
    const q = db.from('space_drip_enrollments') as unknown as {
      select: (c: string) => {
        or: (f: string) => {
          lte: (c: string, v: string) => {
            order: (c: string, o: { ascending: boolean }) => {
              limit: (n: number) => Promise<{ data: DueEnrollmentRow[] | null; error: unknown }>
            }
          }
        }
      }
    }
    const due = (cols: string) =>
      q
        .select(cols)
        .or(`status.eq.enrolled,and(status.eq.sending,sending_started_at.lt.${staleBefore})`)
        .lte('next_run_at', nowIso)
        .order('next_run_at', { ascending: true })
        .limit(limit)
    let { data, error } = await due(personalCols)
    if (error) ({ data, error } = await due(baseCols))
    if (error) {
      log.error('cron.space_drips.fetch_failed', { error: briefError(error) })
      return empty
    }
    dueRows = data ?? []
  } catch (err) {
    log.error('cron.space_drips.fetch_threw', { error: briefError(err) })
    return empty
  }
  if (dueRows.length === 0) return empty
  // EMAIL-113: while an outreach inbox is in warm-up weeks 1 to 2, the people most likely to reply go first
  // (past openers or clickers, then Daniel's personal list, then the rest). Only the order changes.
  if (envFlag('OUTREACH_GMAIL_ENABLED') && dueRows.length > 1) dueRows = await warmupOrder(dueRows)

  let claimed = 0
  let sent = 0
  let completed = 0
  let stopped = 0
  let held = 0
  let paused = 0
  let deferred = 0
  // Per-pass caches (LIVE-2930): each sequence's mode is read once, and each Space's personal sends today
  // are counted once and then kept current as this pass sends.
  const modes = new Map<string, SequenceMode>()
  const starterKinds = new Map<string, string | null>()
  const personalToday = new Map<string, number>()
  const ownCache: OwnCache = new Map()
  // EMAIL-141: emails this pass started holding for an OK, by Space, so each owner hears once per pass.
  const newlyWaiting = new Map<string, WaitingEmail[]>()

  for (const row of dueRows) {
    if (!row.space_id) {
      // An enrollment with no Space can never resolve a send. Stop it so it is not re-scanned.
      await markStatus(db, row.id, 'stopped', undefined, row.status === 'sending' ? 'sending' : 'enrolled')
      stopped++
      continue
    }

    // CLAIM: flip enrolled -> sending, re-asserting status='enrolled' so only one pass wins. A null
    // returned row means another pass already claimed it (or it changed status); skip it.
    // 2026-09-05 (scan2 L6-10): a RESUME re-asserts status='sending' AND the stale stamp instead.
    const resumed = row.status === 'sending'
    // The STALE lease's start, captured before the claim re-stamps it: the resume check reads sends
    // from this instant.
    const staleLeaseStart = row.sending_started_at
    let won = false
    try {
      won = await claimEnrollment(db, row.id, resumed ? staleBefore : null)
    } catch (err) {
      log.error('cron.space_drips.claim_threw', { id: row.id, error: briefError(err) })
      continue
    }
    if (!won) continue // lost the race, or a transient claim miss.
    claimed++

    try {
      // Load the sequence's steps (SPACE-scoped) and pick the CURRENT step: the first enabled step
      // at-or-after the enrollment's cursor (skips a since-disabled/deleted step instead of stalling).
      const steps = await readSteps(db, row.space_id, row.sequence_id)
      const enabled = orderedEnabled(steps)
      const step = enabled.find((s) => s.step_order >= row.current_step) ?? null
      if (!step) {
        // No step left at-or-after the cursor: the sequence is done for this contact.
        await markStatus(db, row.id, 'done')
        completed++
        continue
      }
      // EMAIL-167: a condition step sends nothing. It asks whether they RSVPed since joining, then moves them on.
      if (step.kind === 'condition') {
        const yes = await rsvpedSinceEnroll(row.space_id, row.id, row.contact_id)
        const target = conditionTarget(enabled, step, yes)
        if (target) {
          await advance(db, row.id, target.step_order, new Date(Date.now() + normalizeDelayHours(target.delay_hours) * 3_600_000).toISOString())
        } else {
          await markStatus(db, row.id, 'done')
          completed++
        }
        log.info('cron.space_drips.condition', { id: row.id, step: step.step_order, yes })
        continue
      }

      // RESUME (scan2 L6-10): the dead sender may have sent this step before it died. The seam writes
      // an outreach_sends row for this contact the moment a send is committed, so a row created at or
      // after the stale lease started means the step went out: advance without sending again.
      // FAIL-CLOSED: an unreadable ledger neither sends nor advances; the fresh lease expires and the
      // next pass retries. (A double send is the one outcome worse than a late one.)
      let alreadySent = false
      if (resumed) {
        const seen = await ledgerHasSendSince(db, row.space_id, row.contact_id, staleLeaseStart)
        if (seen === null) {
          log.error('cron.space_drips.resume_ledger_unreadable', { id: row.id })
          continue
        }
        alreadySent = seen
        log.info('cron.space_drips.resumed', { id: row.id, alreadySent })
      }

      // PERSONAL (LIVE-2930): one to one from a person through the conversation path, in the window,
      // under the cap. Everything it decides comes back as one outcome; marketing below is untouched.
      let seqMode = modes.get(row.sequence_id)
      if (!seqMode) {
        seqMode = await readSequenceMode(db, row.space_id, row.sequence_id)
        modes.set(row.sequence_id, seqMode)
      }
      if (seqMode.mode === 'personal' && !seqMode.enabled) {
        // OFF means nobody hears from this sequence, including people already in it: hold and look
        // again in an hour. Turning it back on resumes them where they were. (Marketing is unchanged.)
        await hold(db, row.id, row.current_step, new Date(Date.now() + PAUSED_RECHECK_MS).toISOString())
        held++
        paused++
        continue
      }
      // ASK ME FIRST (EMAIL-132): a sequence set to wait for the owner's OK holds each email until they answer
      // in the automation console. Skipped or unanswered for 48 hours, that one email passes by.
      if (!alreadySent) {
        const gate = approvalGate(seqMode.approvalMode, row.context, step.step_order, Date.now())
        if (gate.kind === 'hold') {
          await holdForApproval(db, row, step.step_order, gate.since)
          held++
          if (gate.fresh) {
            log.info('cron.space_drips.awaiting_approval', { id: row.id, step: step.step_order })
            const list = newlyWaiting.get(row.space_id) ?? []
            list.push({ subject: String(step.subject ?? ''), to: row.email, enrollmentId: row.id })
            newlyWaiting.set(row.space_id, list)
          }
          continue
        }
        if (gate.kind === 'skip' || gate.kind === 'expire') {
          const after = enabled.find((s) => s.step_order > step.step_order) ?? null
          await passApprovalStep(
            db,
            row,
            after ? { step: after.step_order, delayHours: after.delay_hours } : null,
            gate.kind === 'expire' ? step.step_order : null,
          )
          if (!after) completed++
          log.info('cron.space_drips.approval_passed', { id: row.id, step: step.step_order, why: gate.kind })
          continue
        }
      }
      if (seqMode.mode === 'personal') {
        const ctx = row.context && typeof row.context === 'object' ? row.context : {}
        // RESUME: the dead sender stamps context.last_step_sent the moment its send is accepted.
        const sentBefore =
          resumed && ctx.last_step_sent === step.step_order && typeof ctx.last_step_sent_at === 'string' &&
          !!staleLeaseStart && ctx.last_step_sent_at >= staleLeaseStart
        if (!sentBefore) {
          const outcome = await sendPersonalStep(db, row, step, seqMode, personalToday)
          if (outcome.kind === 'wait') {
            await hold(db, row.id, row.current_step, outcome.at.toISOString())
            held++
            if (outcome.scheduled) deferred++
            continue
          }
          if (outcome.kind === 'stop') {
            await markStatus(db, row.id, 'stopped', outcome.reason)
            stopped++
            log.warn('cron.space_drips.personal_stopped', { id: row.id, reason: outcome.reason })
            continue
          }
          sent++
        }
        const nextPersonal = enabled.find((s) => s.step_order > step.step_order) ?? null
        if (nextPersonal) {
          const nextRunAt = new Date(Date.now() + normalizeDelayHours(nextPersonal.delay_hours) * 3_600_000).toISOString()
          await advance(db, row.id, nextPersonal.step_order, nextRunAt)
        } else {
          await markStatus(db, row.id, 'done')
          completed++
        }
        continue
      }

      // Send the step through the system seam (all anti-spam gates + consent). One recipient: this
      // contact. The seam skips a suppressed/unconsented recipient (logged), so a non-consenting
      // contact simply doesn't receive this step; we still advance so the sequence progresses (the
      // NEXT step re-checks consent). A hard seam error stops the enrollment.
      if (!alreadySent) {
        // LIVE-2936: fill the merge fields for this contact (an empty field drops its line).
        const contact = await readContact(db, row.space_id, row.contact_id)
        const merge = mergeValuesFor(row, contact.displayName)
        const subject = fillDripMergeFields(step.subject, merge, { inline: true }) || step.subject
        // EMAIL-202: a step designed in the Email app writer sends its blocks in the Space's look. The check reads the
        // compiled words, filled for this contact, so a designed step is held for exactly what a plain one would be.
        const brandOpts = await dripBrand(row.space_id)
        const designed = step.block_json
          ? await compileBlockStep({ blockJson: step.block_json, subject, preheader: step.preheader ?? '', brand: brandOpts.brand })
          : null
        const text = designed ? fillDripMergeFields(designed.text, merge) : fillDripMergeFields(step.body, merge) // what the check reads; the html fills the same
        // LIVE-3052: the email check on what this contact will read (the seam adds the legal footer after).
        const check = checkOutgoingEmail({ kind: 'campaign', subject, body: text, to: row.email, fullName: contact.displayName, footerAddedLater: true })
        if (check.blocks.length > 0) {
          const at = await holdForCheck(db, row, step.step_order, check.blocks.map((b) => b.detail))
          await hold(db, row.id, row.current_step, (at.kind === 'wait' ? at.at : new Date(Date.now() + SPACE_HOLD_RECHECK_MS)).toISOString())
          held++
          continue
        }
        // EMAIL-135: an Autopilot event starter goes as the event's host to its own guest (ADR-1040).
        let kind = starterKinds.get(row.sequence_id)
        if (kind === undefined) {
          kind = await readSequenceStarterKind(db, row.space_id, row.sequence_id)
          starterKinds.set(row.sequence_id, kind)
        }
        // EMAIL-140: an Autopilot email that sends on its own keeps the switch sheet's promises: 25 a day, never 8 PM
        // to 7 AM in the Space's zone, and back to Ask me first when too many recent ones bounced.
        if (kind && seqMode.approvalMode === 'auto') {
          const own = await autopilotOwnGate(row.space_id, new Date(), ownCache)
          if (own) {
            const at = own === 'stopped' ? new Date(Date.now() + SPACE_HOLD_RECHECK_MS) : own
            await hold(db, row.id, row.current_step, at.toISOString())
            held++
            if (own !== 'stopped') deferred++
            continue
          }
        }
        const to = { recipients: [{ contactId: row.contact_id, email: row.email }], ...starterSendLane(autopilotStarter(kind), row.context) }
        const res = await sendSpaceCampaignSystem(row.space_id, designed
          ? { subject, html: fillDripMergeFieldsHtml(designed.html, merge), ...to }
          : {
            subject,
            html: renderCampaignHtml(fillDripMergeFields(step.body, merge), brandOpts),
            ...to,
          })
        if (isError(res) && res.error === SPACE_NOT_ACTIVE_EMAIL_ERROR) {
          // (LIVE-727) The Space is suspended or archived. HOLD, never stop: release the claim at the
          // same step, due again after the recheck window, so a reactivated Space picks up where it was.
          await hold(db, row.id, row.current_step, new Date(Date.now() + SPACE_HOLD_RECHECK_MS).toISOString())
          held++
          log.warn('cron.space_drips.held_space_not_active', { id: row.id, spaceId: row.space_id })
          continue
        }
        if (isError(res)) {
          // The seam refused entirely (kill-switch off, plan lost email, cap hit). STOP this enrollment
          // so it is not retried forever; the operator re-enables + re-enrolls. Logged for visibility.
          await markStatus(db, row.id, 'stopped')
          stopped++
          log.error('cron.space_drips.send_refused', { id: row.id, error: res.error })
          continue
        }
        if (res.data.sent > 0) sent++
        if (kind && res.data.sent > 0) await stampAutopilotSend(row.space_id, row.id, ownCache)
      }

      // Advance to the next enabled step after the one we just sent, or complete.
      const next = enabled.find((s) => s.step_order > step.step_order) ?? null
      if (next) {
        const nextRunAt = new Date(Date.now() + normalizeDelayHours(next.delay_hours) * 3_600_000).toISOString()
        await advance(db, row.id, next.step_order, nextRunAt)
      } else {
        await markStatus(db, row.id, 'done')
        completed++
      }
    } catch (err) {
      // A per-enrollment error: stop it (it is claimed in 'sending', so leaving it would strand it) and
      // move on. The pass never throws.
      await markStatus(db, row.id, 'stopped')
      stopped++
      log.error('cron.space_drips.enrollment_threw', { id: row.id, error: briefError(err) })
    }
  }

  // Rides the Autopilot switch (phase 1); off, the console still lists every waiting email.
  if (newlyWaiting.size > 0 && envFlag('SPACE_AUTOPILOT_ENABLED')) await notifyApprovalsWaiting(newlyWaiting)
  return { due: dueRows.length, claimed, sent, completed, stopped, held, paused, deferred }
}

// ── IO helpers (untyped admin-client seam; space_drip_enrollments not in generated types yet) ──────

/** CLAIM one enrollment: conditional 'enrolled' -> 'sending', re-asserting status='enrolled'. Returns
 *  true iff THIS pass won the claim (exactly one concurrent pass can).
 *  2026-09-05 (scan2 L6-10): the claim stamps the lease (sending_started_at). With `staleBefore` set it is
 *  a RESUME claim: re-asserts status='sending' AND sending_started_at < staleBefore, so of two passes
 *  that both saw the expired lease only the first update matches (the winner's fresh stamp is not `lt`). */
async function claimEnrollment(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  id: string,
  staleBefore: string | null,
): Promise<boolean> {
  type Terminal = {
    select: (c: string) => { maybeSingle: () => Promise<{ data: { id: string } | null; error: unknown }> }
  }
  const q = db.from('space_drip_enrollments') as unknown as {
    update: (p: Record<string, unknown>) => {
      eq: (c: string, v: string) => {
        eq: (c: string, v: string) => Terminal & { lt: (c: string, v: string) => Terminal }
      }
    }
  }
  const byId = q.update({ status: 'sending', sending_started_at: new Date().toISOString() }).eq('id', id)
  const guarded = staleBefore
    ? byId.eq('status', 'sending').lt('sending_started_at', staleBefore)
    : byId.eq('status', 'enrolled')
  const { data, error } = await guarded.select('id').maybeSingle()
  return !error && !!data
}

/**
 * EMAIL-113: re-order due rows for the Gmail lane while any active inbox is in its first two warm-up weeks.
 * Reads the inboxes, which due addresses opened or clicked Frequency mail before (email_events), and which
 * contacts are on the personal list (contacts.source 'import'). Fail-open to the original order: a read
 * fault never stops a send, it only loses the preference.
 */
async function warmupOrder(rows: DueEnrollmentRow[]): Promise<DueEnrollmentRow[]> {
  try {
    const [{ listOutreachMailboxes }, core] = await Promise.all([
      import('@/lib/comms/outreach-mailboxes'),
      import('@/lib/comms/outreach-gmail-core'),
    ])
    const boxes = await listOutreachMailboxes({ activeOnly: true })
    if (!boxes || boxes.length === 0) return rows
    const today = core.pacificDate(new Date())
    if (!core.outreachWarmupOrderingActive(boxes.map((b) => ({ warmupStartedOn: b.warmup_started_on })), today)) return rows

    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => { in: (c: string, v: string[]) => { in: (c: string, v: string[]) => Promise<{ data: Record<string, unknown>[] | null; error: unknown }> } & Promise<{ data: Record<string, unknown>[] | null; error: unknown }> }
      }
    }
    const emails = [...new Set(rows.map((r) => (r.email ?? '').trim().toLowerCase()).filter(Boolean))]
    const contactIds = [...new Set(rows.map((r) => r.contact_id).filter(Boolean))]
    const [events, contacts] = await Promise.all([
      emails.length ? db.from('email_events').select('email').in('email', emails).in('event_type', ['opened', 'clicked']) : Promise.resolve({ data: [], error: null }),
      contactIds.length ? db.from('contacts').select('id, source').in('id', contactIds) : Promise.resolve({ data: [], error: null }),
    ])
    const engaged = new Set((events.error ? [] : events.data ?? []).map((e) => String(e.email ?? '').toLowerCase()))
    const personal = new Set((contacts.error ? [] : contacts.data ?? []).filter((c) => c.source === 'import').map((c) => String(c.id)))
    return core.orderByWarmupPriority(rows, (r) =>
      core.warmupSendPriority({ engaged: engaged.has((r.email ?? '').trim().toLowerCase()), personalList: personal.has(r.contact_id) }),
    )
  } catch (err) {
    log.warn('cron.space_drips.warmup_order_failed', { error: briefError(err) })
    return rows
  }
}

/** Whether the outreach_sends ledger holds a committed send (any status but 'failed') to `contactId`
 *  in `spaceId` created at or after `sinceIso`, the stale lease's start. True means the dead sender got
 *  the step out before it died. Null on a read error or a missing lease start (the caller treats null
 *  as "cannot resume"). Reads the ledger only; it never writes. */
async function ledgerHasSendSince(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  spaceId: string,
  contactId: string,
  sinceIso: string | null,
): Promise<boolean | null> {
  if (!sinceIso) return null
  const q = db.from('outreach_sends') as unknown as {
    select: (c: string) => {
      eq: (c: string, v: string) => {
        eq: (c: string, v: string) => {
          gte: (c: string, v: string) => {
            neq: (c: string, v: string) => {
              limit: (n: number) => Promise<{ data: { id: string }[] | null; error: unknown }>
            }
          }
        }
      }
    }
  }
  const { data, error } = await q
    .select('id')
    .eq('space_id', spaceId)
    .eq('contact_id', contactId)
    .gte('created_at', sinceIso)
    .neq('status', 'failed')
    .limit(1)
  if (error) return null
  return (data ?? []).length > 0
}

/** Read a sequence's steps, SPACE-scoped, ascending. FAIL-SAFE to []. */
async function readSteps(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  spaceId: string,
  sequenceId: string,
): Promise<StepRow[]> {
  const q = db.from('space_drip_steps') as unknown as {
    select: (c: string) => {
      eq: (c: string, v: string) => {
        eq: (c: string, v: string) => {
          order: (c: string, o: { ascending: boolean }) => Promise<{ data: StepRow[] | null; error: unknown }>
        }
      }
    }
  }
  const read = (cols: string) =>
    q.select(cols).eq('space_id', spaceId).eq('sequence_id', sequenceId).order('step_order', { ascending: true })
  // LIVE-2930: reply_in_thread when the column exists, else the original columns (before the migration).
  // EMAIL-167: the condition columns when they exist (before the migration the select errors and drops them).
  // EMAIL-202: the designed columns when they exist (before the migration the select errors and drops them).
  const designed = await read('step_order, delay_hours, subject, body, enabled, reply_in_thread, kind, skip_to, block_json, preheader')
  if (!designed.error) return designed.data ?? []
  const branch = await read('step_order, delay_hours, subject, body, enabled, reply_in_thread, kind, skip_to')
  if (!branch.error) return branch.data ?? []
  const first = await read('step_order, delay_hours, subject, body, enabled, reply_in_thread')
  if (!first.error) return first.data ?? []
  const { data } = await read('step_order, delay_hours, subject, body, enabled')
  return data ?? []
}

/** EMAIL-135: the Autopilot starter a sequence stands for (its autopilot_kind), SPACE-scoped. FAIL-SAFE to
 *  null: an unreadable row sends as marketing, exactly as before. */
async function readSequenceStarterKind(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  spaceId: string,
  sequenceId: string,
): Promise<string | null> {
  try {
    const q = db.from('space_drip_sequences') as unknown as {
      select: (c: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
          }
        }
      }
    }
    const { data, error } = await q.select('autopilot_kind').eq('id', sequenceId).eq('space_id', spaceId).maybeSingle()
    return !error && typeof data?.autopilot_kind === 'string' ? data.autopilot_kind : null
  } catch {
    return null
  }
}

/** A sequence's send settings, SPACE-scoped (LIVE-2930). FAIL-SAFE to marketing: an unreadable row, or a
 *  database without the columns yet, sends exactly as every sequence did before. */
async function readSequenceMode(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  spaceId: string,
  sequenceId: string,
): Promise<SequenceMode> {
  const marketing: SequenceMode = { mode: 'marketing', fromName: null, dailyCap: null, enabled: true, approvalMode: 'auto' }
  try {
    const q = db.from('space_drip_sequences') as unknown as {
      select: (c: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
          }
        }
      }
    }
    const { data, error } = await q
      .select('mode, from_name, daily_cap, enabled, approval_mode')
      .eq('id', sequenceId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) return marketing
    return {
      mode: normalizeDripMode(data.mode),
      fromName: normalizeFromName(data.from_name),
      dailyCap: typeof data.daily_cap === 'number' ? data.daily_cap : null,
      enabled: data.enabled !== false,
      approvalMode: normalizeApprovalMode(data.approval_mode),
    }
  } catch {
    return marketing
  }
}

/** What one personal step came to: sent, wait until `at` (outside the window, or a cap is spent), or stop. */
// `scheduled` marks a wait the send rules chose on purpose (outside the window, already sent today, the
// daily or inbox cap, the 72h spacing). That is handled work, not a stall (SCAN-1590).
type PersonalOutcome = { kind: 'sent' } | { kind: 'wait'; at: Date; scheduled?: true } | { kind: 'stop'; reason: string }

/** How many personal sends this Space made since `sinceIso`: enrollments of its personal sequences whose
 *  last send is today. One send per contact per day (sendPersonalStep enforces it) keeps this exact. Null
 *  on a read fault (the caller then waits rather than risk passing the cap). */
async function countPersonalSendsSince(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  spaceId: string,
  sinceIso: string,
): Promise<number | null> {
  try {
    const seqQ = db.from('space_drip_sequences') as unknown as {
      select: (c: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => Promise<{ data: { id: string }[] | null; error: unknown }>
        }
      }
    }
    const seqs = await seqQ.select('id').eq('space_id', spaceId).eq('mode', 'personal')
    if (seqs.error) return null
    const ids = (seqs.data ?? []).map((r) => r.id)
    if (ids.length === 0) return 0
    const enrQ = db.from('space_drip_enrollments') as unknown as {
      select: (c: string, o: { count: 'exact'; head: true }) => {
        eq: (c: string, v: string) => {
          in: (c: string, v: string[]) => {
            gte: (c: string, v: string) => Promise<{ count: number | null; error: unknown }>
          }
        }
      }
    }
    const { count, error } = await enrQ
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
      .in('sequence_id', ids)
      .gte('last_sent_at', sinceIso)
    return error ? null : (count ?? 0)
  } catch {
    return null
  }
}

/**
 * Send ONE personal step (LIVE-2930): one to one from a person, through the Space conversation path. In
 * order: the window (Tue to Thu 8 to 10am Pacific), one a contact a day, the Space's daily cap, the Space
 * holds and switches (the ones the campaign seam asks), the transactional consent bar plus the topic mute
 * and a member's own email switch (the console compose's gates), then the send. The first step opens (or
 * reuses) the conversation; a reply_in_thread step answers in the one the enrollment holds. A successful
 * send stamps the enrollment (conversation, thread Message-ID, last step) before it advances. The IO
 * dependencies load lazily, so a marketing-only pass never pulls the conversation stack.
 */
async function sendPersonalStep(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  row: DueEnrollmentRow,
  step: StepRow,
  seq: SequenceMode,
  personalToday: Map<string, number>,
): Promise<PersonalOutcome> {
  const spaceId = row.space_id as string
  const now = new Date()
  // FAIL CLOSED on the sending domain (owner ruling 2026-12-02): personal sends go only from the separate
  // outreach subdomain. Unset or malformed, the step HOLDS; it never falls back to the main send domain.
  const outreachAddress = outreachFromAddress(envStringOrNull('OUTREACH_FROM_DOMAIN'))
  // EMAIL-107: with OUTREACH_GMAIL_ENABLED on, the founder lane sends from the Google Workspace outreach
  // inboxes instead (decided below, once the Space is known); every other Space still needs the domain.
  const gmailOn = envFlag('OUTREACH_GMAIL_ENABLED')
  if (!outreachAddress && !gmailOn) {
    log.warn('cron.space_drips.personal_held_no_outreach_domain', { id: row.id })
    return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
  }
  const jitterMs = Math.floor(Math.random() * 90 * 60_000)
  // EMAIL-107: with the Gmail switch on, the lane is not known until the Space loads, so the first gate is
  // the Gmail window (Mon to Sat, 8 to 12, plus any one-off evening, a superset of Tue to Thu, 8 to 10); a Resend lane re-checks its
  // own narrower window once the lane is known. Held Gmail steps spread across the whole longer window.
  const gmailJitterMs = Math.floor(Math.random() * (GMAIL_OUTREACH_WINDOW_MS - 10 * 60_000))
  const nextWindowAt = (skipToday: boolean): Date =>
    gmailOn
      ? nextGmailOutreachSendAt(now, { skipToday, jitterMs: gmailJitterMs })
      : nextPersonalSendAt(now, { skipToday, jitterMs })
  if (gmailOn) {
    if (!inGmailOutreachWindow(now)) return { kind: 'wait', at: nextWindowAt(false), scheduled: true }
  } else if (!inPersonalSendWindow(now)) return { kind: 'wait', at: nextPersonalSendAt(now, { jitterMs }), scheduled: true }
  const dayStart = pacificDayStart(now).toISOString()
  if (row.last_sent_at && row.last_sent_at >= dayStart) {
    return { kind: 'wait', at: nextWindowAt(true), scheduled: true }
  }
  // The Space's daily cap (every lane but the Gmail one, which is capped per inbox below).
  let today = personalToday.get(spaceId)
  const spaceCapWait = async (): Promise<PersonalOutcome | null> => {
    if (today === undefined) {
      const counted = await countPersonalSendsSince(db, spaceId, dayStart)
      if (counted === null) return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
      today = counted
      personalToday.set(spaceId, today)
    }
    if (personalCapRemaining(today, seq.dailyCap) <= 0) {
      return { kind: 'wait', at: nextPersonalSendAt(now, { skipToday: true, jitterMs }), scheduled: true }
    }
    return null
  }
  // With OUTREACH_GMAIL_ENABLED off this is exactly the order it always ran in: the cap before the Space loads.
  if (!gmailOn) {
    const capped = await spaceCapWait()
    if (capped) return capped
  }

  const [
    { getSpaceById },
    { spaceEmailHold, isSpaceEmailEnabled },
    { spaceFunctionAvailable },
    { canEmailContact },
    { isContactTopicMuted },
    { resolveSendGate },
    { getConversationById },
    { startConversationMessage },
    { formatDisplayName },
  ] = await Promise.all([
    import('@/lib/spaces/store'),
    import('@/lib/spaces/email'),
    import('@/lib/spaces/functions'),
    import('@/lib/crm/contact-consent'),
    import('@/lib/comms/contact-preferences'),
    import('@/lib/comms/send-gate'),
    import('@/lib/comms/conversations'),
    import('@/lib/comms/conversation-compose'),
    import('@/lib/comms/from-address'),
  ])

  const space = await getSpaceById(spaceId)
  if (!space) return { kind: 'stop', reason: 'space_missing' }
  // LIVE-3782: a practice sandbox never sends personal outreach (Resend outreach domain or the Gmail inboxes).
  const { isSandboxSpace } = await import('@/lib/spaces/sandbox-guard')
  if (await isSandboxSpace(spaceId)) return { kind: 'stop', reason: 'sandbox' }
  // A suspended or archived Space holds (LIVE-727), it never stops.
  if (spaceEmailHold(space.status)) return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
  // FOUNDER LANE (owner ruling 2026-12-02 23:25Z: "these emails are supposed to be coming from Frequency as
  // Daniel Tyack, not emails from the @frequency profile"). Personal steps of the root Frequency Space are a
  // platform send from Daniel, so that Space's own email plan and switch do not gate them. Everything else
  // (window, cap, consent, suppression, mute, member switch, stop rules, the way out) still applies.
  const founderLane = space.slug === CREATOR_CALL_SPACE_SLUG
  // EMAIL-107 (owner 2026-12-08): founder cold outreach goes out from the Google Workspace inboxes on the
  // separate outreach domain, through the Gmail API, never Resend (its policy bans scraped lists). Only the
  // founder lane: another Space's personal steps never send from Frequency's own inboxes. The per-inbox caps
  // (warm-up ramp, outreach_mailboxes) replace the per-Space cap on this lane.
  const gmailLane = gmailOn && founderLane
  // A Resend lane keeps its own Tue to Thu, 8 to 10 window even while the Gmail switch widened the first gate.
  if (gmailOn && !gmailLane && !inPersonalSendWindow(now)) {
    return { kind: 'wait', at: nextPersonalSendAt(now, { jitterMs }), scheduled: true }
  }
  if (gmailLane) {
    const { gmailConfigured } = await import('@/lib/comms/gmail-api')
    if (!gmailConfigured()) {
      log.warn('cron.space_drips.personal_held_gmail_unconfigured', { id: row.id })
      return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
    }
  } else if (gmailOn) {
    // The switch is on but this is not the Gmail lane: the outreach domain and the Space's cap, as before.
    if (!outreachAddress) {
      log.warn('cron.space_drips.personal_held_no_outreach_domain', { id: row.id })
      return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
    }
    const capped = await spaceCapWait()
    if (capped) return capped
  }
  // LIVE-2991: the plan lacking email stops; the Space's email switch being off HOLDS, so turning it on
  // later resumes everyone where they were instead of having stopped them all on the first pass.
  const emailGate = founderLane
    ? 'send'
    : personalEmailGate({
        functionAvailable: spaceFunctionAvailable(space, 'email'),
        switchOn: await isSpaceEmailEnabled(spaceId),
      })
  if (emailGate === 'stop') return { kind: 'stop', reason: 'email_off' }
  if (emailGate === 'hold') {
    log.warn('cron.space_drips.personal_held_email_switch_off', { id: row.id, spaceId })
    return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
  }
  // The Frequency Space has no owner, so its outreach is sent as the walkthrough's first rep (Daniel).
  let ownerProfileId = space.ownerProfileId ?? null
  if (!ownerProfileId && space.slug === CREATOR_CALL_SPACE_SLUG) {
    const { callSpaceOwner } = await import('@/lib/crm/creator-deal')
    ownerProfileId = await callSpaceOwner()
  }
  if (!ownerProfileId) return { kind: 'stop', reason: 'no_owner' }

  // The TRANSACTIONAL bar: a lead with consent 'unknown' is reachable one to one; an unsubscribed,
  // suppressed or bounced address is not.
  const email = row.email.trim().toLowerCase()
  const consent = await canEmailContact(email, 'transactional', spaceId)
  if (!consent.allowed) return { kind: 'stop', reason: 'unsubscribed' }
  if (await isContactTopicMuted({ email, spaceId, topic: 'marketing' })) return { kind: 'stop', reason: 'muted' }
  // Owner 2026-12-09 (lib/crm/outreach-fit.ts): founder outreach never reaches anything that sells alcohol or a
  // church, synagogue or mosque (Abrahamic traditions; spiritual centers are welcome), however the person got into the sequence.
  // EMAIL-126: the contact is read first so the screen also sees the name on their card ("Kim (Soundcraft
  // Wellness)"); a hand-enrolled lead often has no context.name, and then only the address was screened.
  const contact = await readContact(db, spaceId, row.contact_id)
  if (founderLane) {
    const { isAlcoholVenue, isReligiousInstitution } = await import('@/lib/crm/outreach-fit')
    const c = row.context ?? {}
    const name = typeof c.name === 'string' ? c.name : null
    if (isAlcoholVenue([email, name, contact.displayName, typeof c.event_name === 'string' ? c.event_name : null])) {
      return { kind: 'stop', reason: 'alcohol_venue' }
    }
    if (isReligiousInstitution([email, name, contact.displayName])) return { kind: 'stop', reason: 'religious_institution' }
    // EMAIL-126: a note about their event is re-checked against the event itself before every step. Taken down,
    // deleted or already published stops it; a date that has gone by holds it until the draft moves to their next date.
    const token = claimTokenFromLink(c.claim_link)
    if (token) {
      const facts = await readClaimEvent(db, token)
      if (facts === 'fault') return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
      const verdict = claimEventVerdict(facts, now)
      if (verdict === 'removed') return { kind: 'stop', reason: 'event_removed' }
      if (verdict === 'claimed') return { kind: 'stop', reason: 'claimed' }
      if (verdict === 'passed') {
        return holdForCheck(db, row, step.step_order, ['their event has passed: move the private draft to their next date, or stop this note'])
      }
    }
  }
  // EMAIL-109: before a person's FIRST note from an outreach inbox, check their domain takes mail at all. A
  // dead domain is a certain bounce counted against the inbox; skipping it costs one DNS read. 'unknown'
  // (a DNS fault) sends as before.
  if (gmailLane && typeof row.context?.outreach_mailbox !== 'string') {
    const [{ mailDomainVerdict }, { emailDomain }] = await Promise.all([
      import('@/lib/comms/mail-domain-check'),
      import('@/lib/comms/outreach-gmail-core'),
    ])
    if ((await mailDomainVerdict(emailDomain(email))) === 'no') return { kind: 'stop', reason: 'no_mail_domain' }
  }
  const profileId = contact.profileId
  if (profileId) {
    const gate = await resolveSendGate(profileId, 'email', 'lifecycle', {
      email,
      subject: { subjectType: 'space', subjectId: spaceId },
    })
    if (!gate.allowed) return { kind: 'stop', reason: 'member_email_off' }
  }
  // EMAIL-116: THE CROSS-FLOW SPACING. No outreach step lands within 72 hours of any other email to this person (a
  // campaign, a lifecycle note, a Deal drawer nudge, another sequence's step), and a scheduled campaign that includes
  // them wins: the step waits for the first window after the gap. An unreadable ledger waits and looks again.
  const { outreachSpacing } = await import('@/lib/comms/send-spacing-io')
  const spacing = await outreachSpacing(createAdminClient(), {
    email,
    contactId: row.contact_id,
    spaceId,
    rootSpaceId: founderLane ? spaceId : null,
    now,
  })
  if (spacing.kind === 'fault') return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
  if (spacing.kind === 'hold') {
    log.info('cron.space_drips.personal_spaced', { id: row.id, until: spacing.until.toISOString() })
    return {
      kind: 'wait',
      scheduled: true,
      at: gmailLane
        ? nextGmailOutreachSendAt(spacing.until, { jitterMs: gmailJitterMs })
        : nextPersonalSendAt(spacing.until, { jitterMs }),
    }
  }

  // From = the person (sequence.from_name, else the Space name) on the separate outreach address. Replies
  // still come back through the signed per-thread Reply-To the conversation path adds.
  // The founder lane is always Daniel by name, never the Space's brand.
  const fromName = formatDisplayName(founderLane ? (seq.fromName ?? FOUNDER_FROM_NAME) : (seq.fromName ?? space.brandName ?? space.name))

  const ctx = row.context && typeof row.context === 'object' ? row.context : {}
  let thread: { conversationId: string; ref: string; inReplyTo: string | null } | null = null
  // LIVE-3052: THE EMAIL CHECK. This person's email for this step (their own fixed copy when someone fixed it in the
  // console, which from here on IS the step for this send), filled and read the way it will go out. A block HOLDS the step and records why on the enrollment, so the
  // automation console lists it with an edit box; it never sends and is never dropped.
  step = { ...step, ...dripStepTemplate(step, ctx) }
  const who = { to: email, fullName: typeof ctx.name === 'string' ? ctx.name : contact.displayName, orgName: typeof ctx.name === 'string' ? ctx.name : null }
  const precheck = checkDripDraft(dripStepDraft(step, mergeValuesFor(row, contact.displayName)), { ...who, frequencyVoice: founderLane })
  if (precheck.blocks.length > 0) return holdForCheck(db, row, step.step_order, precheck.blocks.map((b) => b.detail))
  // EMAIL-124 (owner 2026-12-16): a founder first note also needs a real name, a specific personal line and,
  // when the step names it, the thing we invite them to put on Frequency. A follow-up rides the first note's thread.
  if (founderLane && !step.reply_in_thread) {
    const m = mergeValuesFor(row, contact.displayName)
    const recipient = checkFounderRecipient({
      firstName: m.first_name,
      personalLine: m.personal_line,
      eventName: m.event_name,
      needsEvent: /\{\{\s*event_name\s*\}\}/.test(step.body),
    })
    if (recipient.length > 0) return holdForCheck(db, row, step.step_order, recipient)
  }
  // LIVE-2936: the merge fields, filled for this contact (an empty field drops its line).
  // LIVE-3040: the step's links go out as tagged /q short links, one per person, step and link.
  const { withTrackedDripLinks } = await import('@/lib/spaces/drip-links')
  const merge = await withTrackedDripLinks(mergeValuesFor(row, contact.displayName), {
    text: `${step.subject}\n${step.body}`,
    sequenceId: row.sequence_id,
    enrollmentId: row.id,
    stepOrder: step.step_order,
    createdBy: ownerProfileId,
  })
  let subject = fillDripMergeFields(step.subject, merge, { inline: true }) || step.subject
  if (step.reply_in_thread && row.conversation_id) {
    const conv = await getConversationById(row.conversation_id)
    if (conv && conv.spaceId === spaceId) {
      const inReplyTo = typeof ctx.thread_message_id === 'string' ? ctx.thread_message_id : null
      thread = { conversationId: conv.id, ref: conv.ref, inReplyTo }
      // EMAIL-118: the thread's subject is the one this person actually received (stamped on the first send), never
      // the conversation's own label. A FlowWeb lead's conversation was opened as "FlowWeb lead: <org>" before any
      // email went, so step 2 read "Re: FlowWeb lead: ..." and the email check held it (31 of 57 people on 12-08).
      const sent = typeof ctx.thread_subject === 'string' ? ctx.thread_subject.trim() : ''
      const label = (conv.subject ?? '').trim()
      const base = sent || (label && !isInternalThreadLabel(label) ? label : '') || subject
      subject = base.toLowerCase().startsWith('re:') ? base : `Re: ${base}`
    }
  }

  const unsubscribeUrl = buildSpaceUnsubscribeUrl({ baseUrl: SITE_URL, spaceId, email })
  const finalBody = personalEmailBody(fillDripMergeFields(step.body, merge), unsubscribeUrl)
  // The same check on the exact words that go out (a short link that fell back to a raw link is caught here).
  const final = checkOutgoingEmail({ kind: 'outreach', subject, body: finalBody, ...who, frequencyVoice: founderLane })
  if (final.blocks.length > 0) return holdForCheck(db, row, step.step_order, final.blocks.map((b) => b.detail))
  // EMAIL-125: the private preview card test. The card arm's first note carries the same words plus a picture of
  // their private draft, linked to the same tracked claim link; the text arm (and every follow-up) stays plain.
  const cardSrc = wantsPreviewCard(ctx, step) ? previewCardUrl(typeof ctx.claim_link === 'string' ? ctx.claim_link : null) : null
  const bodyHtml = cardSrc && merge.claim_link ? previewEmailHtml(finalBody, { src: cardSrc, href: merge.claim_link }) : null

  // EMAIL-107: reserve today's send on an outreach inbox, last, so a step that holds never spends a slot. A
  // person keeps the inbox their first step went from; when it is full today the step waits for the next
  // window day rather than jump inboxes mid-thread.
  let claim: { mailbox: { id: string; address: string; displayName: string | null; sentToday: number }; day: string } | null = null
  let deliver: ReturnType<typeof import('@/lib/comms/gmail-api').gmailDeliver> | null = null
  let from: string
  if (gmailLane) {
    const [{ claimOutreachMailbox }, { gmailDeliver }] = await Promise.all([
      import('@/lib/comms/outreach-mailboxes'),
      import('@/lib/comms/gmail-api'),
    ])
    const preferred = typeof ctx.outreach_mailbox === 'string' ? ctx.outreach_mailbox : null
    const got = await claimOutreachMailbox(now, preferred)
    if (got.kind === 'fault') return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
    if (got.kind !== 'ok') {
      log.info('cron.space_drips.personal_outreach_inboxes_full', { id: row.id, kind: got.kind })
      return { kind: 'wait', at: nextGmailOutreachSendAt(now, { skipToday: true, jitterMs: gmailJitterMs }), scheduled: true }
    }
    claim = got
    const sameInbox = preferred?.toLowerCase() === got.mailbox.address.toLowerCase()
    const gmailThreadId = thread && sameInbox && typeof ctx.gmail_thread_id === 'string' ? ctx.gmail_thread_id : null
    deliver = gmailDeliver(got.mailbox, { threadId: gmailThreadId, spaceId })
    const name = got.mailbox.displayName ? formatDisplayName(got.mailbox.displayName) : fromName
    from = name ? `${name} <${got.mailbox.address}>` : got.mailbox.address
  } else {
    const addr = outreachAddress as string
    from = founderLane
      ? (founderFromLine(addr, seq.fromName ?? FOUNDER_FROM_NAME) ?? addr)
      : fromName ? `${fromName} <${addr}>` : addr
  }

  const started = await startConversationMessage({
    ownerProfileId,
    actorProfileId: ownerProfileId,
    actorAuthorKind: 'staff',
    from,
    identityId: null,
    signature: null,
    email,
    contactId: row.contact_id,
    profileId,
    spaceId,
    subject: subject.slice(0, 200),
    body: finalBody,
    bodyHtml,
    // A cold first touch carries the one-click unsubscribe header too, so the inbox shows its own
    // Unsubscribe button beside the sender: leaving beats reporting (owner ask 2026-12-02).
    extraHeaders: listUnsubscribeHeaders(unsubscribeUrl),
    metadata: {
      source: 'space_drip_personal',
      sequenceId: row.sequence_id,
      enrollmentId: row.id,
      // EMAIL-125: which arm of the card test this note actually went out as.
      ...(typeof ctx.preview_variant === 'string' && !step.reply_in_thread ? { previewVariant: bodyHtml ? 'card' : 'text' } : {}),
    },
    plain: true,
    thread,
    deliver,
  })
  if (!started) {
    if (claim) {
      // Hand the reserved slot back: nothing went. A Gmail refusal (delegation not granted, a token or API
      // outage) HOLDS and looks again in an hour instead of stopping everyone in the pass; the address gates
      // above already stopped anyone who must not hear from us.
      const { releaseOutreachMailbox } = await import('@/lib/comms/outreach-mailboxes')
      await releaseOutreachMailbox(claim.mailbox.id, claim.day, claim.mailbox.sentToday)
      log.warn('cron.space_drips.personal_gmail_send_failed', { id: row.id, mailbox: claim.mailbox.address })
      return { kind: 'wait', at: new Date(now.getTime() + SPACE_HOLD_RECHECK_MS) }
    }
    return { kind: 'stop', reason: 'send_failed' }
  }
  if (today !== undefined) personalToday.set(spaceId, today + 1)

  // Stamp the send before advancing: the conversation (the reply stop finds the enrollment by it), the
  // thread's first Message-ID (a later reply_in_thread step answers it), and the step (a resume after a
  // crash between here and the advance does not send it twice).
  const sentAt = new Date().toISOString()
  try {
    const q = db.from('space_drip_enrollments') as unknown as {
      update: (p: Record<string, unknown>) => {
        eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ error: unknown }> }
      }
    }
    await q
      .update({
        conversation_id: started.conversationId,
        last_sent_at: sentAt,
        context: {
          ...withoutCheckHold(ctx),
          thread_message_id:
            (typeof ctx.thread_message_id === 'string' && ctx.thread_message_id) || started.messageId || null,
          // EMAIL-118: the subject the first note went out with, so every later step threads under the words they saw.
          thread_subject: (typeof ctx.thread_subject === 'string' && ctx.thread_subject) || subject.replace(/^re:\s*/i, '').slice(0, 200),
          last_step_sent: step.step_order,
          last_step_sent_at: sentAt,
          // EMAIL-188 (D6c): every step's own send time, so each email in the builder shows what it did.
          step_sent: {
            ...(ctx.step_sent && typeof ctx.step_sent === 'object' ? (ctx.step_sent as Record<string, unknown>) : {}),
            [String(step.step_order)]: sentAt,
          },
          // EMAIL-107: the inbox and Gmail thread, so the next step goes from the same inbox in the same thread.
          ...(started.delivery && typeof started.delivery.outreach_mailbox === 'string'
            ? {
                outreach_mailbox: started.delivery.outreach_mailbox,
                gmail_thread_id:
                  (typeof ctx.gmail_thread_id === 'string' && ctx.outreach_mailbox === started.delivery.outreach_mailbox && ctx.gmail_thread_id) ||
                  started.delivery.gmail_thread_id ||
                  null,
              }
            : {}),
        },
      })
      .eq('id', row.id)
      .eq('status', 'sending')
  } catch {
    // best-effort: the email went; the advance still moves the enrollment on.
  }
  // EMAIL-118: a reply Daniel writes from the inbox takes "Re: <conversation subject>". When the conversation still
  // carries an internal label ("FlowWeb lead: <org>"), it now carries the subject the person saw instead.
  if (started.conversationId) {
    try {
      const convQ = db.from('comms_conversations') as unknown as {
        select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: { subject: string | null } | null }> } }
        update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> }
      }
      const { data: convRow } = await convQ.select('subject').eq('id', started.conversationId).maybeSingle()
      if (convRow && isInternalThreadLabel((convRow.subject ?? '').trim())) {
        await convQ.update({ subject: subject.replace(/^re:\s*/i, '').slice(0, 200) }).eq('id', started.conversationId)
      }
    } catch {
      // best-effort: the thread still works; the inbox shows the old label until the next step.
    }
  }
  // LIVE-3053: a founder note that went is the first touch, so the person's open Deal moves forward to Contacted
  // (never back) and its "Reach out" to-do closes, the same as a note sent from the Deal drawer or by Vera.
  if (founderLane) {
    const { creatorDealTouched } = await import('@/lib/crm/creator-deal')
    await creatorDealTouched(row.contact_id, 'contacted')
  }
  return { kind: 'sent' }
}

/** HOLD one personal step the email check refused (LIVE-3052): record what is wrong on the enrollment (the console's
 *  held list reads it), then wait an hour. Fixing the person's email in the console clears it and makes the step due;
 *  a fix to the step's copy or the contact's name is picked up on the next look. Best-effort record. */
async function holdForCheck(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  row: DueEnrollmentRow,
  stepOrder: number,
  reasons: string[],
): Promise<PersonalOutcome> {
  log.warn('cron.space_drips.held_by_email_check', { id: row.id, step: stepOrder, reasons: reasons.slice(0, 5) })
  const ctx = row.context && typeof row.context === 'object' ? row.context : {}
  try {
    const q = db.from('space_drip_enrollments') as unknown as {
      update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } }
    }
    await q
      .update({ context: { ...ctx, check_hold: { step: stepOrder, at: new Date().toISOString(), reasons: reasons.slice(0, 12) } } })
      .eq('id', row.id)
      .eq('status', 'sending')
  } catch {
    // best-effort: the hold itself still happens; the next look records it again.
  }
  return { kind: 'wait', at: new Date(Date.now() + SPACE_HOLD_RECHECK_MS) }
}

/** HOLD one step for the owner's OK (EMAIL-132): record the hold on the enrollment (the console lists it) and look
 *  again within the hour, so an answer is picked up quickly. Only a row this pass still holds is written. */
async function holdForApproval(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  row: DueEnrollmentRow,
  stepOrder: number,
  since: string,
): Promise<void> {
  try {
    const q = db.from('space_drip_enrollments') as unknown as {
      update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } }
    }
    await q
      .update({
        status: 'enrolled',
        current_step: row.current_step,
        next_run_at: new Date(Date.now() + APPROVAL_RECHECK_MS).toISOString(),
        context: withApprovalHold(row.context, stepOrder, since),
      })
      .eq('id', row.id)
      .eq('status', 'sending')
  } catch {
    // best-effort: the lease re-claims a row whose hold write was lost, and the gate holds it again.
  }
}

/** Let one held step pass by without sending (skipped, or unanswered for 48 hours): move to the next step after
 *  its delay, or finish. last_sent_at is untouched, since nothing went out. */
async function passApprovalStep(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  row: DueEnrollmentRow,
  next: { step: number; delayHours: unknown } | null,
  letGoStep: number | null = null,
): Promise<void> {
  try {
    const q = db.from('space_drip_enrollments') as unknown as {
      update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } }
    }
    // EMAIL-143: an email nobody answered in 48 hours is let go, and the page says so (screen S4).
    const context = letGoStep === null ? withoutApproval(row.context) : withLetGo(row.context, letGoStep, new Date().toISOString())
    await q
      .update(
        next
          ? {
              status: 'enrolled',
              current_step: next.step,
              next_run_at: new Date(Date.now() + normalizeDelayHours(next.delayHours) * 3_600_000).toISOString(),
              context,
            }
          : { status: 'done', context },
      )
      .eq('id', row.id)
      .eq('status', 'sending')
  } catch {
    // best-effort: a lost write leaves the row under its lease; the next pass sees the same answer again.
  }
}

/** The context without a stale check hold, once the step has gone out. */
function withoutCheckHold(ctx: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...ctx }
  delete rest.check_hold
  return rest
}

/** The merge-field values for one enrollment (LIVE-2936): its context and personal line, the contact's
 *  name, and the walkthrough booking link. */
function mergeValuesFor(row: DueEnrollmentRow, contactName: string | null) {
  return dripMergeValues({
    contactName,
    personalLine: row.personal_line,
    context: row.context,
    callLink: CREATOR_CALL_URL,
  })
}

/** A Space contact's member profile (null for a lead with no account) and display name (for
 *  {{first_name}}). FAIL-SAFE to nulls. */
/** EMAIL-126: the event behind a claim token, null when no row has it any more, 'fault' when the read failed. */
async function readClaimEvent(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  token: string,
): Promise<ClaimEventFacts | null | 'fault'> {
  try {
    const q = db.from('events') as unknown as {
      select: (c: string) => {
        eq: (c: string, v: string) => {
          maybeSingle: () => Promise<{
            data: { starts_at?: string | null; time_zone?: string | null; removed_at?: string | null; claimed_at?: string | null; host_id?: string | null } | null
            error: unknown
          }>
        }
      }
    }
    const { data, error } = await q.select('starts_at, time_zone, removed_at, claimed_at, host_id').eq('claim_token', token).maybeSingle()
    if (error) return 'fault'
    if (!data) return null
    return {
      startsAt: data.starts_at ?? null,
      timeZone: data.time_zone ?? null,
      removedAt: data.removed_at ?? null,
      claimedAt: data.claimed_at ?? null,
      hostId: data.host_id ?? null,
    }
  } catch {
    return 'fault'
  }
}

async function readContact(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  spaceId: string,
  contactId: string,
): Promise<{ profileId: string | null; displayName: string | null }> {
  try {
    const q = db.from('contacts') as unknown as {
      select: (c: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            maybeSingle: () => Promise<{ data: { profile_id?: string | null; display_name?: string | null } | null }>
          }
        }
      }
    }
    const { data } = await q.select('profile_id, display_name').eq('id', contactId).eq('space_id', spaceId).maybeSingle()
    return { profileId: data?.profile_id ?? null, displayName: data?.display_name ?? null }
  } catch {
    return { profileId: null, displayName: null }
  }
}

/** Advance a claimed enrollment to the next step: set current_step + next_run_at, back to 'enrolled'
 *  (releasing the 'sending' claim) and stamp last_sent_at. */
async function advance(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  id: string,
  nextStep: number,
  nextRunAt: string,
): Promise<void> {
  const q = db.from('space_drip_enrollments') as unknown as {
    update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } }
  }
  // Only a row this pass still holds (LIVE-2930): a stop that landed mid-send is not undone.
  await q
    .update({
      status: 'enrolled',
      current_step: nextStep,
      next_run_at: nextRunAt,
      last_sent_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'sending')
}

/** HOLD a claimed enrollment (LIVE-727): back to 'enrolled' at the SAME step, due again at `nextRunAt`.
 *  Nothing was sent, so last_sent_at is untouched. If this write fails the row stays 'sending' under its
 *  lease and the next pass after the lease re-claims it, so a lost hold is retried, not dropped. */
async function hold(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  id: string,
  step: number,
  nextRunAt: string,
): Promise<void> {
  try {
    const q = db.from('space_drip_enrollments') as unknown as {
      update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } }
    }
    // Only a row this pass still holds (LIVE-2930): a stop that landed meanwhile is not undone.
    await q.update({ status: 'enrolled', current_step: step, next_run_at: nextRunAt }).eq('id', id).eq('status', 'sending')
  } catch {
    // best-effort: see the doc comment (the lease re-claims a row whose hold write was lost).
  }
}

/** Mark an enrollment to a terminal status ('done' or 'stopped', with why it stopped when known). Writes
 *  only a row still in `from` (the claim's 'sending' by default), so an outside stop is never overwritten
 *  (LIVE-2930). The reason is stamped only on a personal stop, so a database without the column yet still
 *  takes every marketing stop. Best-effort. */
async function markStatus(
  db: { from: (t: string) => Record<string, (...a: unknown[]) => unknown> },
  id: string,
  status: 'done' | 'stopped',
  reason?: string,
  from: 'sending' | 'enrolled' = 'sending',
): Promise<void> {
  try {
    const q = db.from('space_drip_enrollments') as unknown as {
      update: (p: Record<string, unknown>) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } }
    }
    const patch: Record<string, unknown> =
      status === 'done'
        ? { status, last_sent_at: new Date().toISOString() }
        : reason
          ? { status, stop_reason: reason }
          : { status }
    await q.update(patch).eq('id', id).eq('status', from)
  } catch {
    // best-effort: a status write failure is non-critical (the row stays 'sending' and is not re-scanned
    // by the due query, which only reads 'enrolled').
    // 2026-09-05 (scan2 L6-10): the sentence above is retired. The row stays 'sending' under its lease,
    // and the due query re-scans it once the lease expires, so a lost stamp is retried, not stranded.
  }
}

/** EMAIL-118: a conversation subject that is our own bookkeeping, never words a person was sent. PURE. */
function isInternalThreadLabel(subject: string): boolean {
  return /^flowweb lead:/i.test(subject)
}

type RsvpQ = {
  select: (c: string) => RsvpQ
  eq: (c: string, v: string) => RsvpQ
  gte: (c: string, v: string) => RsvpQ
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
  then: Promise<{ data: Record<string, unknown>[] | null; error: unknown }>['then']
}

/** Did the enrolled person RSVP going to an event this Space hosts since they joined? FAIL-SAFE to false. */
/** EMAIL-167: the condition step's one question (see lib/spaces/drip-condition.ts). */
async function rsvpedSinceEnroll(spaceId: string, enrollmentId: string, contactId: string): Promise<boolean> {
  try {
    const db = createAdminClient() as unknown as { from: (t: string) => RsvpQ }
    const [enr, contact] = await Promise.all([
      db.from('space_drip_enrollments').select('created_at').eq('id', enrollmentId).eq('space_id', spaceId).maybeSingle(),
      db.from('contacts').select('profile_id').eq('id', contactId).maybeSingle(),
    ])
    const since = typeof enr.data?.created_at === 'string' ? enr.data.created_at : null
    const profileId = typeof contact.data?.profile_id === 'string' ? contact.data.profile_id : null
    if (!since || !profileId) return false
    const { data, error } = await db
      .from('event_rsvps')
      .select('event_id, events!event_id ( space_id, host_space_id )')
      .eq('profile_id', profileId)
      .eq('status', 'going')
      .gte('created_at', since)
    if (error || !data) return false
    const rootId = await loadRootSpaceId()
    return data.some((r) => {
      const e = r.events as { space_id?: string | null; host_space_id?: string | null } | null
      if (!e) return false
      return hostingSpaceId({ spaceId: e.space_id, hostSpaceId: e.host_space_id }, rootId) === spaceId
    })
  } catch {
    return false
  }
}
