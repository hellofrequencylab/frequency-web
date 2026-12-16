'use server'

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { doorVerdict, tokenFromScan, type DoorVerdict } from '@/lib/events/ticket-pass'
import { doorCounts, loadTicketPass, markSeatAtDoor } from '@/lib/events/ticket-pass-store'

// THE DOOR SCANNER'S ACTIONS (LIVE-4170). A host, cohost or staff member scans a guest's ticket QR on
// the event's Scan tickets screen. Same gate as the Manage page (the event.editSettings capability),
// re-checked here because a `use server` export is a callable endpoint. The only write is the host's
// attendance mark on the seat (lib/events/attendance.ts): two columns, no Zaps, no streak, no email.
//
// A clean seat is checked in on the scan itself, so the door keeps moving. A seat with no payment on a
// priced event is NOT checked in on the scan: the scanner shows what is owed and waits for the host to
// say it was collected (admitAtDoor).

export type DoorOutcome = DoorVerdict | { kind: 'checked_in' }

export type ScanResult =
  | { ok: false; error: 'forbidden' | 'not_a_ticket' | 'other_event'; otherTitle?: string }
  | {
      ok: true
      verdict: DoorOutcome
      token: string
      holderName: string
      admits: number
      counts: { in: number; total: number }
    }

async function authorize(eventId: string): Promise<string | null> {
  const profileId = await getMyProfileId()
  if (!profileId) return null
  const caps = await getEventCapabilities(eventId)
  return caps.has('event.editSettings') ? profileId : null
}

async function mark(eventId: string, slug: string, kind: 'rsvp' | 'ticket', seatId: string, by: string): Promise<boolean> {
  const ok = await markSeatAtDoor(eventId, kind, seatId, by)
  if (ok) revalidatePath(`/events/${slug}/manage`)
  return ok
}

/** Read a scanned code and, when the seat is clean, check it in. */
export async function scanTicketAtDoor(eventId: string, slug: string, scanned: string): Promise<ScanResult> {
  const by = await authorize(eventId)
  if (!by) return { ok: false, error: 'forbidden' }
  const token = tokenFromScan(scanned)
  const pass = token ? await loadTicketPass(token) : null
  if (!pass) return { ok: false, error: 'not_a_ticket' }
  if (pass.event.id !== eventId) return { ok: false, error: 'other_event', otherTitle: pass.event.title }

  let verdict: DoorOutcome = doorVerdict(pass.seat, pass.event.doorPriceCents)
  if (verdict.kind === 'admit' && (await mark(eventId, slug, pass.seat.kind, pass.seatId, by))) verdict = { kind: 'checked_in' }
  return {
    ok: true,
    verdict,
    token: pass.token,
    holderName: pass.holderName,
    admits: pass.seat.admits,
    counts: await doorCounts(eventId),
  }
}

/** The host collected what was owed (or waived it): check the seat in. Refuses a seat that is not live. */
export async function admitAtDoor(eventId: string, slug: string, token: string): Promise<ScanResult> {
  const by = await authorize(eventId)
  if (!by) return { ok: false, error: 'forbidden' }
  const pass = await loadTicketPass(token)
  if (!pass) return { ok: false, error: 'not_a_ticket' }
  if (pass.event.id !== eventId) return { ok: false, error: 'other_event', otherTitle: pass.event.title }
  const verdict = doorVerdict(pass.seat, pass.event.doorPriceCents)
  const admissible = verdict.kind === 'admit' || verdict.kind === 'owes'
  const done = admissible && (await mark(eventId, slug, pass.seat.kind, pass.seatId, by))
  return {
    ok: true,
    verdict: done ? { kind: 'checked_in' } : verdict,
    token: pass.token,
    holderName: pass.holderName,
    admits: pass.seat.admits,
    counts: await doorCounts(eventId),
  }
}
