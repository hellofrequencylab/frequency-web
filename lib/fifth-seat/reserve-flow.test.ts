import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  open: false,
  caller: null as null | { id: string; webRole: string },
  user: null as null | { email: string },
  seat: null as null | { id: string; profileId: string; status: string; invitedBy: string | null; reservedAt: string; notifyOkAt: string | null },
  invite: null as null | { code: string; seatId: string; inviterId: string; inviter: Record<string, unknown> },
  reserve: { ok: true, created: true } as { ok: boolean; created?: boolean },
  released: true,
}))
const calls = vi.hoisted(() => ({
  track: [] as Array<[string, Record<string, unknown>, string | null | undefined]>,
  email: [] as Array<Record<string, unknown>>,
  reserve: [] as Array<{ profileId: string; invitedBy: string | null }>,
  release: [] as string[],
  forgotCount: [] as string[],
}))

const person = (id: string, name: string, isStaff = false) => ({ id, name, handle: name.toLowerCase(), avatarUrl: null, joinedAt: null, isStaff, listed: true, suspended: false })

vi.mock('@/lib/auth', () => ({
  getCallerProfile: async () => state.caller,
  getCachedUser: async () => state.user,
}))
vi.mock('@/lib/analytics/track', () => ({
  track: async (event: string, props: Record<string, unknown> = {}, actor?: string | null) => {
    calls.track.push([event, props, actor])
    return true
  },
}))
vi.mock('./switch', () => ({ fifthSeatReserveOpen: () => state.open }))
vi.mock('./invite', () => ({
  resolveInvite: async (code: string | null) => (code && state.invite && state.invite.code === code ? state.invite : null),
  inviteUrlFor: (seatId: string) => `https://example.test/fifth-seat?by=${seatId}`,
}))
vi.mock('./counter', () => ({
  publicSeatCount: async () => null,
  satNextTo: async () => ({ people: [], unnamed: 0 }),
  forgetPublicSeatCount: () => {
    calls.forgotCount.push('forgot')
  },
}))
vi.mock('./notify', () => ({
  sendReservationEmail: async (input: Record<string, unknown>) => {
    calls.email.push(input)
    return { queued: true }
  },
}))
vi.mock('./reservations', () => ({
  getSeatFor: async () => state.seat,
  loadSeatPeople: async (ids: string[]) =>
    new Map(ids.map((id) => [id, { ...person(id, id === 'me' ? 'Robin' : id === 'first' ? 'Jordan' : 'Alex'), suspended: id === 'gone' }])),
  seatPersonCard: (p: { name: string; handle: string; avatarUrl: string | null }) => ({ name: p.name, handle: p.handle, avatarUrl: p.avatarUrl }),
  reserveSeat: async (input: { profileId: string; invitedBy: string | null }) => {
    calls.reserve.push(input)
    if (!state.reserve.ok) return { ok: false }
    const seat = { id: 'seat-me', profileId: input.profileId, status: 'reserved', invitedBy: state.seat?.invitedBy ?? input.invitedBy, reservedAt: '2027-01-05T00:00:00Z', notifyOkAt: null }
    return { ok: true, seat, created: state.reserve.created ?? true }
  },
  releaseSeat: async (profileId: string) => {
    calls.release.push(profileId)
    return { released: state.released }
  },
}))

import { fifthSeatJoinHref, loadFifthSeatPage, recordInviteOpened, releaseForViewer, reserveForViewer } from './reserve-flow'

const staffLink = { code: 'STAFFCODE', seatId: 'seat-staff', inviterId: 'staff', inviter: person('staff', 'Alex', true) }
const memberLink = { code: 'MEMBERCODE', seatId: 'seat-alex', inviterId: 'alex', inviter: person('alex', 'Alex') }
const mySeat = (over: Partial<NonNullable<typeof state.seat>> = {}) => ({ id: 'seat-me', profileId: 'me', status: 'reserved', invitedBy: null, reservedAt: '2027-01-05T00:00:00Z', notifyOkAt: null, ...over })

beforeEach(() => {
  Object.assign(state, { open: false, caller: null, user: null, seat: null, invite: null, reserve: { ok: true, created: true }, released: true })
  for (const list of Object.values(calls)) list.length = 0
})

describe('the page while reservations are closed', () => {
  it('does not exist for a signed-out visitor with no link', async () => {
    expect(await loadFifthSeatPage({ by: null })).toEqual({ access: 'closed' })
  })

  it('does not exist for a member, or for a visitor on a link from someone who is not staff', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    expect(await loadFifthSeatPage({ by: null })).toEqual({ access: 'closed' })
    state.caller = null
    state.invite = memberLink
    expect(await loadFifthSeatPage({ by: 'MEMBERCODE' })).toEqual({ access: 'closed' })
  })

  it('opens for staff', async () => {
    state.caller = { id: 'staff', webRole: 'admin' }
    const page = await loadFifthSeatPage({ by: null })
    expect(page).toMatchObject({ access: 'open', reservationsOpen: false, viewer: 'member', invite: null })
  })

  it('opens for a visitor on a staff member’s link, names who invited them, and keeps the link through join', async () => {
    state.invite = staffLink
    const page = await loadFifthSeatPage({ by: 'STAFFCODE' })
    expect(page).toMatchObject({
      access: 'open',
      viewer: 'visitor',
      inviteCode: 'STAFFCODE',
      inviter: { name: 'Alex', handle: 'alex', avatarUrl: null },
      linkOpened: true,
      joinHref: '/join?next=%2Ffifth-seat%3Fby%3DSTAFFCODE',
    })
  })

  it('opens for a person who already holds a seat, whose own link waits for opening day', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.seat = mySeat()
    const page = await loadFifthSeatPage({ by: null })
    expect(page).toMatchObject({ access: 'open', viewer: 'holder', invite: { url: 'https://example.test/fifth-seat?by=seat-me', live: false } })
  })

  it('still opens for a person who let their seat go, so the tap that let it go does not end on a 404', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.seat = mySeat({ status: 'released' })
    const page = await loadFifthSeatPage({ by: null })
    expect(page).toMatchObject({ access: 'open', reservationsOpen: false, viewer: 'member', seat: { status: 'released' }, invite: null, satNextTo: null })
  })

  it('treats a code that names no seat as no invitation', async () => {
    expect(await loadFifthSeatPage({ by: 'nonsense' })).toEqual({ access: 'closed' })
  })
})

describe('the page once reservations are open', () => {
  beforeEach(() => {
    state.open = true
  })

  it('answers everyone, and sends a visitor to join and back', async () => {
    const page = await loadFifthSeatPage({ by: null })
    expect(page).toMatchObject({ access: 'open', reservationsOpen: true, viewer: 'visitor', inviter: null, linkOpened: false, joinHref: '/join?next=%2Ffifth-seat' })
  })

  it('shows a holder the inviter their seat stores, not the link they opened later', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.seat = mySeat({ invitedBy: 'first' })
    state.invite = memberLink
    const page = await loadFifthSeatPage({ by: 'MEMBERCODE' })
    expect(page).toMatchObject({ viewer: 'holder', inviter: { name: 'Jordan' }, invite: { live: true } })
  })

  it('never names an inviter whose account is suspended', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.seat = mySeat({ invitedBy: 'gone' })
    const page = await loadFifthSeatPage({ by: null })
    expect(page).toMatchObject({ viewer: 'holder', inviter: null })
  })

  it('never counts a holder opening their own link as an invitation', async () => {
    state.caller = { id: 'alex', webRole: 'none' }
    state.seat = mySeat({ id: 'seat-alex', profileId: 'alex' })
    state.invite = memberLink
    const page = await loadFifthSeatPage({ by: 'MEMBERCODE' })
    expect(page).toMatchObject({ inviter: null, linkOpened: false })
  })

  it('carries no profile id and no email address in what the page receives', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.seat = mySeat({ invitedBy: 'alex' })
    const text = JSON.stringify(await loadFifthSeatPage({ by: null }))
    expect(text).not.toMatch(/"(id|profileId|invitedBy|email|isStaff|listed)"/)
  })
})

describe('the Reserve button', () => {
  it('sends a signed-out visitor to join with their link, and records the press', async () => {
    state.open = true
    state.invite = memberLink
    expect(await reserveForViewer({ by: 'MEMBERCODE' })).toEqual({ status: 'signed_out', joinHref: fifthSeatJoinHref('MEMBERCODE') })
    expect(calls.track).toEqual([['fifthseat.reserve_started', { signedIn: false, invited: true }, undefined]])
    expect(calls.reserve).toEqual([])
  })

  it('refuses while closed, exactly as the page does, and writes nothing', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    expect(await reserveForViewer({ by: null })).toEqual({ status: 'closed' })
    expect(calls.reserve).toEqual([])
    expect(calls.track).toEqual([])
  })

  it('saves a seat in one tap for a member on a staff link while closed, with that inviter', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.user = { email: 'robin@example.test' }
    state.invite = staffLink
    expect(await reserveForViewer({ by: 'STAFFCODE' })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'me', invitedBy: 'staff' }])
    expect(calls.track.map(([event]) => event)).toEqual(['fifthseat.reserve_started', 'fifthseat.reserved'])
    expect(calls.track[1]).toEqual(['fifthseat.reserved', { invited: true, again: false }, 'me'])
    expect(calls.email).toEqual([
      { profileId: 'me', to: 'robin@example.test', name: 'Robin', inviteUrl: 'https://example.test/fifth-seat?by=seat-me', inviteLive: false, inviterName: 'Alex' },
    ])
  })

  it('never stores a person as their own inviter', async () => {
    state.open = true
    state.caller = { id: 'alex', webRole: 'none' }
    state.invite = memberLink
    await reserveForViewer({ by: 'MEMBERCODE' })
    expect(calls.reserve).toEqual([{ profileId: 'alex', invitedBy: null }])
  })

  it('changes nothing and sends nothing when they already hold a seat', async () => {
    state.open = true
    state.caller = { id: 'me', webRole: 'none' }
    state.user = { email: 'robin@example.test' }
    state.seat = mySeat()
    expect(await reserveForViewer({ by: null })).toEqual({ status: 'reserved', created: false })
    expect(calls.reserve).toEqual([])
    expect(calls.email).toEqual([])
    expect(calls.track).toEqual([])
  })

  it('sends nothing when two taps race and the second finds the seat already made', async () => {
    state.open = true
    state.caller = { id: 'me', webRole: 'none' }
    state.user = { email: 'robin@example.test' }
    state.reserve = { ok: true, created: false }
    expect(await reserveForViewer({ by: null })).toEqual({ status: 'reserved', created: false })
    expect(calls.email).toEqual([])
    expect(calls.track.map(([event]) => event)).toEqual(['fifthseat.reserve_started'])
  })

  it('brings a released seat back with the inviter it already had, and says so in the event', async () => {
    state.open = true
    state.caller = { id: 'me', webRole: 'none' }
    state.user = { email: 'robin@example.test' }
    state.seat = mySeat({ status: 'released', invitedBy: 'first' })
    state.invite = memberLink
    expect(await reserveForViewer({ by: 'MEMBERCODE' })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'me', invitedBy: 'first' }])
    expect(calls.track[1]).toEqual(['fifthseat.reserved', { invited: true, again: true }, 'me'])
  })

  it('lets a person take back a seat they let go while reservations are closed, with no link', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.user = { email: 'robin@example.test' }
    state.seat = mySeat({ status: 'released', invitedBy: 'first' })
    expect(await reserveForViewer({ by: null })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'me', invitedBy: 'first' }])
    expect(calls.track[1]).toEqual(['fifthseat.reserved', { invited: true, again: true }, 'me'])
  })

  it('says so plainly when the seat cannot be saved, and sends nothing', async () => {
    state.open = true
    state.caller = { id: 'me', webRole: 'none' }
    state.reserve = { ok: false }
    expect(await reserveForViewer({ by: null })).toEqual({ status: 'unavailable' })
    expect(calls.email).toEqual([])
  })

  it('keeps the seat when there is no address to write to', async () => {
    state.open = true
    state.caller = { id: 'me', webRole: 'none' }
    expect(await reserveForViewer({ by: null })).toEqual({ status: 'reserved', created: true })
    expect(calls.email).toEqual([])
  })
})

describe('the count after a seat changes', () => {
  it('is read again once a seat is made, brought back or let go, so the person sees a number that includes them', async () => {
    state.open = true
    state.caller = { id: 'me', webRole: 'none' }
    await reserveForViewer({ by: null })
    expect(calls.forgotCount).toHaveLength(1)

    state.seat = mySeat({ status: 'released' })
    await reserveForViewer({ by: null })
    expect(calls.forgotCount).toHaveLength(2)

    await releaseForViewer()
    expect(calls.forgotCount).toHaveLength(3)
  })

  it('is left as it was when a press changed no seat', async () => {
    // Signed out, and closed for this person.
    await reserveForViewer({ by: null })
    state.caller = { id: 'me', webRole: 'none' }
    await reserveForViewer({ by: null })
    // They already hold a seat.
    state.open = true
    state.seat = mySeat()
    await reserveForViewer({ by: null })
    // The second tap of a race, and a seat that could not be saved.
    state.seat = null
    state.reserve = { ok: true, created: false }
    await reserveForViewer({ by: null })
    state.reserve = { ok: false }
    await reserveForViewer({ by: null })
    // Nothing to let go.
    state.released = false
    await releaseForViewer()
    expect(calls.forgotCount).toEqual([])
  })
})

describe('letting a seat go, and a link being opened', () => {
  it('lets go only for the signed-in holder, and records it once', async () => {
    expect(await releaseForViewer()).toEqual({ released: false })
    state.caller = { id: 'me', webRole: 'none' }
    expect(await releaseForViewer()).toEqual({ released: true })
    expect(calls.release).toEqual(['me'])
    expect(calls.track).toEqual([['fifthseat.released', {}, 'me']])
  })

  it('records nothing when there was no seat to let go', async () => {
    state.caller = { id: 'me', webRole: 'none' }
    state.released = false
    expect(await releaseForViewer()).toEqual({ released: false })
    expect(calls.track).toEqual([])
  })

  it('records an opened link with nothing but whether the opener was signed in', async () => {
    await recordInviteOpened({ viewerId: null })
    await recordInviteOpened({ viewerId: 'me' })
    expect(calls.track).toEqual([
      ['fifthseat.invite_opened', { signedIn: false }, null],
      ['fifthseat.invite_opened', { signedIn: true }, 'me'],
    ])
  })
})
