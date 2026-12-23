import { createAdminClient } from '@/lib/supabase/admin'
import { sendEventDateChangedEmail } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { readEveryRow } from '@/lib/audience/read-every-row'
import { enqueue, type JobHandler } from '@/lib/queue/outbox'
import { eventInstant, formatEventWhen, isEventPast } from '@/lib/time/zone'
import { resolveRecipient } from './cancellation'

// Telling the people who hold a place that the date or time changed.
//
// The notice waits a few minutes and then reads the event again. A host who corrects a typo twice
// sends one email with the final time, and a host who puts the old time back sends none.

export const EVENT_DATE_CHANGED_KIND = 'event_date_changed'
export const DATE_CHANGE_WAIT_MS = 10 * 60_000

interface EventWhen {
  starts_at: string | null
  time_zone: string | null
}

const instant = (w: EventWhen) => (w.starts_at ? eventInstant(w.starts_at, w.time_zone)?.getTime() ?? null : null)

/** Call after a save, with the date as it was before. Best-effort: a queue failure is logged and never
 *  fails the save the host just made. */
export async function queueDateChangeNotice(eventId: string, before: EventWhen): Promise<void> {
  if (!before.starts_at) return
  try {
    const admin = createAdminClient()
    const { data: now, error } = await admin.from('events').select('starts_at, time_zone').eq('id', eventId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!now || instant(now) === instant(before)) return
    // A notice already waiting reads the final date and still knows the first one.
    const { data: waiting, error: waitErr } = await admin.from('notification_queue').select('id')
      .eq('kind', EVENT_DATE_CHANGED_KIND).eq('status', 'pending').eq('payload->>eventId', eventId).limit(1)
    if (waitErr) throw new Error(waitErr.message)
    if (waiting?.length) return
    await enqueue(
      EVENT_DATE_CHANGED_KIND,
      { eventId, startsAt: before.starts_at, timeZone: before.time_zone },
      { runAfter: new Date(Date.now() + DATE_CHANGE_WAIT_MS) },
    )
  } catch (err) {
    console.error('[eventDateChange] notice not queued', { eventId, err })
  }
}

/** Outbox handler. Throws only before the first email, so a retry can never tell anyone twice. */
export const runEventDateChanged: JobHandler = async (payload) => {
  const eventId = typeof payload.eventId === 'string' ? payload.eventId : ''
  const startsAt = typeof payload.startsAt === 'string' ? payload.startsAt : ''
  if (!eventId || !startsAt) throw new Error('event_date_changed job missing eventId or startsAt')
  const before: EventWhen = { starts_at: startsAt, time_zone: typeof payload.timeZone === 'string' ? payload.timeZone : null }

  const admin = createAdminClient()
  const { data: ev, error } = await admin
    .from('events')
    .select('title, slug, starts_at, ends_at, time_zone, is_cancelled, status, visibility, removed_at')
    .eq('id', eventId)
    .maybeSingle()
  if (error) throw new Error(`event_date_changed: ${error.message}`)
  // Cancelled has its own email. A date that went back to where it was is not news.
  if (!ev?.starts_at || ev.is_cancelled || ev.removed_at || (ev.status ?? 'published') !== 'published') return
  if (instant(ev) === instant(before) || isEventPast(ev.starts_at, ev.ends_at, ev.time_zone)) return

  // Every row, past the 1,000 one response holds. A page that fails throws, before anyone is told.
  const [rsvps, tickets] = await Promise.all([
    readEveryRow('guest list', () =>
      admin.from('event_rsvps').select('id, profile_id, guest_email, guest_name').eq('event_id', eventId).in('status', ['going', 'waitlist'])),
    readEveryRow('ticket list', () =>
      admin.from('event_tickets').select('id, buyer_profile_id, guest_email').eq('event_id', eventId).eq('status', 'succeeded')),
  ]) as [{ profile_id: string | null; guest_email: string | null; guest_name: string | null }[], { buyer_profile_id: string | null; guest_email: string | null }[]]

  const members = new Set<string>()
  const guests = new Map<string, string | null>()
  const guest = (email: string | null, name: string | null) => {
    const key = email?.trim().toLowerCase()
    if (key && !guests.get(key)) guests.set(key, name)
  }
  for (const r of rsvps) {
    if (r.profile_id) members.add(r.profile_id)
    else guest(r.guest_email, r.guest_name)
  }
  for (const t of tickets) {
    if (t.buyer_profile_id) members.add(t.buyer_profile_id)
    else guest(t.guest_email, null)
  }

  const eventUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'}/events/${ev.slug}`
  const facts = {
    eventTitle: ev.title,
    was: formatEventWhen(startsAt, before.time_zone),
    now: formatEventWhen(ev.starts_at, ev.time_zone),
    eventUrl,
    // The file masks everything but the time for any other event, so it would replace a full entry
    // with a nameless one.
    icsUrl: ev.visibility === 'public' || ev.visibility === 'unlisted' ? `${eventUrl}/event.ics` : null,
  }
  for (const profileId of members) {
    try {
      const to = await resolveRecipient(admin, profileId)
      if (!to) continue
      guests.delete(to.email.trim().toLowerCase())
      if (!(await resolveSendGate(profileId, 'email', 'events', { email: to.email })).allowed) continue
      await sendEventDateChangedEmail({ to: to.email, recipientName: to.name, recipientProfileId: profileId, ...facts })
    } catch (err) {
      console.error('[eventDateChange] notify (member) failed', { eventId, profileId, err })
    }
  }
  for (const [to, name] of guests) {
    try {
      await sendEventDateChangedEmail({ to, recipientName: name, recipientProfileId: null, ...facts })
    } catch (err) {
      console.error('[eventDateChange] notify (guest) failed', { eventId, err })
    }
  }
}
