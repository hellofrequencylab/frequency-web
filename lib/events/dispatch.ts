import { createAdminClient } from '@/lib/supabase/admin'
import type { PushPayload } from '@/lib/push'
import { routeNotification } from '@/lib/notifications/router'
import { resolveEventDispatchAudience } from '@/lib/events/dispatch-audience'
import { AudienceReadError, readRowsForIds } from '@/lib/audience/read-every-row'
import { sendSms, isSmsProvisioned } from '@/lib/comms/sms'
import { sendEventUpdateEmail } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import type { PreferenceSubject } from '@/lib/notification-preferences'

// Event Dispatches data layer (ADR-255 / EVENTS-REWORK A2).
//
// A host update ALWAYS posts to the event page (the base action). Optional
// channels:
//   • to_dispatch — also create a `dispatches` row (rides the existing rail with
//                   an event badge) and enqueue in-app/push fan-out to the event
//                   audience via the durable notification_queue (lib/queue).
//   • to_sms      — "text the group" (ADR-255). When provisioned (the A2P legal track
//                   is live), each consented audience member is texted through sendSms,
//                   which enforces consent + SMS prefs + quiet hours per member. When
//                   NOT provisioned this no-ops (logs intent, sends nothing) — fully
//                   fail-closed (ADR-256).
//
// Reuses dispatches + notification_queue — NOT a new broadcaster. event_dispatches
// is in lib/database.types.ts now, so the admin client is used directly and fully
// typed. Authorize the caller as host/cohost before calling (RLS would also gate a
// client write, but this runs on the admin client).

interface ComposeEventDispatchArgs {
  eventId: string
  /** The host/cohost composing (must be pre-authorized). */
  authorId: string
  title?: string | null
  body: string
  /** Channel toggles. to_page is the always-on base action and defaults true. */
  toPage?: boolean
  toDispatch?: boolean
  toSms?: boolean
  /** Email the guest list (ADR-255 email channel): per-guest 'dispatches' email preference +
   *  suppression enforced at send. */
  toEmail?: boolean
  /** Where the in-app/push notification should land (the event page). */
  eventUrl?: string
}

/**
 * How the compose ended (scan2 L5-05, 2026-09-05).
 *   'ok'           every requested record was written and every requested channel went out.
 *   'write-failed' the page-side record (or the Dispatch row) could not be written; NOTHING was
 *                  sent. A Dispatch row written before the page record failed is removed again.
 *   'send-failed'  the records exist (the update is on the event page) but a fan-out threw, so
 *                  some or all of the push / email / SMS did not go out.
 */
type ComposeEventDispatchStatus = 'ok' | 'write-failed' | 'send-failed'

export interface ComposeEventDispatchResult {
  status: ComposeEventDispatchStatus
  /** The event_dispatches row id (the page update). */
  eventDispatchId: string | null
  /** The dispatches row id, when to_dispatch was on. */
  dispatchId: string | null
  /** How many push jobs were enqueued for the fan-out. */
  enqueued: number
  /** True when to_sms was requested. Unsent unless provisioned + per-member gates pass. */
  smsRequested: boolean
  /** How many audience members were texted (allowed by sendSms). 0 while gated. */
  smsSent: number
  /** How many guests were emailed (past their dispatches email preference + suppression). */
  emailSent: number
}

/**
 * Compose-once, fan-out-by-channel. Records the page update, optionally publishes
 * a Dispatch + enqueues push fan-out to the non-muted event audience, and no-ops
 * SMS. Best-effort on fan-out: a failed enqueue never undoes the page post.
 *
 * 2026-09-05 (scan2 L5-05): the two inserts below used to be read as `const { data }` with no
 * `error`, and the fan-out ran unconditionally after them, so a host's update could be pushed,
 * emailed and texted to the whole audience while the page-side record was never written. The
 * order is now write, read `{ error }`, and only then fan out; a failed write returns
 * `status: 'write-failed'` and sends nothing, and a fan-out that throws after the write returns
 * `status: 'send-failed'` so the caller can say the page post landed but the send did not.
 */
export async function composeEventDispatch(
  args: ComposeEventDispatchArgs,
): Promise<ComposeEventDispatchResult> {
  const admin = createAdminClient()
  const toPage = args.toPage ?? true
  const toDispatch = args.toDispatch ?? false
  const toSms = args.toSms ?? false
  const toEmail = args.toEmail ?? false
  const title = args.title?.trim() || null
  const body = args.body.trim()

  const result: ComposeEventDispatchResult = {
    status: 'ok',
    eventDispatchId: null,
    dispatchId: null,
    enqueued: 0,
    smsRequested: toSms,
    smsSent: 0,
    emailSent: 0,
  }

  if (!body) return result

  // 1. Optionally publish a Dispatch on the existing rail. The audience is the
  //    event itself; we ride the 'global'-shaped insert minimally — scope is the
  //    event, so we record the link in event_dispatches and target recipients via
  //    the RSVP audience below (not via dispatches' circle/hub/nexus scoping). The
  //    `dispatch_type` carries the event badge the feed renders.
  let dispatchId: string | null = null
  if (toDispatch) {
    const { data: disp, error: dispError } = await admin
      .from('dispatches')
      .insert({
        author_id: args.authorId,
        title: title ?? 'Event update',
        body,
        // Event Dispatches reach the event audience (resolved below), not a
        // community tier; 'global' satisfies the audience_id-null constraint and
        // the app filters by the event link, not by dispatch scope.
        audience_scope: 'global',
        audience_id: null,
        dispatch_type: 'event',
        status: 'published',
        published_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle()
    if (dispError || !disp?.id) {
      console.error('[event-dispatch] dispatches insert failed', {
        eventId: args.eventId,
        code: dispError?.code ?? null,
        message: dispError?.message ?? null,
      })
      result.status = 'write-failed'
      return result
    }
    dispatchId = disp.id
    result.dispatchId = dispatchId
  }

  // 2. Record the page update (the base action). Always written so the event page
  //    has the update timeline, even for a page-only update.
  if (toPage || !toDispatch) {
    const { data: ed, error: edError } = await admin
      .from('event_dispatches')
      .insert({
        event_id: args.eventId,
        author_id: args.authorId,
        dispatch_id: dispatchId,
        title,
        body,
        to_page: toPage,
        to_dispatch: toDispatch,
        to_sms: toSms,
        to_email: toEmail,
      })
      .select('id')
      .maybeSingle()
    if (edError || !ed?.id) {
      console.error('[event-dispatch] event_dispatches insert failed', {
        eventId: args.eventId,
        dispatchId,
        code: edError?.code ?? null,
        message: edError?.message ?? null,
      })
      // The Dispatch row written a moment ago has no page record to point at; take it back so the
      // rail does not carry an event update the event page never shows. Best-effort.
      if (dispatchId) {
        const { error: undoError } = await admin.from('dispatches').delete().eq('id', dispatchId)
        if (undoError) {
          console.error('[event-dispatch] orphan dispatches row could not be removed', {
            dispatchId,
            code: undoError.code,
            message: undoError.message,
          })
        }
      }
      result.status = 'write-failed'
      result.dispatchId = null
      return result
    }
    result.eventDispatchId = ed.id
  }

  // Every record is written from here on. A fan-out that throws is reported as 'send-failed'
  // rather than thrown: the page post is real, and the caller must be able to say so.
  try {
    // 3. Fan out push to the non-muted event audience when this rode the Dispatch
    //    rail. Page-only updates do not push (they're pull, shown on the page).
    if (toDispatch) {
      result.enqueued = await fanOutEventPush(args.eventId, {
        title: title ?? 'Event update',
        body,
        url: args.eventUrl ?? `/events`,
      })
    }

    // 4. "Email guests" (ADR-255 email channel): the same audience the push fan-out reaches,
    //    each guest gated by their 'dispatches' EMAIL preference + the suppression guard inside
    //    the send. Best-effort; a bad recipient never aborts the batch.
    if (toEmail) {
      result.emailSent = await fanOutEventEmail(args.eventId, title, body)
    }

    // 5. "Text the group" (ADR-255). Recorded on the row above. When the legal track is
    //    live (provisioned), text each consented audience member; sendSms enforces consent
    //    + SMS prefs + quiet hours PER member, so this only resolves WHO. When NOT
    //    provisioned this is a no-op log — fully fail-closed (ADR-256).
    if (toSms) {
      if (!isSmsProvisioned()) {
        // Fail-closed (ADR-256): SMS is not provisioned, so this is a no-op. Log a STATIC line with no
        // user-provided value, which avoids the log-injection class entirely (CodeQL).
        console.info('[event-dispatch] to_sms requested but SMS is gated (ADR-256); not sent')
      } else {
        result.smsSent = await fanOutEventSms(args.eventId, title ?? 'Event update', body)
      }
    }
  } catch (e) {
    console.error('[event-dispatch] fan-out failed after the records were written', {
      eventId: args.eventId,
      eventDispatchId: result.eventDispatchId,
      dispatchId: result.dispatchId,
      message: e instanceof Error ? e.message : String(e),
    })
    result.status = 'send-failed'
  }

  return result
}

/**
 * The Manage broadcast's per-channel line for a compose result (scan2 L5-05). Pure, so the
 * copy is pinned by a test: "posted and sent" only when both happened; a failed write is a plain
 * failure; a failed send after the write says the page post landed and the send did not.
 */
export function describeDispatchOutcome(res: ComposeEventDispatchResult): { ok: boolean; detail: string } {
  if (res.status === 'ok') {
    return { ok: true, detail: 'Posted to the event page and sent as a Dispatch to the whole event audience.' }
  }
  if (res.status === 'send-failed') {
    return { ok: false, detail: 'Posted to the event page. The send did not go out; try again.' }
  }
  return { ok: false, detail: 'Could not post the Dispatch. Try again.' }
}

/**
 * The Space/Circle an Event Dispatch is "from", for the per-subject mute. A Circle-scoped event
 * fans out to that Circle's members precisely BECAUSE they belong to it, so muting the Circle in
 * /settings must quiet this send; the gate only honours that mute when the send names its subject
 * (lib/comms/send-gate.ts `options.subject`), and both fan-outs below passed none (meta-scan B9 D2).
 * Undefined for a non-Circle event: guests RSVP'd to it themselves, and there is nothing to mute.
 */
async function eventMuteSubject(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
): Promise<PreferenceSubject | undefined> {
  try {
    const { data } = await admin
      .from('events')
      .select('scope_type, scope_id')
      .eq('id', eventId)
      .maybeSingle()
    if (data?.scope_type === 'circle' && data.scope_id) {
      return { subjectType: 'circle', subjectId: data.scope_id }
    }
  } catch {
    // no scope read — the fan-out still runs, gated on the global preference alone
  }
  return undefined
}

/**
 * Email the guest list for an Event Dispatch (ADR-255 email channel). Resolves the SAME
 * audience as the push fan-out (guests going/maybe/waitlist, unmuted, + the hosting Circle's
 * members), then per guest: the unified send-gate for 'dispatches' email (preference +
 * suppression + the hosting Circle's mute), the address from the auth record, and the branded
 * event-update template (which carries the dispatches unsubscribe link; the outbox suppression
 * guard also holds). Returns how many were emailed. Best-effort: one bad recipient never aborts
 * the batch.
 */
export async function fanOutEventEmail(
  eventId: string,
  title: string | null,
  body: string,
): Promise<number> {
  const recipients = await resolveEventDispatchAudience(eventId, { strict: true })
  if (recipients.length === 0) return 0

  const admin = createAdminClient()
  const { data: ev, error: evError } = await admin
    .from('events')
    .select('title, slug')
    .eq('id', eventId)
    .maybeSingle()
  if (evError) throw new AudienceReadError('event')
  if (!ev) return 0
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
  const eventUrl = `${appUrl}/events/${ev.slug}`
  const subject = await eventMuteSubject(admin, eventId)

  // In parts, and a part that fails throws (LIVE-4813): a long guest list did not fit one request, the
  // error was dropped, and the host read that everyone had been emailed.
  const profs = await readRowsForIds('guest list', recipients, (part) =>
    admin.from('profiles').select('id, display_name, auth_user_id').in('id', part),
  )
  const profiles = profs as { id: string; display_name: string | null; auth_user_id: string | null }[]

  let sent = 0
  for (const p of profiles) {
    try {
      if (!p.auth_user_id) continue
      const { data: { user } } = await admin.auth.admin.getUserById(p.auth_user_id)
      if (!user?.email) continue
      // The ONE seam (ADR-169), not the bare preference read it replaced: that read skipped
      // suppression and the per-Circle mute (meta-scan B9 H6), so a bounced address or a muted
      // Circle still got the email. The address is resolved first so suppression can see it.
      const gate = await resolveSendGate(p.id, 'email', 'dispatches', { email: user.email, subject })
      if (!gate.allowed) continue
      await sendEventUpdateEmail({
        to: user.email,
        recipientName: p.display_name ?? 'there',
        recipientProfileId: p.id,
        eventTitle: ev.title,
        updateTitle: title,
        body,
        eventUrl,
      })
      sent++
    } catch {
      // skip a bad recipient; the rest of the fan-out still goes out
    }
  }
  return sent
}

/**
 * Text the consented event audience for a "text the group" Event Dispatch. Resolves the
 * SAME audience as the push fan-out, then routes EACH member through sendSms, which runs
 * the full per-member gate (consent ledger -> SMS prefs -> quiet hours) and only sends to
 * those who pass. The member's home_timezone drives the quiet-hours check. Returns how
 * many were actually allowed + texted. Best-effort: a single failure never aborts the
 * batch. Carries sender identity + a STOP line, matching the A2P samples
 * (docs/A2P-REGISTRATION.md §4a #3).
 */
export async function fanOutEventSms(
  eventId: string,
  title: string,
  body: string,
): Promise<number> {
  const recipients = await resolveEventDispatchAudience(eventId, { strict: true })
  if (recipients.length === 0) return 0

  const admin = createAdminClient()
  // Pull home_timezone for the batch so the quiet-hours check is per-member-accurate.
  const tzByProfile = new Map<string, string | null>()
  try {
    const zones = await readRowsForIds('time zones', recipients, (part) =>
      admin.from('profiles').select('id, home_timezone').in('id', part),
    )
    for (const p of zones as { id: string; home_timezone: string | null }[]) {
      tzByProfile.set(p.id, p.home_timezone)
    }
  } catch {
    // tz lookup is best-effort; sendSms falls back to UTC when a tz is missing.
  }

  // "Frequency:" sender prefix + STOP opt-out in every text (carrier requirement + the
  // registered A2P samples). Title leads, then the body.
  const smsBody = `Frequency: ${title}. ${body} Reply STOP to opt out.`

  let sent = 0
  for (const profileId of recipients) {
    try {
      const decision = await sendSms({
        profileId,
        category: 'dispatches',
        body: smsBody,
        timeZone: tzByProfile.get(profileId) ?? null,
      })
      if (decision.allowed) sent++
    } catch {
      // skip a bad recipient; the rest of the fan-out still goes out
    }
  }
  return sent
}

/**
 * Enqueue a push job per member who should hear about this Event Dispatch.
 *
 * PUSH audience (ADR-255 owner rule, resolved by resolveEventDispatchAudience):
 *   • event guests — RSVP going/maybe/waitlist, muted=false (per-event mute honoured),
 *   • the hosting Circle's active members.
 * The "surrounding area" bleed is deliberately NOT pushed: it is a passive FEED
 * surface, gated on resonance (the owner's rule — "the feed of people close by who
 * have resonance"), handled in components/feed by viewerInEventDispatchArea. Pushing
 * unsolicited to nearby strangers would be spam; nearby resonant members discover it
 * in their feed instead.
 *
 * Deduplicated across both. This resolves WHO; the notification ROUTER (ADR-627) owns
 * WHETHER + the job shape: routeNotification('event.dispatch', …) looks the type up in the
 * registry (category 'dispatches', push channel), runs the unified send-gate PER member
 * (push preference + per-event mute), and enqueues only the allowed ones on the same outbox.
 * Gating here at route time means a muted member's job is never enqueued at all (the drain's
 * gate remains a redundant safety net). Returns the number enqueued. Best-effort — a single
 * bad recipient never aborts the batch.
 */
export async function fanOutEventPush(
  eventId: string,
  payload: PushPayload,
): Promise<number> {
  const recipients = await resolveEventDispatchAudience(eventId, { strict: true })
  // The hosting Circle, so a member who muted it in /settings is not pushed (see eventMuteSubject).
  const subject = await eventMuteSubject(createAdminClient(), eventId)

  let enqueued = 0
  for (const profileId of recipients) {
    try {
      const result = await routeNotification(
        'event.dispatch',
        { profileId, subject },
        { title: payload.title, body: payload.body ?? '', url: payload.url ?? '/events', eventId },
      )
      enqueued += result.enqueuedCount
    } catch {
      // skip a bad recipient; the rest of the fan-out still goes out
    }
  }
  return enqueued
}
