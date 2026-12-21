import 'server-only'

// THE RESERVE FLOW (LIVE-4604). What the Fifth Seat page loads and what its two buttons do, in one place, so
// the page holds words and layout and nothing that decides.
//
// authz: every function resolves the caller from the session itself (getCallerProfile). Nothing takes a
// profile id from a browser. The only value a browser supplies is the `by` code on a personal link, which is
// looked up and never trusted: a code that names no live seat is simply no invitation.
//
// A reservation holds a place in line and takes no money. Nothing here awards anything to anyone: a personal
// link records who sat next to whom, and that is all it does.

import { getCachedUser, getCallerProfile } from '@/lib/auth'
import { isStaff } from '@/lib/core/roles'
import { track } from '@/lib/analytics/track'
import {
  FIFTH_SEAT_PATH,
  canReserve,
  holdsSeat,
  inviteLinkIsLive,
  pageAccess,
  resolveInviter,
  type FifthSeatStatus,
  type SeatPersonCard,
} from './core'
import { forgetPublicSeatCount, publicSeatCount, satNextTo, type SatNextTo } from './counter'
import { inviteUrlFor, resolveInvite } from './invite'
import { sendReservationEmail } from './notify'
import { getSeatFor, loadSeatPeople, releaseSeat, reserveSeat, seatPersonCard } from './reservations'
import { fifthSeatReserveOpen } from './switch'

/** Where a signed-out person goes to join and come straight back, keeping the link they arrived on. */
export function fifthSeatJoinHref(inviteCode: string | null): string {
  const back = inviteCode ? `${FIFTH_SEAT_PATH}?by=${inviteCode}` : FIFTH_SEAT_PATH
  return `/join?next=${encodeURIComponent(back)}`
}

export interface FifthSeatPageOpen {
  access: 'open'
  /** FIFTH_SEAT_RESERVE_OPEN. False means this viewer is one of the few the closed page answers. */
  reservationsOpen: boolean
  /** `visitor` is signed out, `member` is signed in without a seat, `holder` holds a place in line. */
  viewer: 'visitor' | 'member' | 'holder'
  /** The viewer's seat in any status, so the page can word "you let your seat go" as well as "you are in". */
  seat: { status: FifthSeatStatus; reservedAt: string } | null
  /** The code on the URL when it named a live seat. Buttons carry it so the join flow brings it back. */
  inviteCode: string | null
  /** Who invited the viewer: the inviter stored on their seat, or the holder of the link they arrived on. */
  inviter: SeatPersonCard | null
  /** True when a live personal link was opened by someone other than its holder: record it once, after the render. */
  linkOpened: boolean
  /** The viewer's own link, once they hold a seat. `live` is false until it works for other people. */
  invite: { url: string; live: boolean } | null
  /** The count of reserved seats, or null while it is below the floor. */
  count: number | null
  /** Who reserved through the viewer's own link. Null unless they hold a seat. */
  satNextTo: SatNextTo | null
  /** Where the Reserve button sends a signed-out visitor. */
  joinHref: string
}

/** `closed` means the page does not exist for this request: answer with notFound(). */
type FifthSeatPageData = { access: 'closed' } | FifthSeatPageOpen

/** Everything the page shows for this request. `by` is the raw value of the `?by=` parameter. */
export async function loadFifthSeatPage(input: { by: string | null }): Promise<FifthSeatPageData> {
  const reservationsOpen = fifthSeatReserveOpen()
  const [caller, invite] = await Promise.all([getCallerProfile(), resolveInvite(input.by)])
  const seat = caller ? await getSeatFor(caller.id) : null
  const holds = seat !== null && holdsSeat(seat.status)
  const viewerIsStaff = isStaff(caller?.webRole)

  const access = pageAccess({
    open: reservationsOpen,
    viewerIsStaff,
    inviterIsStaff: invite?.inviter.isStaff ?? false,
    viewerHasSeat: seat !== null,
  })
  if (access === 'closed') return { access: 'closed' }

  // A signed-out visitor sees the holder of the link. A signed-in person sees what their seat stores, or
  // what it would store if they reserved now (the first link wins, and never their own).
  const inviterId = caller
    ? resolveInviter({ viewerId: caller.id, seat: seat ? { invitedBy: seat.invitedBy } : null, offered: invite?.inviterId ?? null })
    : (invite?.inviterId ?? null)

  const [inviter, count, next] = await Promise.all([
    inviterCard(inviterId, invite),
    publicSeatCount(),
    caller && holds ? satNextTo(caller.id) : Promise.resolve(null),
  ])

  return {
    access: 'open',
    reservationsOpen,
    viewer: !caller ? 'visitor' : holds ? 'holder' : 'member',
    seat: seat ? { status: seat.status, reservedAt: seat.reservedAt } : null,
    inviteCode: invite?.code ?? null,
    inviter,
    linkOpened: invite !== null && invite.inviterId !== caller?.id,
    invite: seat && holds ? { url: inviteUrlFor(seat.id), live: inviteLinkIsLive({ open: reservationsOpen, holderIsStaff: viewerIsStaff }) } : null,
    count,
    satNextTo: next,
    joinHref: fifthSeatJoinHref(invite?.code ?? null),
  }
}

/**
 * The inviter as the page may show them. They shared their own link with this person, so they are named
 * even when they keep their profile out of the directory. A suspended account is named nowhere.
 */
async function inviterCard(
  inviterId: string | null,
  invite: Awaited<ReturnType<typeof resolveInvite>>,
): Promise<SeatPersonCard | null> {
  if (!inviterId) return null
  const person = invite && invite.inviterId === inviterId ? invite.inviter : (await loadSeatPeople([inviterId])).get(inviterId)
  return person && !person.suspended ? seatPersonCard(person) : null
}

type ReserveOutcome =
  /** They hold a seat. `created` is false when they already did: nothing changed and nothing was sent. */
  | { status: 'reserved'; created: boolean }
  /** Not signed in: send them to `joinHref`, which brings them back to tap once. */
  | { status: 'signed_out'; joinHref: string }
  /** Reservations are closed for this person. Treat exactly as the page does: it is not there. */
  | { status: 'closed' }
  /** The seat could not be saved. Say so plainly and let them try again. */
  | { status: 'unavailable' }

/** The Reserve button. `by` is the code the page was opened with, carried through unchanged. */
export async function reserveForViewer(input: { by: string | null }): Promise<ReserveOutcome> {
  const [caller, invite] = await Promise.all([getCallerProfile(), resolveInvite(input.by)])
  const invited = invite !== null

  if (!caller) {
    await track('fifthseat.reserve_started', { signedIn: false, invited })
    return { status: 'signed_out', joinHref: fifthSeatJoinHref(invite?.code ?? null) }
  }

  const existing = await getSeatFor(caller.id)
  const viewerIsStaff = isStaff(caller.webRole)
  const reservationsOpen = fifthSeatReserveOpen()
  const access = pageAccess({
    open: reservationsOpen,
    viewerIsStaff,
    inviterIsStaff: invite?.inviter.isStaff ?? false,
    viewerHasSeat: existing !== null,
  })
  if (access === 'closed') return { status: 'closed' }

  const verdict = canReserve({ viewerId: caller.id, existing: existing?.status ?? null })
  if (!verdict.ok) return verdict.reason === 'already_holds' ? { status: 'reserved', created: false } : { status: 'unavailable' }

  await track('fifthseat.reserve_started', { signedIn: true, invited }, caller.id)
  const invitedBy = resolveInviter({
    viewerId: caller.id,
    seat: existing ? { invitedBy: existing.invitedBy } : null,
    offered: invite?.inviterId ?? null,
  })
  const result = await reserveSeat({ profileId: caller.id, invitedBy })
  if (!result.ok) return { status: 'unavailable' }
  if (!result.created) return { status: 'reserved', created: false }

  // The page they land on next shows the count: it should include the seat they just took.
  forgetPublicSeatCount()
  const { seat } = result
  await track('fifthseat.reserved', { invited: seat.invitedBy !== null, again: verdict.mode === 'again' }, caller.id)
  await confirmByEmail({ seatId: seat.id, profileId: caller.id, invitedBy: seat.invitedBy, inviteLive: inviteLinkIsLive({ open: reservationsOpen, holderIsStaff: viewerIsStaff }) })
  return { status: 'reserved', created: true }
}

/** The one email a reservation sends. A failure here never undoes the seat: it is logged and the seat stands. */
async function confirmByEmail(input: { seatId: string; profileId: string; invitedBy: string | null; inviteLive: boolean }): Promise<void> {
  try {
    const user = await getCachedUser()
    if (!user?.email) return
    const people = await loadSeatPeople([input.profileId, ...(input.invitedBy ? [input.invitedBy] : [])])
    const inviter = input.invitedBy ? people.get(input.invitedBy) : undefined
    await sendReservationEmail({
      profileId: input.profileId,
      to: user.email,
      name: people.get(input.profileId)?.name ?? '',
      inviteUrl: inviteUrlFor(input.seatId),
      inviteLive: input.inviteLive,
      inviterName: inviter && !inviter.suspended ? inviter.name : null,
    })
  } catch (error) {
    console.error('[fifth-seat] confirmation email failed', error instanceof Error ? error.message : error)
  }
}

/** The "let my seat go" button. Only the signed-in holder's own reserved seat can be let go. */
export async function releaseForViewer(): Promise<{ released: boolean }> {
  const caller = await getCallerProfile()
  if (!caller) return { released: false }
  const { released } = await releaseSeat(caller.id)
  if (released) {
    forgetPublicSeatCount()
    await track('fifthseat.released', {}, caller.id)
  }
  return { released }
}

/**
 * Record that a personal link was opened by someone other than its holder. The page calls this once, from
 * `after()`, when `linkOpened` is true and the request is a person (not a link preview or a prefetch),
 * passing the viewer it read during the render. No link, name or code is stored.
 */
export async function recordInviteOpened(input: { viewerId: string | null }): Promise<void> {
  await track('fifthseat.invite_opened', { signedIn: input.viewerId !== null }, input.viewerId)
}
