import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PersonClass } from '@/lib/metrics/core'
import { RESERVE_TEST_TARGET as LINE } from '@/lib/fifth-seat/core'
import type { ClassedSeat, SeatEventCount, SeatPerson } from '@/lib/fifth-seat/reservations'

// The page with its reads, its gate and the template stubbed, and the real tally and the real kit parts.
// It proves what a staff member reads: the one number, what is shown beside it, and what is never printed.
const m = vi.hoisted(() => ({ gate: vi.fn(), seats: vi.fn(), events: vi.fn(), people: vi.fn(), open: vi.fn() }))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: m.gate }))
vi.mock('@/lib/fifth-seat/reservations', () => ({ listClassedSeats: m.seats, countSeatEvents: m.events, loadSeatPeople: m.people }))
vi.mock('@/lib/fifth-seat/switch', () => ({ fifthSeatReserveOpen: m.open }))
vi.mock('@/components/templates', () => ({
  AdminTemplate: ({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: React.ReactNode }) => (
    <main>
      <p>{eyebrow}</p>
      <h1>{title}</h1>
      <p>{description}</p>
      {children}
    </main>
  ),
}))
vi.mock('./cutoff-read', () => ({ CutoffRead: ({ cutoff }: { cutoff: string | null }) => <div>{cutoff === null ? 'cutoff:none' : `cutoff:${cutoff}`}</div> }))
import Page from './page'

const NOON = '2026-12-01T20:00:00Z'

/** One seat. Every holder is an invented person: `seat('alex', 'real')` is profile-alex holding seat-alex. */
function seat(holder: string, personClass: PersonClass | null, over: Partial<ClassedSeat> = {}): ClassedSeat {
  return { id: `seat-${holder}`, profileId: `profile-${holder}`, status: 'reserved', invitedBy: null, reservedAt: NOON, notifyOkAt: null, personClass, ...over }
}
const cameOn = (holder: string) => ({ invitedBy: `profile-${holder}` })

/** A person as the spine returns one, plus an address it never returns: if one ever arrives, the page must not print it. */
function person(holder: string, name: string): SeatPerson & { email: string } {
  return { id: `profile-${holder}`, name, handle: holder, avatarUrl: null, joinedAt: NOON, isStaff: false, listed: true, suspended: false, email: `${holder}@example.test` }
}
const PEOPLE = new Map([person('alex', 'Alex'), person('jordan', 'Jordan'), person('sam', 'Sam'), person('riley', 'Riley')].map((p) => [p.id, p]))

/** The words a person reads, with the tags taken out, so a sentence can be matched whole. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()

const render = async (query: { cutoff?: string | string[] } = {}) => renderToStaticMarkup(await Page({ searchParams: Promise.resolve(query) }))
const has = (seats: ClassedSeat[], signInsRead = true) => m.seats.mockResolvedValue({ seats, signInsRead })

beforeEach(() => {
  vi.clearAllMocks()
  // Two days after the fixtures reserve, at noon in Pacific time.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-03T20:00:00Z'))
  m.gate.mockResolvedValue({ id: 'profile-staff', webRole: 'admin' })
  m.open.mockReturnValue(false)
  m.events.mockResolvedValue(new Map<string, SeatEventCount>())
  m.people.mockImplementation(async (ids: readonly string[]) => new Map(ids.flatMap((id) => (PEOPLE.has(id) ? [[id, PEOPLE.get(id)!] as const] : []))))
  has([seat('alex', 'real'), seat('jordan', 'staff'), seat('sam', 'test'), seat('riley', 'unconfirmed')])
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the number that counts', () => {
  it('shows a count of 1 for one real, one staff, one test and one unconfirmed reservation', async () => {
    const html = await render()
    const text = words(html)
    expect(text).toContain(`Reservations by real people 1 of ${LINE} 0%`)
    expect(text).toContain(`${LINE - 1} more to reach ${LINE}.`)
    expect(html).toMatch(new RegExp(`role="progressbar"[^>]*aria-valuemax="${LINE}"[^>]*aria-valuenow="1"`))
    // The other three are shown beside it, each under its own name, and the sum is said apart.
    expect(text).toContain('Staff 1 People on the team')
    expect(text).toContain('Test 1 Our own test addresses')
    expect(text).toContain('System 0 Accounts the platform runs')
    expect(text).toContain('Unconfirmed 1 Never confirmed an email')
    expect(text).toContain('Unknown 0 No class on record')
    expect(text).toContain('With the 1 counted above, that makes 4 holding a place in all.')
  })

  it('says the line is reached once it is', async () => {
    has(Array.from({ length: LINE }, (_, i) => seat(`guest-${i}`, 'real')))
    const text = words(await render())
    expect(text).toContain(`Reservations by real people ${LINE} of ${LINE} 100%`)
    expect(text).toContain(`${LINE} reached.`)
  })

  it('warns beside the number when the sign-in records could not be read, and only then', async () => {
    expect(words(await render())).not.toContain('The sign-in records could not be read')
    has([seat('alex', 'real')], false)
    expect(words(await render())).toContain(
      'The sign-in records could not be read just now. Until they can, test accounts and accounts that never confirmed an email may be counted here as real.',
    )
  })

  it('keeps the tally and seats visible without reporting zero activity when the aggregate is missing', async () => {
    m.events.mockResolvedValue(null)
    const text = words(await render())
    expect(text).toContain(`Reservations by real people 1 of ${LINE}`)
    expect(text).toContain('Fifth Seat seats')
    expect(text).toContain('Activity counts are unavailable')
    expect(text).not.toContain('Presses of Reserve')
    expect(text).not.toContain('People who reserved')
  })

  it('lets a failed read throw to the error page rather than show a zero', async () => {
    m.seats.mockRejectedValue(new Error('fifth_seats read failed: no answer'))
    await expect(render()).rejects.toThrow('fifth_seats read failed')
    has([seat('alex', 'real')])
    m.events.mockRejectedValue(new Error('engagement_event_counts failed: no answer'))
    await expect(render()).rejects.toThrow('engagement_event_counts failed')
  })
})

describe('who may open it', () => {
  it('asks for Site Admin before it reads anything, and reads nothing when the gate refuses', async () => {
    await render()
    expect(m.gate).toHaveBeenCalledExactlyOnceWith('admin')
    expect(m.gate.mock.invocationCallOrder[0]).toBeLessThan(m.seats.mock.invocationCallOrder[0])
    expect(m.gate.mock.invocationCallOrder[0]).toBeLessThan(m.events.mock.invocationCallOrder[0])

    vi.clearAllMocks()
    m.gate.mockRejectedValue(new Error('redirect'))
    await expect(render()).rejects.toThrow('redirect')
    expect(m.seats).not.toHaveBeenCalled()
    expect(m.events).not.toHaveBeenCalled()
    expect(m.people).not.toHaveBeenCalled()
  })
})

describe('what the page shows', () => {
  it('says whether reservations are open and where the gate is written', async () => {
    const closed = words(await render())
    expect(closed).toContain('Closed Reservations are closed. The Fifth Seat page opens only for staff, for a person a staff member invited and for a person who already holds a reservation.')
    expect(closed).toContain('The gate for this switch is written in docs/RUNBOOKS.md, under "Fifth Seat reservations".')
    m.open.mockReturnValue(true)
    expect(words(await render())).toContain('Open Reservations are open. Anyone can open the Fifth Seat page and reserve.')
  })

  it('keeps its parts in order, with the read at a cut-off last', async () => {
    const text = words(await render())
    const order = [
      'Reservations are closed.',
      'Reservations by real people',
      'Shown beside, never counted',
      'By day',
      'By inviter',
      'Started and finished, last 30 days',
      'Fifth Seat seats Newest first',
      'cutoff:none',
    ].map((part) => text.indexOf(part))
    expect(order.every((at) => at >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(text.endsWith('cutoff:none')).toBe(true)
  })

  it('lists each Pacific day since the first reservation, a quiet day as a zero', async () => {
    expect(words(await render())).toContain(
      'Day Reservations Total so far Tue, Dec 1, 2026 1 1 Wed, Dec 2, 2026 0 1 Thu, Dec 3, 2026 0 1 Each day counts the reservations made that day by real people that still hold a place. Days are in Pacific time. Every day since the first reservation is listed, so a quiet day shows a zero.',
    )
  })

  it('counts by whose link only real people who hold a place, names a missing person as removed, and shows what was let go', async () => {
    has([
      seat('alex', 'real'),
      seat('jordan', 'real', cameOn('alex')),
      seat('sam', 'staff', cameOn('alex')),
      // Came on the link of a profile that is gone, then let the seat go.
      seat('riley', 'real', { ...cameOn('gone'), status: 'released' }),
    ])
    const text = words(await render())
    expect(text).toContain('Whose link Reservations Alex @alex 1 No link 1 All 2')
    expect(text).toContain('1 person has had someone reserve through their link. The middle value among them is 1.')
    expect(text).toContain('Let go 1 1 of them by real people')
    expect(text).toContain('Riley @riley Dec 1, 2026, 12:00 PM Account removed Real Let go')
    expect(text).toContain('Sam @sam Dec 1, 2026, 12:00 PM Alex @alex Staff Reserved')
    expect(text).toContain('Alex @alex Dec 1, 2026, 12:00 PM No link Real Reserved')
  })

  it('names people for staff and never prints an address', async () => {
    const html = await render()
    expect(m.people).toHaveBeenCalledOnce()
    expect(new Set(m.people.mock.calls[0][0] as string[])).toEqual(new Set(['profile-alex', 'profile-jordan', 'profile-sam', 'profile-riley']))
    expect(words(html)).toContain('Jordan @jordan')
    expect(html).not.toContain('example.test')
  })

  it('shows presses of Reserve, people who pressed and people who reserved over the last 30 days', async () => {
    m.events.mockResolvedValue(
      new Map<string, SeatEventCount>([
        ['fifthseat.reserve_started', { events: 12, people: 7 }],
        ['fifthseat.reserved', { events: 6, people: 5 }],
      ]),
    )
    const text = words(await render())
    expect(m.events).toHaveBeenCalledExactlyOnceWith(30)
    expect(text).toContain('Presses of Reserve 12 Recorded presses, by people who were signed in')
    expect(text).toContain('Signed-in people who pressed 7 Each person once')
    expect(text).toContain('People who reserved 5 6 reservations saved')
    // The page must not promise a count it cannot make: a signed-out visitor's Reserve is a link, never a recorded press.
    expect(text).toContain('For a signed-out visitor, Reserve is a plain link into joining, and that tap is not recorded.')
    expect(text).toContain('they cannot show how many visitors left before joining')
    expect(text).not.toContain('signed in or not')
  })

  it('stops the list at 100 seats, newest first, and says how many are not shown', async () => {
    const minute = (i: number) => new Date(Date.parse(NOON) + i * 60_000).toISOString()
    has(Array.from({ length: 105 }, (_, i) => seat(`guest-${i}`, 'real', { reservedAt: minute(i) })))
    const text = words(await render())
    expect(text).toContain('Newest first, whatever the status. The list stops at 100. 5 older Fifth Seat seats are not shown.')
    const asked = m.people.mock.calls[0][0] as string[]
    expect(asked).toHaveLength(100)
    expect(asked[0]).toBe('profile-guest-104')
    expect(asked).not.toContain('profile-guest-4')

    has(Array.from({ length: 101 }, (_, i) => seat(`guest-${i}`, 'real', { reservedAt: minute(i) })))
    expect(words(await render())).toContain('1 older Fifth Seat seat is not shown.')
  })

  it('has an empty state for no seats, and still shows the number, the presses and the read at a cut-off', async () => {
    has([])
    const text = words(await render())
    expect(text).toContain(`Reservations by real people 0 of ${LINE} 0%`)
    expect(text).toContain('No Fifth Seat seats yet When someone reserves, the count, the days, the links and the list show up here.')
    expect(text).not.toContain('By day')
    expect(text).not.toContain('Shown beside, never counted')
    expect(text).toContain('Started and finished, last 30 days')
    expect(text.endsWith('cutoff:none')).toBe(true)
  })

  it('says so when seats exist and none is held by a real person', async () => {
    has([seat('jordan', 'staff')])
    const text = words(await render())
    expect(text).toContain('By day No reservations by real people yet.')
    expect(text).toContain('By inviter No reservations by real people yet.')
  })

  it('hands the cut-off from the address to the read at a cut-off, untouched', async () => {
    expect(words(await render({ cutoff: '2027-01-31' }))).toContain('cutoff:2027-01-31')
    expect(words(await render({ cutoff: 'not a date' }))).toContain('cutoff:not a date')
    expect(words(await render({ cutoff: ['2027-01-31', '2027-02-28'] }))).toContain('cutoff:2027-01-31')
    expect(words(await render())).toContain('cutoff:none')
  })
})
