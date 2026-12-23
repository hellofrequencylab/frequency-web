'use server'

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { doorAccess } from '@/lib/events/door-access'
import { doorVerdict, tokenFromScan, type DoorVerdict } from '@/lib/events/ticket-pass'
import { doorCounts, loadTicketPass, markSeatAtDoor, recordOfflineScan, resolveDoorReview } from '@/lib/events/ticket-pass-store'
import { judgeShift } from '@/lib/events/door-shift'
import { createTicketCheckout } from '@/lib/billing/tickets'
import { renderQrSvg } from '@/lib/qr/render'

// THE DOOR SCANNER'S ACTIONS (LIVE-4170). The event's host, an accepted cohost, or Space staff who
// hold the Events feature scan a guest's ticket QR on the event's Scan tickets screen. The gate is
// doorAccess (lib/events/door-access.ts), not the event.editSettings capability: a Space editor flag
// alone does not open the door. It is asked fresh on every call and again before each write, because
// a `use server` export is a callable endpoint and access can end mid-shift. The only write is the host's
// attendance mark on the seat (lib/events/attendance.ts): two columns, no Zaps, no streak, no email.
//
// A clean seat is checked in on the scan itself, so the door keeps moving. A seat with no payment on a
// priced event is NOT checked in on the scan: the scanner shows what is owed and waits for the host to
// say it was collected (admitAtDoor).

export type DoorOutcome = Exclude<DoorVerdict, { kind: 'admit' }> | { kind: 'checked_in' }

export type ScanResult =
  | { ok: false; error: 'forbidden' | 'not_a_ticket' | 'other_event' | 'cancelled' | 'unconfirmed'; otherTitle?: string }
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
  return (await doorAccess(eventId, profileId)) ? profileId : null
}

// A successful eligibility check alone never admits anyone. A second scanner can win
// between the read and the write, or the reservation can change before we save.
async function processSeat(eventId: string, by: string, token: string, collected: boolean): Promise<ScanResult> {
  const pass = await loadTicketPass(token)
  if (!pass) return { ok: false, error: 'not_a_ticket' }
  if (pass.event.id !== eventId) return { ok: false, error: 'other_event', otherTitle: pass.event.title }
  if (pass.event.isCancelled) return { ok: false, error: 'cancelled' }

  const initial = doorVerdict(pass.seat, pass.event.doorPriceCents)
  let verdict: DoorOutcome
  if (initial.kind === 'admit' || (collected && initial.kind === 'owes')) {
    // Access can end while the ticket is being read, so ask again right before the write.
    if ((await authorize(eventId)) !== by) return { ok: false, error: 'forbidden' }
    if (await markSeatAtDoor(eventId, pass.seat.kind, pass.seatId, by)) {
      revalidatePath(`/events/${pass.event.slug}/manage`)
      verdict = { kind: 'checked_in' }
    } else {
      // Never retry a write or show a second collection prompt on an uncertain outcome.
      const fresh = await loadTicketPass(token)
      if (!fresh || fresh.event.id !== eventId) return { ok: false, error: 'unconfirmed' }
      if (fresh.event.isCancelled) return { ok: false, error: 'cancelled' }
      const state = doorVerdict(fresh.seat, fresh.event.doorPriceCents)
      if (state.kind === 'admit' || state.kind === 'owes') return { ok: false, error: 'unconfirmed' }
      verdict = state
    }
  } else {
    verdict = initial
  }
  return {
    ok: true,
    verdict,
    token: pass.token,
    holderName: pass.holderName,
    admits: pass.seat.admits,
    counts: await doorCounts(eventId),
  }
}

/** Read a scanned code and, when the seat is clean, check it in. */
export async function scanTicketAtDoor(eventId: string, _slug: string, scanned: string): Promise<ScanResult> {
  const by = await authorize(eventId)
  if (!by) return { ok: false, error: 'forbidden' }
  const token = tokenFromScan(scanned)
  if (!token) return { ok: false, error: 'not_a_ticket' }
  return processSeat(eventId, by, token, false)
}

/** The host collected what was owed (or waived it). Only a live seat can be marked. */
export async function admitAtDoor(eventId: string, _slug: string, token: string): Promise<ScanResult> {
  const by = await authorize(eventId)
  if (!by) return { ok: false, error: 'forbidden' }
  return processSeat(eventId, by, token, true)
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
  if (!by) return { ok: false, error: 'Only the host, cohosts and the Events team can take payments here.' }
  const pass = await loadTicketPass(token)
  if (!pass || pass.event.id !== eventId) return { ok: false, error: 'That ticket is not for this event.' }
  if (pass.event.isCancelled) return { ok: false, error: 'This event was cancelled.' }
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

// ── SCANS TAKEN WITH NO CONNECTION ───────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SYNC_LIMIT = 25

export interface SyncedScan {
  id: string
  /** `retry` stays on the phone. Everything else is decided and recorded, or was never a ticket. */
  outcome: 'admitted' | 'duplicate' | 'review' | 'not_a_ticket' | 'retry'
  reason?: string
  holderName?: string
  at?: string
}

export type SyncResult =
  | { ok: false; error: 'signed_out' | 'forbidden' }
  | { ok: true; scans: SyncedScan[]; counts: { in: number; total: number } | null }

/**
 * Send the scans a phone kept while it had no connection. Each needs a genuine shift and the
 * caller's authority now (lib/events/door-shift.ts): with both it gets the ordinary answer, and otherwise
 * the scan is kept for a manager, with no guest details for someone whose access ended. Safe to send twice.
 */
export async function syncDoorScans(
  eventId: string,
  shift: string | null,
  scans: { id: string; token: string; scannedAt: string }[],
): Promise<SyncResult> {
  const me = await getMyProfileId()
  if (!me) return { ok: false, error: 'signed_out' }
  if (typeof eventId !== 'string' || !UUID.test(eventId) || !Array.isArray(scans)) return { ok: false, error: 'forbidden' }

  let runsDoorNow = false
  const out: SyncedScan[] = []
  let admittedSlug: string | null = null
  for (const scan of scans.slice(0, SYNC_LIMIT)) {
    const id = String(scan?.id ?? '')
    const scannedAt = new Date(String(scan?.scannedAt ?? ''))
    if (!UUID.test(id) || Number.isNaN(scannedAt.getTime())) {
      out.push({ id, outcome: 'not_a_ticket' })
      continue
    }
    const token = tokenFromScan(String(scan.token ?? ''))
    try {
      const pass = token ? await loadTicketPass(token) : null
      if (!pass || pass.event.id !== eventId) {
        out.push({ id, outcome: 'not_a_ticket' })
        continue
      }
      // Asked for every scan, right before its write: access can end partway through a batch.
      runsDoorNow = (await authorize(eventId)) === me
      const ruling = judgeShift({ runsDoorNow, shift: typeof shift === 'string' ? shift : null, eventId, profileId: me, scannedAt })
      if (ruling === 'refuse') {
        // Decided scans are reported; this one stays on the phone.
        if (!out.length) return { ok: false, error: 'forbidden' }
        out.push({ id, outcome: 'retry' })
        continue
      }
      const decided = await recordOfflineScan({
        scanId: id,
        eventId,
        kind: pass.seat.kind,
        seatId: pass.seatId,
        scannedAt: scannedAt.toISOString(),
        byProfileId: me,
        hold: ruling === 'process' ? null : ruling,
        owes: doorVerdict(pass.seat, pass.event.doorPriceCents).kind === 'owes',
      })
      if (!decided) {
        out.push({ id, outcome: 'retry' })
        continue
      }
      if (decided.outcome === 'admitted') admittedSlug = pass.event.slug
      out.push({
        id,
        outcome: decided.outcome,
        ...(decided.reason ? { reason: decided.reason } : {}),
        ...(runsDoorNow ? { holderName: pass.holderName, ...(decided.at ? { at: decided.at } : {}) } : {}),
      })
    } catch {
      out.push({ id, outcome: 'retry' })
    }
  }
  if (admittedSlug) revalidatePath(`/events/${admittedSlug}/manage`)
  return { ok: true, scans: out, counts: runsDoorNow ? await doorCounts(eventId) : null }
}

export type ReviewResult =
  | { ok: true; outcome: 'admitted' | 'duplicate' | 'dismissed' | 'already' }
  | { ok: false; error: 'forbidden' | 'refused' | 'unconfirmed' }

/** A manager settles an offline scan that could not admit anyone by itself. */
export async function settleDoorReview(eventId: string, slug: string, scanId: string, admit: boolean): Promise<ReviewResult> {
  const by = await authorize(eventId)
  if (!by) return { ok: false, error: 'forbidden' }
  if (!UUID.test(String(scanId))) return { ok: false, error: 'refused' }
  const outcome = await resolveDoorReview(eventId, scanId, by, admit === true)
  if (!outcome) return { ok: false, error: 'unconfirmed' }
  if (outcome !== 'admitted' && outcome !== 'duplicate' && outcome !== 'dismissed' && outcome !== 'already') return { ok: false, error: 'refused' }
  revalidatePath(`/scan/door/${slug}`)
  if (outcome === 'admitted') revalidatePath(`/events/${slug}/manage`)
  return { ok: true, outcome }
}
