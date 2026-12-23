import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpaceMemberStatus, SpaceRole } from '@/lib/spaces/membership-core'
import { signDoorShift } from '@/lib/events/door-shift'
import { admitAtDoor, scanTicketAtDoor, settleDoorReview, startDoorPayment, syncDoorScans } from './actions'

// WHO MAY RUN THE DOOR (decision 1A). Only the event's host, an accepted cohost of this event, and
// Space staff who hold the Events feature on the event's own Space. A Space "editor" flag alone opens
// nothing. Mocked: the tables are small in-memory rows behind a fake admin client; the gate, the cohost
// read and the Space function rules are the real code. Every name here is invented.

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const STUDIO = id(100) // Sample Studio: Events asks for a moderator
const WEST = id(101) // Sample Studio West: a second Space with its own team
const OPEN_STUDIO = id(1) // an event of Sample Studio
const LATE_CLASS = id(2) // another event of Sample Studio
const WEST_FAIR = id(3) // an event of Sample Studio West
const POTLUCK = id(4) // a personal event, under no Space
const HOST = id(10)
const EDITOR = id(11)
const STAFF = id(12)
const COHOST = id(13)
const OWNER = id(14)
const WEST_STAFF = id(15)
const STRANGER = id(16)

type Seat = { role: SpaceRole; status: SpaceMemberStatus }
type SpaceRow = { id: string; ownerProfileId: string | null; status: string; featureRoles: unknown; entitlements: unknown }
const db = vi.hoisted(() => ({
  me: null as string | null,
  events: [] as { id: string; host_id: string | null; space_id: string | null; host_space_id?: string | null }[],
  cohosts: [] as { id: string; event_id: string; profile_id: string; status: string }[],
  spaces: new Map<string, unknown>(),
  seats: new Map<string, unknown>(),
  read: vi.fn(),
  mark: vi.fn(),
  record: vi.fn(),
  resolve: vi.fn(),
  checkout: vi.fn(),
}))
const seat = (spaceId: string, profileId: string, value: Seat | null) =>
  value ? db.seats.set(spaceId + '/' + profileId, value) : db.seats.delete(spaceId + '/' + profileId)

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => db.me }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const filters: [string, unknown][] = []
      const rows = (): Record<string, unknown>[] => (table === 'events' ? db.events : table === 'event_cohosts' ? db.cohosts : [])
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push([column, value]), query),
        maybeSingle: async () => ({ data: rows().find((row) => filters.every(([c, v]) => row[c] === v)) ?? null, error: null }),
      }
      return query
    },
  }),
}))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'community-root', getSpaceById: async (spaceId: string) => db.spaces.get(spaceId) ?? null }))
vi.mock('@/lib/spaces/membership', async () => ({
  ...(await import('@/lib/spaces/membership-core')),
  // A request may still hold an older answer. The gate must not read it.
  getSpaceMembership: async () => ({ role: 'admin', status: 'active' }),
  readSpaceMembershipFresh: async (spaceId: string, profileId: string) => db.seats.get(spaceId + '/' + profileId) ?? null,
}))
// What the shared capability answers today for a Space event: yes to anyone who may edit the Space
// profile, which is an editor or above. The door must not ask it.
vi.mock('@/lib/core/load-capabilities', () => ({
  getEventCapabilities: async (eventId: string) => {
    const ev = db.events.find((e) => e.id === eventId)
    const mine = ev?.space_id ? (db.seats.get(ev.space_id + '/' + db.me) as Seat | undefined) : undefined
    const editsSpace = !!mine && mine.status === 'active' && mine.role !== 'viewer'
    return new Set(ev && (ev.host_id === db.me || editsSpace) ? ['event.editSettings'] : [])
  },
}))
vi.mock('@/lib/events/ticket-pass-store', () => ({
  loadTicketPass: db.read,
  markSeatAtDoor: db.mark,
  doorCounts: async () => ({ in: 1, total: 5 }),
  recordOfflineScan: db.record,
  resolveDoorReview: db.resolve,
}))
vi.mock('@/lib/billing/tickets', () => ({ createTicketCheckout: db.checkout }))
vi.mock('@/lib/qr/render', () => ({ renderQrSvg: vi.fn(async () => '<svg/>') }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const token = 't' + 'a'.repeat(32) + '.' + 'b'.repeat(22)
const passFor = (eventId: string) => ({
  token, seatId: id(9), holderName: 'Local Member', holder: { profileId: null, guestEmail: 'local-member@example.test' },
  event: { id: eventId, slug: 'open-studio', title: 'Open Studio', doorPriceCents: 0, isCancelled: false, generalTierId: null },
  seat: { kind: 'ticket', status: 'succeeded', approvalStatus: null, refunded: false, attendedAt: null, paidOnline: true, admits: 1 },
})
const space = (spaceId: string, owner: string | null, over: Partial<SpaceRow> = {}): SpaceRow =>
  ({ id: spaceId, ownerProfileId: owner, status: 'active', featureRoles: { events: 'moderator' }, entitlements: {}, ...over })

const scan = (as: string | null, eventId = OPEN_STUDIO) => {
  db.me = as
  db.read.mockResolvedValue(passFor(eventId))
  return scanTicketAtDoor(eventId, 'open-studio', token)
}
const admitted = { ok: true, verdict: { kind: 'checked_in' } }
const refused = { ok: false, error: 'forbidden' }

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('TICKET_PASS_SECRET', 'test-only')
  db.mark.mockResolvedValue(true)
  db.record.mockResolvedValue({ outcome: 'admitted', reason: null, at: new Date().toISOString() })
  db.events = [
    { id: OPEN_STUDIO, host_id: HOST, space_id: STUDIO },
    { id: LATE_CLASS, host_id: HOST, space_id: STUDIO },
    { id: WEST_FAIR, host_id: OWNER, space_id: WEST },
    { id: POTLUCK, host_id: HOST, space_id: null },
  ]
  db.cohosts = [{ id: id(50), event_id: OPEN_STUDIO, profile_id: COHOST, status: 'accepted' }]
  db.spaces = new Map<string, unknown>([[STUDIO, space(STUDIO, OWNER)], [WEST, space(WEST, id(99))]])
  db.seats.clear()
  seat(STUDIO, EDITOR, { role: 'editor', status: 'active' })
  seat(STUDIO, STAFF, { role: 'moderator', status: 'active' })
  seat(WEST, WEST_STAFF, { role: 'admin', status: 'active' })
})

describe('who may scan and admit at the door', () => {
  it('refuses a Space editor who does not hold Events, on every door action', async () => {
    expect(await scan(EDITOR)).toEqual(refused)
    expect(await admitAtDoor(OPEN_STUDIO, 'open-studio', token)).toEqual(refused)
    expect(await startDoorPayment(OPEN_STUDIO, token)).toMatchObject({ ok: false })
    expect(await settleDoorReview(OPEN_STUDIO, 'open-studio', id(60), true)).toEqual(refused)
    expect(await syncDoorScans(OPEN_STUDIO, signDoorShift(OPEN_STUDIO, EDITOR), [{ id: id(61), token, scannedAt: new Date().toISOString() }]))
      .toMatchObject({ ok: true, scans: [{ id: id(61), outcome: 'admitted' }], counts: null })
    // The offline scan is kept for a manager with the revoked reason; it admits nobody by itself.
    expect(db.record).toHaveBeenCalledWith(expect.objectContaining({ hold: 'shift_revoked' }))
    expect(db.mark).not.toHaveBeenCalled()
    expect(db.resolve).not.toHaveBeenCalled()
    expect(db.checkout).not.toHaveBeenCalled()
  })

  it('admits for the host, under a Space or not', async () => {
    expect(await scan(HOST)).toMatchObject(admitted)
    expect(await scan(HOST, POTLUCK)).toMatchObject(admitted)
    expect(db.mark).toHaveBeenLastCalledWith(POTLUCK, 'ticket', id(9), HOST)
  })

  it('uses the actual hosting Space and never grants a personal event to the root tenant', async () => {
    const event = db.events.find((r) => r.id === OPEN_STUDIO)!
    event.host_space_id = WEST
    expect(await scan(STAFF)).toEqual(refused)
    event.host_space_id = null
    event.space_id = 'community-root'
    db.spaces.set('community-root', space('community-root', STAFF))
    expect(await scan(STAFF)).toEqual(refused)
    expect(db.mark).not.toHaveBeenCalled()
  })

  it('admits for an accepted cohost of this event', async () => {
    expect(await scan(COHOST)).toMatchObject(admitted)
    expect(db.mark).toHaveBeenCalledWith(OPEN_STUDIO, 'ticket', id(9), COHOST)
  })

  it.each(['invited', 'declined'])('refuses a cohost whose invite is %s', async (status) => {
    db.cohosts[0].status = status
    expect(await scan(COHOST)).toEqual(refused)
    expect(db.mark).not.toHaveBeenCalled()
  })

  it('refuses a removed cohost, and a cohost of another event', async () => {
    expect(await scan(COHOST, LATE_CLASS)).toEqual(refused)
    expect(await scan(COHOST, WEST_FAIR)).toEqual(refused)
    db.cohosts = []
    expect(await scan(COHOST)).toEqual(refused)
    expect(db.mark).not.toHaveBeenCalled()
  })

  it('admits for Space staff who hold Events, and for the Space owner', async () => {
    expect(await scan(STAFF)).toMatchObject(admitted)
    expect(await scan(OWNER)).toMatchObject(admitted)
    // With Events left at its usual level an editor holds it, so that editor is Events staff.
    db.spaces.set(STUDIO, space(STUDIO, OWNER, { featureRoles: {} }))
    expect(await scan(EDITOR)).toMatchObject(admitted)
  })

  it('refuses Space staff who do not hold Events', async () => {
    seat(STUDIO, STAFF, { role: 'viewer', status: 'active' })
    expect(await scan(STAFF)).toEqual(refused)
    seat(STUDIO, STAFF, { role: 'admin', status: 'suspended' })
    expect(await scan(STAFF)).toEqual(refused)
    seat(STUDIO, STAFF, { role: 'admin', status: 'invited' })
    expect(await scan(STAFF)).toEqual(refused)
    // Events switched off for the Space: no seat holds it, not even the owner's.
    seat(STUDIO, STAFF, { role: 'admin', status: 'active' })
    db.spaces.set(STUDIO, space(STUDIO, OWNER, { entitlements: { events: false } }))
    expect(await scan(STAFF)).toEqual(refused)
    expect(await scan(OWNER)).toEqual(refused)
    // A Space that is not active has no working team.
    db.spaces.set(STUDIO, space(STUDIO, OWNER, { status: 'suspended' }))
    expect(await scan(STAFF)).toEqual(refused)
    db.spaces.delete(STUDIO)
    expect(await scan(STAFF)).toEqual(refused)
    expect(db.mark).not.toHaveBeenCalled()
  })

  it('refuses a role that was revoked, on the retry and in the middle of a scan', async () => {
    expect(await scan(STAFF)).toMatchObject(admitted)
    seat(STUDIO, STAFF, null)
    db.mark.mockClear()
    expect(await scan(STAFF)).toEqual(refused)
    expect(await admitAtDoor(OPEN_STUDIO, 'open-studio', token)).toEqual(refused)
    expect(db.mark).not.toHaveBeenCalled()

    // Lowered while the ticket is being read: the check right before the write sees it.
    seat(STUDIO, STAFF, { role: 'moderator', status: 'active' })
    db.me = STAFF
    db.read.mockImplementation(async () => {
      seat(STUDIO, STAFF, { role: 'editor', status: 'active' })
      return passFor(OPEN_STUDIO)
    })
    expect(await scanTicketAtDoor(OPEN_STUDIO, 'open-studio', token)).toEqual(refused)
    expect(db.mark).not.toHaveBeenCalled()
  })

  it('keeps each Space to its own team', async () => {
    expect(await scan(WEST_STAFF)).toEqual(refused)
    expect(await scan(STAFF, WEST_FAIR)).toEqual(refused)
    expect(await scan(OWNER, LATE_CLASS)).toMatchObject(admitted)
    db.mark.mockClear()
    // A ticket of the other Space's event is never admitted through this event's door.
    db.me = STAFF
    db.read.mockResolvedValue(passFor(WEST_FAIR))
    expect(await scanTicketAtDoor(OPEN_STUDIO, 'open-studio', token)).toMatchObject({ ok: false, error: 'other_event' })
    expect(db.mark).not.toHaveBeenCalled()
  })

  it('refuses everyone else: signed out, a stranger, staff of a Space on a personal event, an unknown event', async () => {
    expect(await scan(null)).toEqual(refused)
    expect(await scan(STRANGER)).toEqual(refused)
    expect(await scan(STAFF, POTLUCK)).toEqual(refused)
    expect(await scan(HOST, id(77))).toEqual(refused)
    expect(db.mark).not.toHaveBeenCalled()
  })
})
