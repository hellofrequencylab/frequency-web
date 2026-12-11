'use server'

import { headers } from 'next/headers'
import { rateLimitOk } from '@/lib/rate-limit'
import { createClient } from '@/lib/supabase/server'
import { sendGuestEventReminderEmail } from '@/lib/email'
import { formatAbsolute } from '@/lib/events/follower-reminders'
import { eventInstant } from '@/lib/time/zone'
import { listingReminderDedupeKey, listingReminderSendAt } from '@/lib/events/listing-reminder'
import { resolveAcquisition } from '@/lib/attribution/server'
import { recordVerifiedLeadCapture } from '@/lib/analytics/leads'

// "REMIND ME" ON AN UNCLAIMED LISTING (LIVE-3546, owner card 2026-12-11). The one step a visitor can take on
// a listing Frequency put up for an organizer, where RSVP stays off (LIVE-3252). Not a seat, nothing sent to
// the organizer, no account: one reminder email about a day before, queued now on the durable outbox and
// deduped per address and event (lib/events/listing-reminder.ts).
//
// Reads through the SESSION client: the event row is anon-readable, and every column named here is granted
// (never `location`, which is not). The reminder carries no venue at all, so a hidden address cannot leak;
// it links back to the event page, which applies its own gates. The suppression list is the gate at drain
// (sendRawEmail). Like the guest RSVP door, a well-formed request always gets the same reply.

export type ListingReminderResult = { ok: true } | { ok: false; error: string }

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const GENERIC_OK: ListingReminderResult = { ok: true }

type ListingRow = {
  id: string
  slug: string
  title: string
  starts_at: string
  time_zone: string | null
  is_cancelled: boolean | null
  status: string | null
  visibility: string | null
  removed_at: string | null
  posted_by_profile_id: string | null
  claimed_at: string | null
  host_id: string | null
}

// authz-ok: anonymous by design (the header above). It writes nothing but one queued email to the address
// the visitor typed (or their own signed-in address), about a public event, once per address and event.
export async function requestListingReminder(input: {
  eventId: string
  email?: string
  /** Honeypot. A real person never sees this field. */
  company?: string
}): Promise<ListingReminderResult> {
  if ((input.company || '').trim() !== '') return GENERIC_OK

  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('event_listing_reminder', ip, 5, '10 m'))) {
    return { ok: false, error: 'Too many requests. Please try again in a few minutes.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const email = (user?.email || input.email || '').trim().toLowerCase()
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Please enter a valid email address.' }

  const { data, error } = await supabase
    .from('events')
    .select('id, slug, title, starts_at, time_zone, is_cancelled, status, visibility, removed_at, posted_by_profile_id, claimed_at, host_id')
    .eq('id', input.eventId)
    .maybeSingle()
  if (error) {
    console.error('[listing-reminder] event read failed', { eventId: input.eventId, error: error.message })
    return { ok: false, error: 'We could not save your reminder. Please try again.' }
  }
  const ev = data as unknown as ListingRow | null
  // Only a live, public listing nobody has claimed: a claimed event has its own RSVP and reminders.
  const eligible = !!ev && !ev.is_cancelled && !ev.removed_at && ev.visibility === 'public'
    && (ev.status ?? 'published') === 'published' && !!ev.posted_by_profile_id && !ev.claimed_at && !ev.host_id
  if (!ev || !eligible) return GENERIC_OK

  const startMs = eventInstant(ev.starts_at, ev.time_zone)?.getTime() ?? Number.NaN
  const sendAt = listingReminderSendAt(startMs, Date.now())
  if (!sendAt) return { ok: false, error: 'This one starts soon, so there is no time for a reminder.' }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
  try {
    await sendGuestEventReminderEmail({
      to:           email,
      guestName:    null,
      eventTitle:   ev.title,
      whenLabel:    'Your reminder',
      whenAbsolute: formatAbsolute(ev.starts_at, ev.time_zone),
      location:     null,
      eventUrl:     `${appUrl}/events/${ev.slug}?utm_source=frequency&utm_medium=email&utm_content=listing-reminder`,
      held:         'reminder',
      queue:        { runAfter: sendAt, dedupeKey: listingReminderDedupeKey(ev.id, email) },
    })
  } catch (e) {
    console.error('[listing-reminder] enqueue failed', { eventId: ev.id, error: e instanceof Error ? e.message : String(e) })
    return { ok: false, error: 'We could not save your reminder. Please try again.' }
  }
  // THE LEAD, BESIDE THE REMINDER (LIVE-3631). With 29 of 30 upcoming listings unclaimed, "Remind me" is the main
  // thing a signed-out visitor does on an event page, and until now the address lived only on one queued email:
  // no signup_leads row, no first-touch source, no generate_lead for Google Ads. Same door and source as the
  // guest RSVP form (capture_signup_lead, anon-granted, SESSION client, `event_rsvp`), payload says which button.
  // A signed-in member is already a person, so only a visitor is captured. Best-effort: never changes the reply.
  if (!user) await captureReminderLead(supabase, email, ev.id)
  return GENERIC_OK
}

type UntypedRpc = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>
}

async function captureReminderLead(supabase: Awaited<ReturnType<typeof createClient>>, email: string, eventId: string): Promise<void> {
  try {
    const attribution = await resolveAcquisition().catch(() => ({}))
    const { data, error } = await (supabase as unknown as UntypedRpc).rpc('capture_signup_lead', {
      p_email: email,
      p_source: 'event_rsvp',
      p_step: 0,
      p_first_name: null,
      p_last_name: null,
      p_display_name: null,
      p_handle: null,
      p_payload: { eventId, kind: 'listing_reminder' },
      p_attribution: attribution,
    })
    if (error) console.error('[listing-reminder] capture_signup_lead failed', { eventId, error: error.message })
    else if (data && typeof data === 'object' && 'id' in data && typeof data.id === 'string') {
      await recordVerifiedLeadCapture(data.id, 'event_rsvp').catch(() => {})
    }
  } catch (e) {
    console.error('[listing-reminder] capture_signup_lead threw', { eventId, error: e instanceof Error ? e.message : String(e) })
  }
}
