'use server'

import { headers } from 'next/headers'
import { rateLimitOk } from '@/lib/rate-limit'
import { verifyEventInviteToken } from '@/lib/qr/event-invite'
import { captureEventGuest, type GuestRsvpStatus } from '@/lib/events/guests'
import { createClient } from '@/lib/supabase/server'
import { scheduleGuestHostNotice } from '@/lib/events/host-rsvp-notice'
import { sendGuestRsvpReceipt } from '@/lib/events/guest-rsvp-email'
import { recordGuestRsvpConversion } from '@/lib/analytics/rsvp-telemetry'

export type RsvpResult = { ok: true } | { ok: false; error: string }

/** The reply when the guest-list write did not happen. Plain, and about us rather than the reader. */
const WRITE_FAILED: RsvpResult = { ok: false, error: 'We could not save your spot. Please try again.' }

/** capture_guest_rsvp is live but not in the generated types (ADR-246), same handle as guest-rsvp-actions.ts. */
type UntypedRpc = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const RSVP_STATUSES: GuestRsvpStatus[] = ['going', 'maybe', 'declined']

// Public, non-member event RSVP capture (ADR-154). AUTH: the inviter + event are carried
// ONLY by the signed token (lib/qr/event-invite.ts) — never a client-supplied id. This
// action re-verifies the token server-side (the load-time check is not trusted) and hands
// the resolved inviter/event to the triple-write orchestrator.
//
// ANTI-ENUMERATION: the response is identical for every validly-formed submission — we do
// NOT reveal whether the token was valid, whether the person already existed, or whether
// any write leg landed. The only non-success replies are a malformed email (UX) and a
// rate-limit (abuse). Nothing here ever exposes the inviter's other contacts.
//
// ONE MORE NON-SUCCESS REPLY (meta-scan L5-14): a valid token whose GUEST-LIST write did not
// land. The reply used to be success regardless, so a guest read "You're on the list" while
// the host had no guest and the seat did not exist. The guest leg is deduped on (event, email),
// so an existing person is an update, not a failure: `guestId` is null only when the database
// write itself failed, which says nothing about any person. A bad token still gets the generic
// success (no capture, no leak of token validity), and the marketing + personal-book legs stay
// best-effort and never change the reply.
export async function submitEventGuest(input: {
  token: string
  displayName: string
  email: string
  phone?: string
  rsvpStatus?: string
}): Promise<RsvpResult> {
  const displayName = (input.displayName || '').trim()
  const email = (input.email || '').trim().toLowerCase()
  const phone = (input.phone || '').trim() || null
  const rsvpStatus = RSVP_STATUSES.includes(input.rsvpStatus as GuestRsvpStatus)
    ? (input.rsvpStatus as GuestRsvpStatus)
    : null

  // Throttle this open, unauthenticated endpoint per IP (abuse / enumeration guard).
  // Fails CLOSED in production when Upstash is unconfigured (lib/rate-limit.ts).
  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('event_guest', ip, 5, '10 m'))) {
    return { ok: false, error: 'Too many requests. Please try again in a few minutes.' }
  }

  // Basic UX validation (not enumeration — the reader sees only their own input echoed back).
  if (!displayName) return { ok: false, error: 'Please add your name.' }
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Please enter a valid email address.' }

  // Resolve the inviter + event from the SIGNED token only. A bad/expired token yields the
  // generic success below (no capture, no leak of token validity).
  const invite = verifyEventInviteToken(input.token)
  if (invite) {
    // The orchestrator is fail-safe by contract; the marketing leg is best-effort. We never
    // branch the reply on its result, so the response stays identical regardless.
    // (Amended, L5-14: the reply branches on exactly ONE thing, whether the guest-list row was
    // written. The personal-book and marketing legs still never change it.)
    let guestId: string | null = null
    try {
      const result = await captureEventGuest({
        inviterProfileId: invite.inviterProfileId,
        eventId: invite.eventId,
        displayName,
        email,
        phone,
        rsvpStatus,
      })
      guestId = result.guestId
    } catch (e) {
      console.error('[rsvp] captureEventGuest threw', { eventId: invite.eventId, error: e instanceof Error ? e.message : String(e) })
      guestId = null
    }
    if (!guestId) return WRITE_FAILED

    // LIVE-3439: a "Going" here used to land only on the inviter's guest list, so the guest got
    // no confirmation email, held no seat (no reminder, nothing to claim at sign-up) and the
    // host's count never moved. Seat them the same way the event page's guest form does
    // (capture_guest_rsvp, on the session client, which refuses private, ticketed, past and
    // cancelled events by itself) and send the same receipt. Best-effort: neither leg changes
    // the reply, and the receipt sends nothing when no seat landed.
    if (rsvpStatus === 'going') {
      try {
        const supabase = await createClient()
        const { error } = await (supabase as unknown as UntypedRpc).rpc('capture_guest_rsvp', {
          p_event_id: invite.eventId,
          p_email: email,
          p_name: displayName,
          p_ticket_type_id: null,
        })
        if (error) console.error('[rsvp] capture_guest_rsvp failed', { eventId: invite.eventId, error: error.message })
        else {
          scheduleGuestHostNotice(invite.eventId, email)
          await sendGuestRsvpReceipt(invite.eventId, email)
          await recordGuestRsvpConversion(invite.eventId) // GA4 event_rsvp, LIVE-3630
        }
      } catch (e) {
        console.error('[rsvp] guest seat or receipt failed', { eventId: invite.eventId, error: e instanceof Error ? e.message : String(e) })
      }
    }
  }

  return { ok: true }
}
