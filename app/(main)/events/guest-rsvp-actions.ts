'use server'

import { headers } from 'next/headers'
import { rateLimitOk } from '@/lib/rate-limit'
import { createClient } from '@/lib/supabase/server'
import { scheduleGuestHostNotice } from '@/lib/events/host-rsvp-notice'
import { sendGuestRsvpReceipt } from '@/lib/events/guest-rsvp-email'
import { resolveAcquisition } from '@/lib/attribution/server'
import { recordVerifiedLeadCapture } from '@/lib/analytics/leads'
import { runSiblings } from '@/lib/events/run-series'
import { recordGuestRsvpConversion } from '@/lib/analytics/rsvp-telemetry'

// SIGNED-OUT GUEST RSVP — one field, and a seat that obeys the member rules.
//
// The event page's signed-out branch used to be a link to /sign-in. Someone followed a shared link,
// wanted to say they were coming, and was asked to make an account first. This is the other door.
//
// ── WHERE THE AUTHORITY LIVES, AND WHY IT IS NOT HERE ────────────────────────────────────────────
// Everything that decides anything happens inside `capture_guest_rsvp` (20270303000100), a SECURITY
// DEFINER function granted to `anon`. That grant is the point: the function is reachable over
// PostgREST directly, so this action is a convenience wrapper and NOT a security boundary. Nothing
// below may be the only thing standing between a caller and a bad outcome, because a caller can
// simply not use it. The SQL re-validates the address, re-checks that the event is real, public,
// future, un-cancelled and not ticketed (or ticketed with a FREE tier named, 20270345004000), and
// bounds every field.
//
// It is called through the SESSION client rather than the admin client for the same reason: the
// admin client would bypass RLS and make the function's own guards the only ones left. Keeping this
// file off the admin client also keeps it off scripts/admin-client-baseline.txt.
//
// ── THE RESPONSE IS ALWAYS THE SAME ──────────────────────────────────────────────────────────────
// A seat is scoped to a NAMED, PUBLIC event, so the question an attacker asks is not "does this
// address exist" but "is this person going to this event". Every validly-formed submission gets the
// identical reply: we do not say whether the event was real, whether a seat was taken, whether the
// room was full and they were waitlisted, or whether that address had already RSVP'd. The only
// non-success replies are a malformed address (their own input, echoed back) and a rate limit.
//
// The capture function is built to match: it returns a FRESH random uuid on every path except a
// malformed address, so even a direct PostgREST caller reading the raw return value learns nothing.
//
// ── THE ONE EXCEPTION: A WRITE THAT DID NOT HAPPEN (meta-scan L5-14) ─────────────────────────────
// "Identical reply" covers every outcome the FUNCTION decides. It never covered the function not
// running at all: PostgREST down, a network fault, a malformed event id. Those used to be swallowed
// into the same success, so a guest read "Check your email" while no seat existed, no email was
// sent, and the host never saw them. That is not anti-enumeration, it is a lie with a good alibi.
// The `error` half of the RPC reply (never the `data` half, which is the receipt) is now read, and
// an error renders the form's existing error line and skips the receipt email. An infrastructure
// failure says nothing about any person, so the oracle stays closed.

export type GuestRsvpResult = { ok: true } | { ok: false; error: string }

/**
 * The untyped RPC surface (ADR-246). `capture_guest_rsvp` is live but not in the generated
 * lib/database.types.ts, and `rpc()` is typed from that same generated file, so the cast stays until
 * the types are refreshed AND every caller is retyped in one pass. Identical to the handle
 * app/join/(induction)/lead-actions.ts uses for capture_signup_lead, which is this function's sibling.
 */
type UntypedRpc = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** The reply every good-faith submission gets, whatever actually happened underneath. */
const GENERIC_OK: GuestRsvpResult = { ok: true }

/** The reply when the write itself did not happen. Plain, and about us rather than the reader. */
const WRITE_FAILED: GuestRsvpResult = { ok: false, error: 'We could not save your spot. Please try again.' }

// authz-ok: anonymous by design (the header above). Every write goes through the SESSION client
// into capture_guest_rsvp and capture_signup_lead, SECURITY DEFINER functions granted to anon that
// re-validate everything; the one admin read, inside sendGuestRsvpReceipt, is bound to this event
// id and the submitted address and mails that address alone.
export async function submitGuestRsvp(input: {
  eventId: string
  email: string
  name?: string
  /** A FREE tier of a tickets-mode event (LIVE-318). Forwarded to the SQL, which is the one that
   *  decides: capture_guest_rsvp seats a guest on a ticketed event ONLY when this names one of its
   *  active, ungated, unsold-out free tiers, and ignores it on an RSVP-mode event. The seat it
   *  writes is the same going RSVP row a free RSVP writes; no ticket row exists for a free claim.
   *  The ticket door (app/(main)/events/[slug]/ticket-actions.ts startGuestTicket) passes it after
   *  createTicketCheckout has answered `free`; the RSVP form never sets it. */
  ticketTypeId?: string | null
  /** Honeypot. A real person never sees this field, so anything in it is a bot. */
  company?: string
}): Promise<GuestRsvpResult> {
  // Silent success for the honeypot: telling a bot it was caught only teaches it to stop filling
  // the field. Same idiom as app/(capture)/checkin/actions.ts.
  if ((input.company || '').trim() !== '') return GENERIC_OK

  const email = (input.email || '').trim().toLowerCase()
  const name = (input.name || '').trim() || null

  // Throttle this open, unauthenticated endpoint per IP. FAILS CLOSED in production when Upstash is
  // unconfigured (lib/rate-limit.ts), which is the correct direction for a door that consumes a seat.
  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('event_guest_rsvp', ip, 5, '10 m'))) {
    return { ok: false, error: 'Too many requests. Please try again in a few minutes.' }
  }

  // UX validation only. The SQL checks this again and is the one that counts; this exists so a typo
  // gets a useful message instead of a shrug. Echoing back the reader's own input leaks nothing.
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Please enter a valid email address.' }

  // Declared out here, assigned inside the try, because the lead capture at the bottom of this
  // function needs the SAME session client and a `const` inside the try would not be in scope for
  // it. The construction stays inside the try so a throwing createClient() is still a non-write.
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null

  try {
    supabase = await createClient()
    // The RECEIPT (`data`) is deliberately DISCARDED. It is an opaque receipt by construction, and
    // branching on it — even to decide a message — is how an anti-enumeration property gets lost
    // one helpful improvement at a time. `error` is a different thing: it means the function did
    // not run, so there is no seat to be quiet about.
    const { error } = await (supabase as unknown as UntypedRpc).rpc('capture_guest_rsvp', {
      p_event_id: input.eventId,
      p_email: email,
      p_name: name,
      p_ticket_type_id: input.ticketTypeId ?? null,
    })
    if (error) {
      console.error('[guest-rsvp] capture_guest_rsvp failed', { eventId: input.eventId, error: error.message })
      return WRITE_FAILED
    }
  } catch (e) {
    // A thrown RPC (network, PostgREST unreachable) is the same non-write as an `error` reply: the
    // seat does not exist, so the reader must not be told to check their email for it.
    console.error('[guest-rsvp] capture_guest_rsvp threw', { eventId: input.eventId, error: e instanceof Error ? e.message : String(e) })
    return WRITE_FAILED
  }

  scheduleGuestHostNotice(input.eventId, email)

  // ONE SEAT FOR THE WHOLE RUN (lib/events/run-series.ts): a guest who saves a seat for one session of a
  // Run is seated for every upcoming session of the same Run, through the SAME anon-granted function, so
  // the SQL re-validates each one exactly as if the guest had submitted it. Best-effort and silent: the
  // reply stays the one identical reply, and the receipt below stays one email for the first session.
  try {
    const siblings = supabase ? await runSiblings(supabase as unknown as Parameters<typeof runSiblings>[0], input.eventId) : []
    for (const s of siblings) {
      await (supabase as unknown as UntypedRpc).rpc('capture_guest_rsvp', {
        p_event_id: s.id,
        p_email: email,
        p_name: name,
        p_ticket_type_id: null,
      })
    }
  } catch (e) {
    console.error('[guest-rsvp] run siblings failed', { eventId: input.eventId, error: e instanceof Error ? e.message : String(e) })
  }

  try {
    // The receipt. Awaited rather than floated because a server action's process can be torn down
    // the moment it returns, and a dropped promise here means a guest who submitted a form and
    // heard nothing at all — this email is the ONLY record they have. It cannot change the reply:
    // it resolves on every path and swallows its own failures.
    //
    // It decides for itself whether to send, by re-reading the seat with an admin client (a guest
    // cannot see their own row under RLS). That read lives in lib/events/guest-rsvp-email.ts and
    // not here on purpose — this file stays on the session client so it holds no power the SQL is
    // not already assuming, since the capture function is granted to anon and reachable directly.
    //
    // Known and accepted: awaiting makes a real, seatable event a few database reads slower than a
    // bogus event id, which is a weak timing signal about the EVENT (not about any person). It is
    // the same class as the publicly-rendered `spotsLeft` counter the migration already accepts,
    // and it is bounded by an outbox insert rather than an SMTP round trip.
    await sendGuestRsvpReceipt(input.eventId, email)
  } catch {
    // Swallowed on purpose. A thrown RPC (network, PostgREST, a bad event id shaped like a uuid)
    // must not produce a different reply from a successful one, or the error itself becomes the
    // oracle the function was written to avoid.
    // (This block now guards only the receipt email: the seat is already written by the time it
    // runs, so "we could not save your spot" would be false here. The capture RPC's own failure is
    // handled above, where it IS a non-write.)
  }

  // The GA4 key event Google Ads imports (LIVE-3630): the seat is written, so the RSVP counts as a conversion,
  // joined to this browser's own session. Awaited and self-swallowing, like the receipt above.
  await recordGuestRsvpConversion(input.eventId)

  // ── THE LEAD, BESIDE THE SEAT ──────────────────────────────────────────────────────────────────
  // The event door is a proto-profile door too. `signup_leads` is where an address that is not yet
  // a member lives (app/join/(induction)/lead-actions.ts is this call's sibling), and until now the
  // RSVP form wrote a seat and nothing else: the person existed to the event and to nobody else.
  // `p_source: 'event_rsvp'` is what separates them from an induction lead afterwards.
  //
  // BEST-EFFORT, and structurally so. Everything in this block is swallowed: the seat is already
  // written by the time it runs, the receipt has already been handed off, and no failure here may
  // change the one identical reply this file exists to give (ADR-1032). It is AWAITED rather than
  // floated for the same reason the receipt is — a server action's process can be torn down the
  // moment it returns, and a floated promise is a lead that silently never landed.
  //
  // Same SESSION client and the same untyped cast as the capture above (ADR-246). The admin client
  // is deliberately absent: `capture_signup_lead` is granted to anon and reachable over PostgREST
  // directly, so this file holds no power the SQL is not already assuming (see the header).
  try {
    let attribution: unknown = {}
    try {
      // First-touch acquisition from the request's cookies (ADR-095), passed through as-is.
      attribution = await resolveAcquisition()
    } catch {
      // A missing or unreadable cookie jar is not a reason to drop the lead — capture it unattributed.
      attribution = {}
    }

    // The claim token is DISCARDED. Only the opaque id is used for a deduplicated analytics fact. A guest's browser has no
    // continuity with the sign-in that happens days later, often on another device, so a token held
    // here could never be presented by the person it belongs to — and keeping it would only invite
    // a future reader to branch on it, which is how the identical reply above gets lost. The
    // conversion door is `convert_signup_leads_for_me()`, called at sign-in
    // (lib/crm/convert-leads-on-sign-in.ts), which proves the address through auth.users rather than
    // through anything this browser carries.
    //
    // `error` is read for one reason only: a swallowed failure with no trace is an invisible
    // regression. It is LOGGED and never branched on — the reply below is GENERIC_OK either way.
    const { data, error } = await (supabase as unknown as UntypedRpc).rpc('capture_signup_lead', {
      p_email: email,
      p_source: 'event_rsvp',
      p_step: 0,
      p_first_name: null,
      p_last_name: null,
      p_display_name: name,
      p_handle: null,
      // Deliberately minimal. The table's payload is schemaless, which makes it the easiest place in
      // the repo to accumulate things nobody asked for; the event id is the whole of what is useful.
      p_payload: { eventId: input.eventId },
      p_attribution: attribution,
    })
    if (error) {
      console.error('[guest-rsvp] capture_signup_lead failed', { eventId: input.eventId, error: error.message })
    } else if (data && typeof data === 'object' && 'id' in data && typeof data.id === 'string') {
      await recordVerifiedLeadCapture(data.id, 'event_rsvp').catch(() => {})
    }
  } catch (e) {
    console.error('[guest-rsvp] capture_signup_lead threw', { eventId: input.eventId, error: e instanceof Error ? e.message : String(e) })
  }

  return GENERIC_OK
}
