'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { isEventCohost } from '@/lib/events/cohosts'
import { viewerActsAsEventHost } from '@/lib/events/host-gate'
import { setSeatAttended, type SeatRef, type SetSeatAttendedResult } from '@/lib/events/attendance'
import { sendGuestTicketReceipt } from '@/lib/events/guest-ticket-email'
import { sendMemberTicketReceipt } from '@/lib/events/member-ticket-email'

// THE HOST'S MARK (PROG-GD4). The one action that writes `attended_at` / `attended_by` on a seat,
// from the roster on the Manage Dashboard. Same posture as ./actions.ts: it runs on the admin
// client, so it re-checks the caller as host, cohost or platform staff BEFORE the write, through
// the same two seams the rest of the dashboard gates on (lib/events/host-gate, ADR-841, and
// lib/events/cohosts). The write itself lives in lib/events/attendance.ts and touches the two
// columns and nothing else: no ledger row, no Zaps, no streak. It is the host saying "I saw them",
// which is a different fact from the member saying "I was here" (checkInEvent), and the roster
// shows both.

/** Host, cohost or staff on this event, else null. Mirrors ./actions.ts authorizeManager, which
 *  stays private there because a `use server` export is a callable endpoint. */
async function authorizeManager(eventId: string): Promise<string | null> {
  const profileId = await getMyProfileId()
  if (!profileId) return null
  if (await viewerActsAsEventHost(eventId, profileId)) return profileId
  if (await isEventCohost(eventId, profileId)) return profileId
  return null
}

/** Mark or clear one seat as attended. Refused (with no write) for anyone but a manager. */
export async function setSeatAttendedFromManage(
  eventId: string,
  slug: string,
  seat: SeatRef,
  attended: boolean,
): Promise<SetSeatAttendedResult> {
  const byProfileId = await authorizeManager(eventId)
  if (!byProfileId) return { ok: false, error: 'forbidden' }

  const result = await setSeatAttended(createAdminClient(), { eventId, seat, attended, byProfileId })
  if (result.ok) {
    revalidatePath(`/events/${slug}/manage`)
    revalidatePath(`/events/${slug}`)
  }
  return result
}

export type ResendTicketResult = { ok: true } | { ok: false; error: 'forbidden' | 'not_found' }

/** RESEND A TICKET (LIVE-2548). A guest's emailed ticket is the only copy they have, so "I can't
 *  find my ticket" is a door problem the host has to be able to fix on the spot. Sends the same
 *  receipt the sale sent, to the same address (the guest's checkout email, or the member's account
 *  email), and nothing else. Manager-only, and only for a paid, unrefunded ticket on THIS event. */
export async function resendTicketFromManage(eventId: string, ticketId: string): Promise<ResendTicketResult> {
  const byProfileId = await authorizeManager(eventId)
  if (!byProfileId) return { ok: false, error: 'forbidden' }

  const { data } = await createAdminClient()
    .from('event_tickets')
    .select('id, event_id, buyer_profile_id, guest_email, ticket_type_id, qty, amount_cents, currency, status, refunded_at')
    .eq('id', ticketId)
    .eq('event_id', eventId)
    .maybeSingle()
  const t = data as {
    buyer_profile_id: string | null
    guest_email: string | null
    ticket_type_id: string | null
    qty: number | null
    amount_cents: number | null
    currency: string | null
    status: string | null
    refunded_at: string | null
  } | null
  if (!t || t.status !== 'succeeded' || t.refunded_at) return { ok: false, error: 'not_found' }

  const common = { eventId, qty: Math.max(1, Number(t.qty) || 1), amountCents: t.amount_cents, currency: t.currency }
  if (t.buyer_profile_id) {
    await sendMemberTicketReceipt({ ...common, profileId: t.buyer_profile_id, ticketTypeId: t.ticket_type_id })
  } else if (t.guest_email) {
    await sendGuestTicketReceipt({ ...common, guestEmail: t.guest_email })
  } else {
    return { ok: false, error: 'not_found' }
  }
  return { ok: true }
}

// ── COMP TICKETS AND TRANSFERS (LIVE-2571) ─────────────────────────────────────────────────────
// Three host actions on the roster. Each re-checks the caller as a manager, then calls one
// service-role function (migration 20270346600000) that does the whole change in one statement:
// the tier's quantity, the ticket row and the seat it mints. The ticket receipt that already goes
// out on a sale is what the new holder gets, with no amount printed.

type CompTicketError = 'forbidden' | 'invalid_email' | 'invalid_qty' | 'sold_out' | 'no_tier' | 'no_event' | 'failed'
type CompTicketResult = { ok: true } | { ok: false; error: CompTicketError }

type HolderJson = { ok?: boolean; reason?: string; ticket_id?: string; profile_id?: string | null; guest_email?: string | null }

async function sendHolderReceipt(eventId: string, holder: HolderJson, ticketTypeId: string | null, qty: number): Promise<void> {
  const common = { eventId, qty, amountCents: null, currency: null }
  if (holder.profile_id) {
    await sendMemberTicketReceipt({ ...common, profileId: holder.profile_id, ticketTypeId })
  } else if (holder.guest_email) {
    await sendGuestTicketReceipt({ ...common, guestEmail: holder.guest_email })
  }
}

/** Give someone a ticket at no charge. The address becomes the holder: a member when an account owns
 *  it, else a guest ticket that their sign-in later claims. */
export async function compTicketFromManage(
  eventId: string,
  slug: string,
  input: { email: string; ticketTypeId: string | null; qty: number },
): Promise<CompTicketResult> {
  const byProfileId = await authorizeManager(eventId)
  if (!byProfileId) return { ok: false, error: 'forbidden' }
  const qty = Math.floor(Number(input.qty) || 0)

  const { data, error } = await createAdminClient().rpc('comp_ticket_atomic', {
    _event_id: eventId,
    _tier_id: input.ticketTypeId || null,
    _email: String(input.email ?? ''),
    _qty: qty,
    _by: byProfileId,
    // A flat-price event has no tiers; the generated Args type cannot say the tier may be null.
  } as unknown as { _event_id: string; _tier_id: string; _email: string; _qty: number; _by: string })
  const r = (data ?? {}) as HolderJson
  if (error || !r.ok) {
    if (error) console.error('[tickets] comp failed', { eventId, error: error.message })
    const known: CompTicketError[] = ['invalid_email', 'invalid_qty', 'sold_out', 'no_tier', 'no_event']
    return { ok: false, error: known.includes(r.reason as CompTicketError) ? (r.reason as CompTicketError) : 'failed' }
  }
  await sendHolderReceipt(eventId, r, input.ticketTypeId || null, qty)
  revalidatePath(`/events/${slug}/manage`)
  revalidatePath(`/events/${slug}`)
  return { ok: true }
}

type TransferTicketError = 'forbidden' | 'invalid_email' | 'not_found' | 'attended' | 'same_holder' | 'failed'
type TransferTicketResult = { ok: true } | { ok: false; error: TransferTicketError }

/** Move a live ticket to someone else. The payer is kept for refunds; the seat and the reminders
 *  move to the new holder, who gets the ticket by email. */
export async function transferTicketFromManage(
  eventId: string,
  slug: string,
  ticketId: string,
  email: string,
): Promise<TransferTicketResult> {
  const byProfileId = await authorizeManager(eventId)
  if (!byProfileId) return { ok: false, error: 'forbidden' }
  const admin = createAdminClient()

  const { data, error } = await admin.rpc('transfer_ticket_atomic', {
    _ticket_id: ticketId,
    _event_id: eventId,
    _email: String(email ?? ''),
    _by: byProfileId,
  })
  const r = (data ?? {}) as HolderJson
  if (error || !r.ok) {
    if (error) console.error('[tickets] transfer failed', { eventId, ticketId, error: error.message })
    const known: TransferTicketError[] = ['invalid_email', 'not_found', 'attended', 'same_holder']
    return { ok: false, error: known.includes(r.reason as TransferTicketError) ? (r.reason as TransferTicketError) : 'failed' }
  }
  const { data: t } = await admin.from('event_tickets').select('ticket_type_id, qty').eq('id', ticketId).maybeSingle()
  const row = t as { ticket_type_id: string | null; qty: number | null } | null
  await sendHolderReceipt(eventId, r, row?.ticket_type_id ?? null, Math.max(1, Number(row?.qty) || 1))
  revalidatePath(`/events/${slug}/manage`)
  revalidatePath(`/events/${slug}`)
  return { ok: true }
}

type ReleaseCompResult = { ok: true } | { ok: false; error: 'forbidden' | 'not_found' }

/** Take back a comp. Only a comp: a paid ticket goes back through the refund, which returns money. */
export async function releaseCompFromManage(eventId: string, slug: string, ticketId: string): Promise<ReleaseCompResult> {
  const byProfileId = await authorizeManager(eventId)
  if (!byProfileId) return { ok: false, error: 'forbidden' }
  const { data, error } = await createAdminClient().rpc('release_comp_ticket', {
    _ticket_id: ticketId,
    _event_id: eventId,
  })
  if (error || data !== true) {
    if (error) console.error('[tickets] release comp failed', { eventId, ticketId, error: error.message })
    return { ok: false, error: 'not_found' }
  }
  revalidatePath(`/events/${slug}/manage`)
  revalidatePath(`/events/${slug}`)
  return { ok: true }
}
