'use server'

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { doorVerdict, tokenFromScan, type DoorVerdict } from '@/lib/events/ticket-pass'
import { doorCounts, loadTicketPass, markSeatAtDoor } from '@/lib/events/ticket-pass-store'
import { createTicketCheckout } from '@/lib/billing/tickets'
import { renderQrSvg } from '@/lib/qr/render'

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

export type DoorPaymentResult =
  | { ok: true; url: string; qrSvg: string; cents: number }
  | { ok: false; error: string }

/**
 * PAY AT THE DOOR BY CARD (LIVE-4171). For a seat that owes: open a Stripe checkout for the door price,
 * in the holder's name (the member, or the guest's address), on the event's own ticket checkout, so the
 * money goes to the host exactly as an online ticket sale does (destination charge, same fee rules,
 * same receipt). The scanner shows the checkout as a QR the guest scans and pays on their own phone,
 * with Apple Pay or Google Pay where they have it. When it settles, the guest holds a live ticket and
 * the next scan of the same pass checks them in (ticket-pass-store: holdsLiveTicket).
 */
export async function startDoorPayment(eventId: string, token: string): Promise<DoorPaymentResult> {
  const by = await authorize(eventId)
  if (!by) return { ok: false, error: 'Only the host and cohosts can take payments here.' }
  const pass = await loadTicketPass(token)
  if (!pass || pass.event.id !== eventId) return { ok: false, error: 'That ticket is not for this event.' }
  const verdict = doorVerdict(pass.seat, pass.event.doorPriceCents)
  if (verdict.kind !== 'owes') return { ok: false, error: 'Nothing is owed on this ticket.' }
  const { profileId, guestEmail } = pass.holder
  if (!profileId && !guestEmail) return { ok: false, error: 'This guest left no email, so a card payment cannot be opened. Take cash instead.' }

  const res = await createTicketCheckout({
    ...(profileId ? { buyerProfileId: profileId } : { guestEmail }),
    eventId,
    qty: pass.seat.admits,
    ticketTypeId: pass.event.generalTierId,
    ui: 'hosted',
  })
  if (res.error || !res.url) return { ok: false, error: res.error ?? 'Could not open a card payment. Take cash instead.' }
  return { ok: true, url: res.url, qrSvg: await renderQrSvg(res.url, 320), cents: verdict.cents }
}
