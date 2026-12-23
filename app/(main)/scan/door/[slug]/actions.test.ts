import { beforeEach, describe, expect, it, vi } from 'vitest'
import { admitAtDoor, scanTicketAtDoor, startDoorPayment } from './actions'

const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  door: vi.fn(),
  read: vi.fn(),
  mark: vi.fn(),
  checkout: vi.fn(),
  revalidate: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: mocks.profile }))
// Who holds the door is decided in lib/events/door-access.ts and proven in door-gate.test.ts.
vi.mock('@/lib/events/door-access', () => ({ doorAccess: mocks.door }))
vi.mock('@/lib/events/ticket-pass-store', () => ({
  loadTicketPass: mocks.read,
  markSeatAtDoor: mocks.mark,
  doorCounts: async () => ({ in: 1, total: 5 }),
}))
vi.mock('@/lib/billing/tickets', () => ({ createTicketCheckout: mocks.checkout }))
vi.mock('@/lib/qr/render', () => ({ renderQrSvg: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))

const token = 'r' + 'a'.repeat(32) + '.' + 'b'.repeat(22)
const pass = {
  token, seatId: 'seat', holderName: 'Lee', holder: { profileId: 'p' },
  event: { id: 'event', slug: 'real-slug', doorPriceCents: 0, isCancelled: false },
  seat: { kind: 'rsvp', status: 'going', approvalStatus: 'none', attendedAt: null, paidOnline: false, admits: 1 },
}
const scan = () => scanTicketAtDoor('event', 'client-slug', token)
const admit = () => admitAtDoor('event', 'client-slug', token)
const charge = () => startDoorPayment('event', token)

describe('multi-station ticket checks', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.profile.mockResolvedValue('host')
    mocks.door.mockResolvedValue('host')
    mocks.read.mockResolvedValue(pass)
    mocks.mark.mockResolvedValue(true)
  })

  it('keeps every entry point behind the manager gate', async () => {
    mocks.door.mockResolvedValue(null)
    for (const run of [scan, admit, charge]) expect(await run()).toMatchObject({ ok: false })
    expect(mocks.read).not.toHaveBeenCalled()
    expect(mocks.checkout).not.toHaveBeenCalled()
  })

  it('lets an accepted cohost run the door, and nobody whose invite is pending or gone', async () => {
    mocks.profile.mockResolvedValue('cohost')
    mocks.door.mockResolvedValue('cohost')
    expect(await scan()).toMatchObject({ ok: true, verdict: { kind: 'checked_in' } })
    expect(mocks.door).toHaveBeenCalledWith('event', 'cohost')
    expect(mocks.mark).toHaveBeenCalledWith('event', 'rsvp', 'seat', 'cohost')

    // The gate answers for an accepted row only, so a pending or declined invite is a no.
    mocks.mark.mockClear()
    mocks.door.mockResolvedValue(null)
    for (const run of [scan, admit, charge]) expect(await run()).toMatchObject({ ok: false })
    expect(mocks.mark).not.toHaveBeenCalled()
  })

  it('stops a cohost who is removed while the ticket is being read', async () => {
    mocks.profile.mockResolvedValue('cohost')
    mocks.door.mockResolvedValueOnce('cohost').mockResolvedValue(null)
    expect(await scan()).toEqual({ ok: false, error: 'forbidden' })
    expect(mocks.mark).not.toHaveBeenCalled()
  })

  it('blocks check-in and card collection on a cancelled event', async () => {
    mocks.read.mockResolvedValue({ ...pass, event: { ...pass.event, doorPriceCents: 1200, isCancelled: true } })
    for (const run of [scan, admit]) expect(await run()).toEqual({ ok: false, error: 'cancelled' })
    expect(await charge()).toMatchObject({ ok: false })
    expect(mocks.mark).not.toHaveBeenCalled()
    expect(mocks.checkout).not.toHaveBeenCalled()
  })

  it('shows success only after a confirmed write and refreshes the actual event', async () => {
    expect(await scan()).toMatchObject({ ok: true, verdict: { kind: 'checked_in' }, counts: { in: 1, total: 5 } })
    expect(mocks.mark).toHaveBeenCalledWith('event', 'rsvp', 'seat', 'host')
    expect(mocks.revalidate).toHaveBeenCalledWith('/events/real-slug/manage')
  })

  it('shows the original check-in time when another scanner wins', async () => {
    const at = '2026-12-20T19:20:00Z'
    mocks.mark.mockResolvedValue(false)
    mocks.read.mockResolvedValueOnce(pass).mockResolvedValueOnce({ ...pass, seat: { ...pass.seat, attendedAt: at } })
    expect(await scan()).toMatchObject({ ok: true, verdict: { kind: 'already_in', at } })
    expect(mocks.mark).toHaveBeenCalledTimes(1)
    expect(mocks.revalidate).not.toHaveBeenCalled()
  })

  it('does not tell a host to admit a guest if the mark failed', async () => {
    mocks.mark.mockResolvedValue(false)
    expect(await scan()).toEqual({ ok: false, error: 'unconfirmed' })
  })

  it('separates unpaid seats from an uncertain cash confirmation', async () => {
    mocks.read.mockResolvedValue({ ...pass, event: { ...pass.event, doorPriceCents: 1200 } })
    expect(await scan()).toMatchObject({ ok: true, verdict: { kind: 'owes', cents: 1200 } })
    expect(mocks.mark).not.toHaveBeenCalled()
    mocks.mark.mockResolvedValue(false)
    expect(await admit()).toEqual({ ok: false, error: 'unconfirmed' })
    expect(mocks.mark).toHaveBeenCalledTimes(1)
    expect(mocks.checkout).not.toHaveBeenCalled()
  })
})
