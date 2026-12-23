import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { enqueue } from '@/lib/queue/outbox'
import { envFlag } from '@/lib/env/string'
import { getRootSpaceId } from '@/lib/crm/import/store'
import { CREATOR_CALL_SERVICE_ID, CREATOR_CALL_URL, WALKTHROUGH_SERVICE_IDS, walkthroughServiceId } from '@/lib/events/creator-call'
import { log } from '@/lib/log'
import {
  FOUNDER_FROM_NAME,
  WALKTHROUGH_NUDGE_DELAY_MS,
  type WalkthroughBookingFacts,
  type WalkthroughFollowupKind,
  walkthroughFollowupEmail,
  walkthroughFollowupKey,
  walkthroughFollowupSent,
  walkthroughMissedSkip,
  walkthroughNudgeSkip,
  withWalkthroughFollowupSent,
} from './founder-outreach-copy'

// WALKTHROUGH FOLLOW-UPS (LIVE-2938). Two short notes from Daniel to someone who booked the free walkthrough:
//   - picked a time but never pressed the confirm link: one nudge 20 minutes after the hold, while it is still open;
//   - missed it (the host pressed No-show on the Deal, or marked a booking a no-show): the same day,
//     with the booking link to pick another time.
// Both ride the existing outbox (the process-queue cron) as delayed jobs; no new cron. Each job is keyed per
// booking (notification_queue.dedupe_key), and the send stamps contacts.meta.walkthrough_followups, so each
// note goes at most once. They send through the conversation path (a thread in the console) at the
// TRANSACTIONAL consent bar, so a suppressed, bounced or unsubscribed address gets nothing.
// Behind WALKTHROUGH_FOLLOWUPS_ENABLED (envFlag), default off: off, nothing is queued and nothing is sent.
// Copy lives in lib/crm/founder-outreach-copy.ts. Everything here is best-effort and never throws into a booking.

export const WALKTHROUGH_NUDGE_KIND = 'walkthrough_nudge'
export const WALKTHROUGH_MISSED_KIND = 'walkthrough_missed'

function walkthroughFollowupsOn(): boolean {
  return envFlag('WALKTHROUGH_FOLLOWUPS_ENABLED')
}

type Row = Record<string, unknown>
type Q = {
  select: (c: string) => Q
  eq: (k: string, v: string) => Q
  in: (k: string, v: string[]) => Q
  ilike: (k: string, v: string) => Q
  lte: (k: string, v: string) => Q
  order: (k: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
  update: (row: Row) => Q
  delete: () => Q
  maybeSingle: () => Promise<{ data: Row | null; error?: unknown }>
  then: Promise<{ data: Row[] | null; error?: unknown }>['then']
}
const db = () => createAdminClient() as unknown as { from: (t: string) => Q }

const BOOKING_COLS = 'id, space_id, service_type_id, status, starts_at, ends_at, created_at, guest_email, guest_name, guest_confirmed_at, member_profile_id'

function facts(r: Row): WalkthroughBookingFacts {
  return {
    id: String(r.id),
    status: String(r.status ?? ''),
    startsAt: String(r.starts_at ?? ''),
    endsAt: String(r.ends_at ?? ''),
    createdAt: (r.created_at as string) ?? null,
    guestConfirmedAt: (r.guest_confirmed_at as string) ?? null,
  }
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

/** Queue the nudge for a walkthrough hold, 20 minutes out, inside the 30-minute hold. Any other service is ignored. Never throws. */
export async function scheduleWalkthroughNudge(input: { bookingId: string; serviceTypeId: string | null }): Promise<void> {
  try {
    if (!walkthroughFollowupsOn() || walkthroughServiceId(input.serviceTypeId) !== CREATOR_CALL_SERVICE_ID) return
    await enqueue(
      WALKTHROUGH_NUDGE_KIND,
      { bookingId: input.bookingId },
      { runAfter: new Date(Date.now() + WALKTHROUGH_NUDGE_DELAY_MS), dedupeKey: `${WALKTHROUGH_NUDGE_KIND}:${input.bookingId}` },
    )
  } catch (err) {
    log.warn('walkthrough.nudge.schedule_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}

/** Queue the missed note for a walkthrough booking marked a no-show (runs now). Never throws. */
export async function scheduleWalkthroughMissed(bookingId: string): Promise<void> {
  try {
    if (!walkthroughFollowupsOn() || !bookingId) return
    await enqueue(WALKTHROUGH_MISSED_KIND, { bookingId }, { dedupeKey: `${WALKTHROUGH_MISSED_KIND}:${bookingId}` })
  } catch (err) {
    log.warn('walkthrough.missed.schedule_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}

/** A no-show mark was taken back: drop its missed note if it has not gone out. Never throws. */
export async function cancelWalkthroughMissed(bookingId: string): Promise<void> {
  try {
    const { error } = await db()
      .from('notification_queue')
      .delete()
      .eq('kind', WALKTHROUGH_MISSED_KIND)
      .eq('dedupe_key', `${WALKTHROUGH_MISSED_KIND}:${bookingId}`)
      .eq('status', 'pending')
    if (error) log.warn('walkthrough.missed.cancel_failed', { error: String((error as { message?: string }).message ?? error) })
  } catch (err) {
    log.warn('walkthrough.missed.cancel_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}

/** The host pressed No-show on a creator Deal: find that contact's latest walkthrough that has started and
 *  queue its missed note. Never throws. */
export async function scheduleWalkthroughMissedForContact(contactId: string | null): Promise<void> {
  try {
    if (!walkthroughFollowupsOn() || !contactId) return
    const spaceId = await getRootSpaceId()
    if (!spaceId) return
    const { data: c } = await db().from('contacts').select('email, profile_id').eq('id', contactId).eq('space_id', spaceId).maybeSingle()
    const email = typeof c?.email === 'string' ? c.email.trim() : ''
    const nowIso = new Date().toISOString()
    const latest = async (col: 'guest_email' | 'member_profile_id', v: string) => {
      let q = db().from('space_bookings').select('id, starts_at').in('service_type_id', [...WALKTHROUGH_SERVICE_IDS]).eq('status', 'confirmed')
      q = col === 'guest_email' ? q.ilike(col, escapeLike(v)) : q.eq(col, v)
      const { data } = await q.lte('starts_at', nowIso).order('starts_at', { ascending: false }).limit(1)
      return data?.[0] ?? null
    }
    const picks = [email ? await latest('guest_email', email) : null, c?.profile_id ? await latest('member_profile_id', String(c.profile_id)) : null]
      .filter((r): r is Row => !!r)
      .sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at)))
    if (picks[0]) await scheduleWalkthroughMissed(String(picks[0].id))
  } catch (err) {
    log.warn('walkthrough.missed.lookup_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}

/** The `walkthrough_nudge` outbox handler. */
export async function runWalkthroughNudge(payload: Record<string, unknown>): Promise<void> {
  await runFollowup('nudge', payload)
}

/** The `walkthrough_missed` outbox handler. */
export async function runWalkthroughMissed(payload: Record<string, unknown>): Promise<void> {
  await runFollowup('missed', payload)
}

/** Re-read the booking, decide, then send once. Never throws (a retry after a send could send twice). */
async function runFollowup(kind: WalkthroughFollowupKind, payload: Record<string, unknown>): Promise<void> {
  const bookingId = typeof payload.bookingId === 'string' ? payload.bookingId : ''
  if (!bookingId || !walkthroughFollowupsOn()) return
  try {
    const { data: b } = await db().from('space_bookings').select(BOOKING_COLS).eq('id', bookingId).maybeSingle()
    if (!b || walkthroughServiceId(b.service_type_id) !== CREATOR_CALL_SERVICE_ID) return

    const spaceId = await getRootSpaceId()
    if (!spaceId) return
    let contact: Row | null = null
    if (b.member_profile_id) {
      const { data } = await db().from('contacts').select('id, email, profile_id, display_name, meta').eq('space_id', spaceId).eq('profile_id', String(b.member_profile_id)).maybeSingle()
      contact = data
    }
    const guestEmail = typeof b.guest_email === 'string' ? b.guest_email.trim() : ''
    if (!contact && guestEmail) {
      const { data } = await db().from('contacts').select('id, email, profile_id, display_name, meta').eq('space_id', spaceId).ilike('email', escapeLike(guestEmail)).maybeSingle()
      contact = data
    }
    const email = (typeof contact?.email === 'string' && contact.email.trim()) || guestEmail
    if (!contact || !email) return

    let skip: string | null
    if (kind === 'nudge') {
      const { data: others } = await db()
        .from('space_bookings')
        .select(BOOKING_COLS)
        .in('service_type_id', [...WALKTHROUGH_SERVICE_IDS])
        .ilike('guest_email', escapeLike(email))
        .limit(20)
      skip = walkthroughNudgeSkip({ hold: facts(b), others: (others ?? []).map(facts) })
    } else {
      skip = walkthroughMissedSkip({ booking: facts(b) })
    }
    const key = walkthroughFollowupKey(kind, bookingId)
    if (!skip && walkthroughFollowupSent(contact.meta, key)) skip = 'already_sent'
    if (skip) {
      log.info('walkthrough.followup.skipped', { kind, skip })
      return
    }

    const [{ canEmailContact }, { startConversationMessage }, { conversationFrom }, { callSpaceOwner }] = await Promise.all([
      import('@/lib/crm/contact-consent'),
      import('@/lib/comms/conversation-compose'),
      import('@/lib/comms/from-address'),
      import('@/lib/crm/creator-deal'),
    ])
    // The TRANSACTIONAL bar: they booked with us, so a reply about that booking may go; a suppressed,
    // bounced or unsubscribed address may not.
    if (!(await canEmailContact(email, 'transactional', spaceId)).allowed) return
    const owner = await callSpaceOwner()
    if (!owner) return

    const name = (contact.display_name as string) || (b.guest_name as string) || null
    const msg = walkthroughFollowupEmail(kind, { name, rebookUrl: CREATOR_CALL_URL })
    const started = await startConversationMessage({
      ownerProfileId: owner,
      actorProfileId: owner,
      actorAuthorKind: 'staff',
      from: conversationFrom(FOUNDER_FROM_NAME),
      signature: null,
      email,
      contactId: String(contact.id),
      profileId: (contact.profile_id as string) ?? null,
      spaceId,
      subject: msg.subject,
      body: msg.body,
      metadata: { source: `walkthrough_${kind}`, bookingId },
      plain: true,
    })
    if (!started) return
    await db()
      .from('contacts')
      .update({ meta: withWalkthroughFollowupSent(contact.meta, key, new Date().toISOString()) })
      .eq('id', String(contact.id))
      .eq('space_id', spaceId)
      .maybeSingle()
    log.info('walkthrough.followup.sent', { kind })
  } catch (err) {
    log.warn('walkthrough.followup.failed', { kind, error: err instanceof Error ? err.message : String(err) })
  }
}
