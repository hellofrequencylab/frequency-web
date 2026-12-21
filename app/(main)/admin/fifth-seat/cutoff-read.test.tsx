import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The block in each of its states, against the real rules (lib/fifth-seat/cutoff.ts). The record and the
// freeze action are stubbed, so these tests say what a staff member is shown and what is never read.

const DAY = '2027-01-31'

const state = vi.hoisted(() => ({
  saved: null as string | null,
  log: [] as Array<{ id: string; seatId: string; kind: string; actorProfileId: string | null; createdAt: string }>,
  /** What the first read of the log returns, when it should be older than the seats: a read made a moment too early. */
  firstLog: null as null | Array<{ id: string; seatId: string; kind: string; actorProfileId: string | null; createdAt: string }>,
  seats: [] as Array<Record<string, unknown>>,
  signInsRead: true,
  logFails: false,
}))
const calls = vi.hoisted(() => ({ log: 0, seats: 0, people: [] as string[][] }))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
vi.mock('./cutoff-actions', () => ({ freezeCutoffRead: async () => ({ ok: true, already: false }) }))
vi.mock('@/lib/fifth-seat/reservations', () => {
  const known: Record<string, string> = { 'profile-alex': 'Alex', 'profile-staff-jordan': 'Jordan' }
  return {
    loadSavedReads: async () => ({ value: state.saved, stamp: state.saved === null ? null : '2027-01-20T17:00:00+00:00' }),
    listSeatEvents: async () => {
      calls.log += 1
      if (state.logFails) throw new Error('fifth_seat_events read failed: down')
      return calls.log === 1 && state.firstLog ? state.firstLog : state.log
    },
    listClassedSeats: async () => {
      calls.seats += 1
      return { seats: state.seats, signInsRead: state.signInsRead }
    },
    // A person whose account is gone is simply absent, as in the real record.
    loadSeatPeople: async (ids: string[]) => {
      calls.people.push(ids)
      return new Map(
        ids
          .filter((id) => known[id])
          .map((id) => [id, { id, name: known[id], handle: known[id].toLowerCase(), avatarUrl: null, joinedAt: null, isStaff: false, listed: true, suspended: false }]),
      )
    },
    seatPersonCard: (person: { name: string; handle: string; avatarUrl: string | null }) => ({ name: person.name, handle: person.handle, avatarUrl: person.avatarUrl }),
  }
})

import { CutoffRead } from './cutoff-read'

const line = (who: string, kind: string, createdAt: string) => ({ id: `line-${who}-${kind}`, seatId: `seat-${who}`, kind, actorProfileId: `profile-${who}`, createdAt })
const seat = (who: string, over: Record<string, unknown> = {}) => ({
  id: `seat-${who}`,
  profileId: `profile-${who}`,
  status: 'reserved',
  invitedBy: null,
  reservedAt: '2027-01-10T18:00:00+00:00',
  notifyOkAt: null,
  personClass: 'real',
  ...over,
})
/** A read frozen on the morning of February 1, as the record keeps it. */
const frozen = (over: Record<string, unknown> = {}) => ({
  tally: { real: 7, staff: 2, test: 1, system: 0, unconfirmed: 3, unknown: 0 },
  inviters: [{ inviterId: 'profile-alex', seats: 4 }, { inviterId: 'profile-gone', seats: 1 }],
  noLink: 2,
  unlogged: 0,
  frozenAt: '2027-02-01T17:04:00.000Z',
  frozenBy: 'profile-staff-jordan',
  ...over,
})
const save = (reads: Record<string, unknown>) => {
  state.saved = JSON.stringify({ version: 1, reads })
}

const render = async (cutoff: string | null) => renderToStaticMarkup(await CutoffRead({ cutoff }))
/** What a person reads: the markup without its tags, and without the script React adds beside a form. */
const words = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
const FREEZE_BUTTON = 'Freeze this read'

beforeEach(() => {
  vi.useFakeTimers()
  // Ten in the morning in Pacific time on February 1: January 31 is over.
  vi.setSystemTime(new Date('2027-02-01T18:00:00Z'))
  Object.assign(state, { saved: null, firstLog: null, signInsRead: true, logFails: false })
  state.log = [
    line('sam', 'reserved', '2027-01-10T18:00:00+00:00'),
    line('casey', 'reserved', '2027-01-11T18:00:00+00:00'),
    line('robin', 'reserved', '2027-01-12T18:00:00+00:00'),
    line('devon', 'reserved', '2027-01-13T18:00:00+00:00'),
    line('quinn', 'reserved', '2027-01-14T18:00:00+00:00'),
  ]
  state.seats = [
    seat('sam', { invitedBy: 'profile-alex' }),
    seat('casey', { invitedBy: 'profile-gone' }),
    seat('robin'),
    seat('devon', { personClass: 'staff' }),
    seat('quinn', { personClass: 'unconfirmed' }),
  ]
  calls.log = 0
  calls.seats = 0
  calls.people.length = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('no cut-off chosen', () => {
  it('explains the read and offers one day to choose', async () => {
    const html = await render(null)
    const text = words(html)
    expect(html).toContain('<h2 id="fifth-seat-read"')
    expect(text).toContain('Read at a cut-off')
    expect(text).toContain(
      'Choose a day to count the Fifth Seat seats that held a place in line at the end of it, Pacific time. A reservation made after that day, or a seat let go after it, does not change the answer.',
    )
    expect(text).toContain('Only reservations by real people count.')
    expect(text).toContain('A frozen read is the answer for that day for good.')
    expect(html).toContain('action="/admin/fifth-seat#fifth-seat-read"')
    expect(html).toContain('method="get"')
    expect(html).toMatch(/<input[^>]*type="date"[^>]*name="cutoff"/)
    expect(text).toContain('Cut-off day')
    expect(text).toContain('Show the read')
    expect(text).toContain('No read has been frozen yet.')
    expect(text).not.toContain(FREEZE_BUTTON)
    expect(text).not.toContain('Reservations by real people')
  })

  it('reads no seats and no log until a day is chosen', async () => {
    await render(null)
    await render('')
    expect(calls.seats).toBe(0)
    expect(calls.log).toBe(0)
  })

  it('lists the days that are already frozen as links, newest first', async () => {
    save({ '2027-01-15': frozen(), [DAY]: frozen() })
    const html = await render(null)
    const newest = html.indexOf('href="/admin/fifth-seat?cutoff=2027-01-31#fifth-seat-read"')
    const older = html.indexOf('href="/admin/fifth-seat?cutoff=2027-01-15#fifth-seat-read"')
    expect(newest).toBeGreaterThan(-1)
    expect(older).toBeGreaterThan(newest)
    expect(words(html)).toContain('January 31, 2027 January 15, 2027')
    expect(words(html)).not.toContain('No read has been frozen yet.')
  })

  it('treats anything that is not a day as no cut-off chosen, and says so', async () => {
    for (const cutoff of ['soon', '2027-02-30', '2027-01-31T00:00:00Z']) {
      const text = words(await render(cutoff))
      expect(text).toContain('That cut-off is not a day this page can read. Choose a day below.')
      expect(text).not.toContain('Read at the end of')
    }
    expect(words(await render(''))).not.toContain('That cut-off is not a day')
    expect(calls.seats).toBe(0)
  })
})

describe('a frozen read exists for the day', () => {
  beforeEach(() => save({ [DAY]: frozen() }))

  it('shows the saved numbers and says it is frozen, when, by whom, and that it will not change', async () => {
    const text = words(await render(DAY))
    expect(text).toContain('Read at the end of January 31, 2027')
    expect(text).toContain('Frozen on February 1, 2027 at 9:04 AM, Pacific time, by Jordan.')
    expect(text).toContain('These are the numbers that were saved then. They will not change, whatever happens to an account afterwards.')
    expect(text).toContain('Reservations by real people 7 of 300')
    expect(text).toContain('The number that counts. 293 short of the line of 300.')
    expect(text).toContain('Staff 2 Our own team')
    expect(text).toContain('Test accounts 1 ')
    expect(text).toContain('Unconfirmed 3 ')
    expect(text).toContain('Alex @alex 4')
    expect(text).toContain('Account removed 1')
    expect(text).toContain('No link 2')
  })

  it('never computes it again: the log and the seats are not read', async () => {
    // The live seats would give a different answer (three real people, not seven).
    const text = words(await render(DAY))
    expect(calls.log).toBe(0)
    expect(calls.seats).toBe(0)
    expect(text).toContain('7 of 300')
    expect(text).not.toContain('3 of 300')
  })

  it('never offers to freeze it again', async () => {
    const html = await render(DAY)
    expect(words(html)).not.toContain(FREEZE_BUTTON)
    expect(words(html)).not.toContain('Not frozen yet')
    // The only form left on the block is the one that chooses a day.
    expect(html.match(/<form/g)).toHaveLength(1)
    expect(html.match(/type="submit"/g)).toHaveLength(1)
  })

  it('still reads plainly when the staff member who froze it is gone', async () => {
    save({ [DAY]: frozen({ frozenBy: 'profile-staff-gone' }) })
    expect(words(await render(DAY))).toContain('Pacific time, by an account that has since been removed.')
  })

  it('says how many seats the frozen read left out for having no line in the log', async () => {
    save({ [DAY]: frozen({ unlogged: 1 }) })
    expect(words(await render(DAY))).toContain('When this read was frozen, 1 Fifth Seat seat had no line in the log and was left out.')
    save({ [DAY]: frozen({ unlogged: 2 }) })
    expect(words(await render(DAY))).toContain('When this read was frozen, 2 Fifth Seat seats had no line in the log and were left out.')
  })

  it('says the line is met once the real number reaches it', async () => {
    save({ [DAY]: frozen({ tally: { real: 300, staff: 0, test: 0, system: 0, unconfirmed: 0, unknown: 0 }, inviters: [], noLink: 300 }) })
    const text = words(await render(DAY))
    expect(text).toContain('300 of 300')
    expect(text).toContain('The number that counts. The line of 300 is met.')
  })
})

describe('no frozen read, and the day has ended', () => {
  it('computes the read, marks it not frozen yet, and offers the one button', async () => {
    const html = await render(DAY)
    const text = words(html)
    expect(calls.seats).toBe(1)
    expect(calls.log).toBe(1)
    expect(text).toContain('Read at the end of January 31, 2027')
    expect(text).toContain("Not frozen yet: these numbers can still move if an account's standing changes.")
    expect(text).toContain('Freezing keeps these numbers as the answer for this day. It cannot be undone.')
    expect(text).toContain(FREEZE_BUTTON)
    expect(text).toContain('Reservations by real people 3 of 300')
    expect(text).toContain('Staff 1 Our own team')
    expect(text).toContain('Unconfirmed 1 ')
    expect(text).toContain('Alex @alex 1')
    expect(text).toContain('Account removed 1')
    expect(text).toContain('No link 1')
    expect(text).not.toContain('Frozen on')
  })

  it('sends the cut-off day with the button and nothing else', async () => {
    const html = await render(DAY)
    expect(html.match(/<form/g)).toHaveLength(2)
    const freezeForm = html.slice(html.lastIndexOf('<form'), html.lastIndexOf('</form>'))
    expect(freezeForm).toContain(FREEZE_BUTTON)
    const fields = freezeForm.match(/<input[^>]*>/g) ?? []
    expect(fields).toHaveLength(1)
    expect(fields[0]).toContain('type="hidden"')
    expect(fields[0]).toContain('name="cutoff"')
    expect(fields[0]).toContain(`value="${DAY}"`)
  })

  it('shows every class beside the number, and an empty list when nobody real held a seat', async () => {
    state.seats = [seat('sam', { personClass: 'test' }), seat('casey', { personClass: 'system' }), seat('robin', { personClass: null })]
    const text = words(await render(DAY))
    expect(text).toContain('Reservations by real people 0 of 300')
    expect(text).toContain('Shown beside the number, never added to it:')
    expect(text).toContain('Test accounts 1 Our own addresses and test addresses')
    expect(text).toContain('System accounts 1 Not a person')
    expect(text).toContain('Unknown 1 No class on record')
    expect(text).toContain('No real reservations at this cut-off')
    expect(text).not.toContain('No link')
  })

  it('warns when a seat has no line in the log, after reading the log a second time to be sure', async () => {
    state.seats = [...state.seats, seat('nolines')]
    const text = words(await render(DAY))
    expect(calls.log).toBe(2)
    expect(text).toContain('1 Fifth Seat seat has no line in the log')
    expect(text).toContain(
      'The log is what says when a seat held a place, so a seat without a line is left out of this read. That should never happen. Look into it before this read is frozen.',
    )
    expect(text).toContain('Reservations by real people 3 of 300')
  })
})

describe('the day has not ended', () => {
  beforeEach(() => vi.setSystemTime(new Date('2027-02-01T07:00:00Z')))

  it('shows the count so far, marked not final, with no button', async () => {
    const text = words(await render(DAY))
    expect(text).toContain('Not final')
    expect(text).toContain('Not final: this day has not ended in Pacific time, so this is the count so far. It can be frozen once the day is over.')
    expect(text).toContain('Reservations by real people 3 of 300')
    expect(text).not.toContain(FREEZE_BUTTON)
    expect(text).not.toContain('Not frozen yet')
    expect(text).not.toContain('It cannot be undone.')
  })

  it('does not call it a gap when a seat is reserved while the read is being made', async () => {
    // The log was read a moment before this seat existed; the seats were read a moment after.
    state.firstLog = [...state.log]
    state.log = [...state.log, line('late', 'reserved', '2027-02-01T06:59:59+00:00')]
    state.seats = [...state.seats, seat('late', { reservedAt: '2027-02-01T06:59:59+00:00' })]
    const text = words(await render(DAY))
    expect(calls.log).toBe(2)
    expect(text).not.toContain('no line in the log')
    expect(text).toContain('Reservations by real people 4 of 300')
  })
})

describe('when the read cannot be trusted or cannot be made', () => {
  it('warns that test and unconfirmed accounts may be counted as real, and offers no freeze', async () => {
    state.signInsRead = false
    const text = words(await render(DAY))
    expect(text).toContain('The sign-in records could not be read')
    expect(text).toContain('Test and unconfirmed accounts may be counted as real in the number below. A read in this state cannot be frozen.')
    expect(text).toContain('Not frozen yet')
    expect(text).not.toContain(FREEZE_BUTTON)
  })

  it('offers no freeze on top of saved text it could not read', async () => {
    state.saved = '{"version":2,"reads":{}}'
    const text = words(await render(DAY))
    expect(text).toContain('Some saved reads could not be read')
    expect(text).toContain('Nothing new can be frozen until that is fixed, so that nothing saved is written over.')
    expect(text).toContain('Reservations by real people 3 of 300')
    expect(text).not.toContain(FREEZE_BUTTON)
  })

  it('shows one plain line, and no number, when the log cannot be read', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    state.logFails = true
    const text = words(await render(DAY))
    expect(text).toContain('The read at a cut-off is not available right now')
    expect(text).toContain('Something could not be read, so no number is shown rather than a wrong one.')
    expect(text).not.toContain('of 300')
    expect(text).not.toContain(FREEZE_BUTTON)
    expect(text).toContain('Show the read')
    expect(logged).toHaveBeenCalledWith('[fifth-seat] the read at a cut-off could not be made', 'fifth_seat_events read failed: down')
  })
})

describe('what never reaches the page', () => {
  it('shows names, never a profile id or an address, and keeps the house voice', async () => {
    const pages = [await render(null), await render(DAY)]
    save({ [DAY]: frozen() })
    pages.push(await render(DAY), await render(null))
    vi.setSystemTime(new Date('2027-02-01T07:00:00Z'))
    pages.push(await render('2027-02-01'))
    for (const html of pages) {
      expect(html).not.toContain('profile-')
      expect(html).not.toContain('seat-sam')
      expect(html).not.toContain('example.test')
      const text = words(html)
      expect(text).not.toMatch(/[\u2013\u2014]/)
      expect(text).not.toContain('!')
    }
  })
})
