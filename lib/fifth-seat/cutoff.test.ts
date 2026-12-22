import { describe, expect, it } from 'vitest'
import type { PersonClass } from '@/lib/metrics/core'
import {
  dayHasEnded,
  freezeRead,
  freezeRefusal,
  parseCutoffDay,
  parseSavedReads,
  readAtCutoff,
  seatsHeldAt,
  serializeSavedReads,
  type FrozenRead,
  type SeatRead,
} from './cutoff'
import type { ClassedSeat, FifthSeatEvent } from './reservations'

// The cut-off these tests read: the end of January 31 in Pacific time, which is 08:00 UTC on February 1
// (Pacific is eight hours behind UTC in winter).
const DAY = '2027-01-31'
const AFTER_THE_DAY = new Date('2027-02-01T17:00:00Z')
const JORDAN = 'profile-staff-jordan'

let lines = 0
/** One log line, as listSeatEvents returns it. */
const line = (who: string, kind: FifthSeatEvent['kind'], createdAt: string): FifthSeatEvent => ({
  id: `line-${++lines}`,
  seatId: `seat-${who}`,
  kind,
  actorProfileId: `profile-${who}`,
  createdAt,
})
/** One seat, as listClassedSeats returns it. `status` is today's, and a read must never lean on it. */
const seat = (who: string, over: Partial<ClassedSeat> = {}): ClassedSeat => ({
  id: `seat-${who}`,
  profileId: `profile-${who}`,
  status: 'reserved',
  invitedBy: null,
  reservedAt: '2027-01-10T18:00:00+00:00',
  notifyOkAt: null,
  personClass: 'real',
  ...over,
})
const read = (log: FifthSeatEvent[], seats: ClassedSeat[], day = DAY, signInsRead = true): SeatRead => readAtCutoff({ day, log, seats, signInsRead })
const realAt = (log: FifthSeatEvent[], seats: ClassedSeat[], day = DAY) => read(log, seats, day).tally.real

describe('the cut-off day', () => {
  it('takes a real calendar day and nothing else', () => {
    expect(parseCutoffDay('2027-01-31')).toBe('2027-01-31')
    for (const raw of [null, undefined, '', 'tomorrow', '2027-02-30', '2027-1-31', ' 2027-01-31', '2027-01-31 ', '2027-01-31T00:00:00Z', '01/31/2027', '20270131']) {
      expect(parseCutoffDay(raw)).toBeNull()
    }
  })

  it('is over when the day ends in Pacific time, not in UTC', () => {
    expect(dayHasEnded(DAY, new Date('2027-02-01T00:00:00Z'))).toBe(false)
    expect(dayHasEnded(DAY, new Date('2027-02-01T07:59:59.999Z'))).toBe(false)
    expect(dayHasEnded(DAY, new Date('2027-02-01T08:00:00.000Z'))).toBe(true)
  })

  it('follows daylight saving: a summer day ends an hour earlier in UTC', () => {
    expect(dayHasEnded('2027-07-04', new Date('2027-07-05T06:59:59.999Z'))).toBe(false)
    expect(dayHasEnded('2027-07-04', new Date('2027-07-05T07:00:00.000Z'))).toBe(true)
  })

  it('reads the short day and the long day of the year whole', () => {
    // March 14, 2027: the clocks go forward, so the day is 23 hours long and ends at 07:00 UTC.
    expect(dayHasEnded('2027-03-14', new Date('2027-03-15T06:59:59.999Z'))).toBe(false)
    expect(dayHasEnded('2027-03-14', new Date('2027-03-15T07:00:00.000Z'))).toBe(true)
    // November 7, 2027: the clocks go back, so the day is 25 hours long and ends at 08:00 UTC.
    expect(dayHasEnded('2027-11-07', new Date('2027-11-08T07:59:59.999Z'))).toBe(false)
    expect(dayHasEnded('2027-11-07', new Date('2027-11-08T08:00:00.000Z'))).toBe(true)
  })

  it('refuses to read anything that is not a day', () => {
    expect(() => dayHasEnded('soon', AFTER_THE_DAY)).toThrow()
    expect(() => read([], [], '2027-02-30')).toThrow()
  })
})

describe('the replay', () => {
  it('the same cut-off returns the same numbers after later reservations are added', () => {
    const log = [
      line('alex', 'reserved', '2027-01-10T18:00:00+00:00'),
      line('sam', 'reserved', '2027-01-12T18:00:00+00:00'),
      line('robin', 'reserved', '2027-01-15T18:00:00+00:00'),
    ]
    const seats = [seat('alex'), seat('sam', { invitedBy: 'profile-alex' }), seat('robin', { personClass: 'staff' })]
    const before = read(log, seats)
    expect(before.tally).toEqual({ real: 2, staff: 1, test: 0, system: 0, unconfirmed: 0, unknown: 0 })

    // After the cut-off: two more people reserve, one of them on a link, and an earlier seat is let go.
    const laterLog = [
      ...log,
      line('casey', 'reserved', '2027-02-02T18:00:00+00:00'),
      line('alex', 'released', '2027-02-02T19:00:00+00:00'),
      line('devon', 'reserved', '2027-02-03T18:00:00+00:00'),
    ]
    const laterSeats = [
      seat('alex', { status: 'released' }),
      seat('sam', { invitedBy: 'profile-alex' }),
      seat('robin', { personClass: 'staff' }),
      seat('casey', { reservedAt: '2027-02-02T18:00:00+00:00', invitedBy: 'profile-sam' }),
      seat('devon', { reservedAt: '2027-02-03T18:00:00+00:00' }),
    ]
    expect(read(laterLog, laterSeats)).toEqual(before)

    // The later lines are real: a read of a later day does count them.
    const later = read(laterLog, laterSeats, '2027-02-03')
    expect(later.tally.real).toBe(3)
    expect(later).not.toEqual({ ...before, day: '2027-02-03' })
  })

  it('counts a seat reserved, let go and reserved again before the cut-off once', () => {
    const log = [
      line('alex', 'reserved', '2027-01-10T18:00:00+00:00'),
      line('alex', 'released', '2027-01-11T18:00:00+00:00'),
      line('alex', 'reserved', '2027-01-12T18:00:00+00:00'),
    ]
    expect(read(log, [seat('alex')]).tally).toEqual({ real: 1, staff: 0, test: 0, system: 0, unconfirmed: 0, unknown: 0 })
  })

  it('does not count a seat let go before the cut-off', () => {
    const log = [line('alex', 'reserved', '2027-01-10T18:00:00+00:00'), line('alex', 'released', '2027-01-20T18:00:00+00:00')]
    expect(realAt(log, [seat('alex', { status: 'released' })])).toBe(0)
  })

  it('still counts a seat that was let go after the cut-off', () => {
    const log = [line('alex', 'reserved', '2027-01-10T18:00:00+00:00'), line('alex', 'released', '2027-02-05T18:00:00+00:00')]
    expect(realAt(log, [seat('alex', { status: 'released' })])).toBe(1)
  })

  it('counts a reservation at 11:30 pm Pacific on the day and leaves out one at 12:30 am the next day', () => {
    const log = [line('alex', 'reserved', '2027-02-01T07:30:00+00:00'), line('sam', 'reserved', '2027-02-01T08:30:00+00:00')]
    const seats = [seat('alex', { reservedAt: '2027-02-01T07:30:00+00:00' }), seat('sam', { reservedAt: '2027-02-01T08:30:00+00:00' })]
    expect([...seatsHeldAt(log, new Date('2027-02-01T08:00:00Z')).keys()]).toEqual(['seat-alex'])
    expect(realAt(log, seats)).toBe(1)
    expect(realAt(log, seats, '2027-02-01')).toBe(2)

    // The same two moments on a summer day, when Pacific is seven hours behind UTC.
    const summer = [line('alex', 'reserved', '2027-07-05T06:30:00+00:00'), line('sam', 'reserved', '2027-07-05T07:30:00+00:00')]
    expect(realAt(summer, seats, '2027-07-04')).toBe(1)
  })

  it('reads the log up to the last moment of the day and no further', () => {
    const lastMoment = [line('alex', 'reserved', '2027-02-01T07:59:59.999999+00:00')]
    const nextDay = [line('alex', 'reserved', '2027-02-01T08:00:00+00:00')]
    expect(realAt(lastMoment, [seat('alex')])).toBe(1)
    expect(realAt(nextDay, [seat('alex')])).toBe(0)
  })

  it('lets claimed and exported lines change nothing', () => {
    const held = [line('alex', 'reserved', '2027-01-10T18:00:00+00:00'), line('alex', 'claimed', '2027-01-11T18:00:00+00:00'), line('alex', 'exported', '2027-01-12T18:00:00+00:00')]
    const letGo = [line('sam', 'reserved', '2027-01-10T18:00:00+00:00'), line('sam', 'released', '2027-01-11T18:00:00+00:00'), line('sam', 'exported', '2027-01-12T18:00:00+00:00')]
    expect(realAt([...held, ...letGo], [seat('alex'), seat('sam')])).toBe(1)
  })

  it('holds a place for a paid seat and not for a refunded one', () => {
    const log = [
      line('alex', 'reserved', '2027-01-10T18:00:00+00:00'),
      line('alex', 'paid', '2027-01-11T18:00:00+00:00'),
      line('sam', 'reserved', '2027-01-10T18:00:00+00:00'),
      line('sam', 'paid', '2027-01-11T18:00:00+00:00'),
      line('sam', 'refunded', '2027-01-12T18:00:00+00:00'),
    ]
    expect(seatsHeldAt(log, new Date('2027-02-01T08:00:00Z'))).toEqual(new Map([['seat-alex', 'paid']]))
  })

  it('takes the newest line by its time, and by its place in the log when two share a time', () => {
    const end = new Date('2027-02-01T08:00:00Z')
    const outOfOrder = [line('alex', 'released', '2027-01-20T18:00:00+00:00'), line('alex', 'reserved', '2027-01-10T18:00:00+00:00')]
    expect(seatsHeldAt(outOfOrder, end).size).toBe(0)
    const sameTime = '2027-01-10T18:00:00+00:00'
    expect(seatsHeldAt([line('alex', 'reserved', sameTime), line('alex', 'released', sameTime)], end).size).toBe(0)
    expect(seatsHeldAt([line('alex', 'released', sameTime), line('alex', 'reserved', sameTime)], end).size).toBe(1)
  })

  it('does not guess when a line has no readable time', () => {
    expect(() => read([line('alex', 'reserved', 'not a time')], [seat('alex')])).toThrow(/no readable time/)
    expect(() => seatsHeldAt([], new Date('never'))).toThrow()
  })
})

describe('the read', () => {
  const classes: Array<[string, PersonClass | null]> = [['alex', 'real'], ['robin', 'staff'], ['sam', 'test'], ['casey', 'unconfirmed']]
  const everyone = (list: Array<[string, PersonClass | null]>) => ({
    log: list.map(([who]) => line(who, 'reserved', '2027-01-10T18:00:00+00:00')),
    seats: list.map(([who, personClass]) => seat(who, { personClass })),
  })

  it('counts one real person when one real, one staff, one test and one unconfirmed account hold a seat', () => {
    const { log, seats } = everyone(classes)
    expect(read(log, seats).tally).toEqual({ real: 1, staff: 1, test: 1, system: 0, unconfirmed: 1, unknown: 0 })
  })

  it('shows a system account and an account with no class beside the number too', () => {
    const { log, seats } = everyone([...classes, ['bot', 'system'], ['mystery', null]])
    expect(read(log, seats).tally).toEqual({ real: 1, staff: 1, test: 1, system: 1, unconfirmed: 1, unknown: 1 })
  })

  it('counts only real seats for each inviter, with one number for no link', () => {
    const by = (who: string, invitedBy: string | null, personClass: PersonClass | null = 'real') => seat(who, { invitedBy, personClass })
    const seats = [
      by('a', 'profile-alex'),
      by('b', 'profile-alex'),
      by('c', 'profile-alex', 'test'),
      by('d', 'profile-alex', 'staff'),
      by('e', 'profile-sam'),
      by('f', 'profile-casey', 'unconfirmed'),
      by('g', null),
      by('h', null, 'unconfirmed'),
    ]
    const log = seats.map((s) => line(s.id.replace('seat-', ''), 'reserved', '2027-01-10T18:00:00+00:00'))
    const result = read(log, seats)
    expect(result.inviters).toEqual([{ inviterId: 'profile-alex', seats: 2 }, { inviterId: 'profile-sam', seats: 1 }])
    expect(result.noLink).toBe(1)
    expect(result.tally.real).toBe(result.noLink + result.inviters.reduce((sum, row) => sum + row.seats, 0))
  })

  it('lists inviters in one order however the seats arrive', () => {
    const seats = [seat('a', { invitedBy: 'profile-sam' }), seat('b', { invitedBy: 'profile-alex' }), seat('c', { invitedBy: 'profile-robin' }), seat('d', { invitedBy: 'profile-robin' })]
    const log = seats.map((s) => line(s.id.replace('seat-', ''), 'reserved', '2027-01-10T18:00:00+00:00'))
    const expected = [{ inviterId: 'profile-robin', seats: 2 }, { inviterId: 'profile-alex', seats: 1 }, { inviterId: 'profile-sam', seats: 1 }]
    expect(read(log, seats).inviters).toEqual(expected)
    expect(read([...log].reverse(), [...seats].reverse()).inviters).toEqual(expected)
  })

  it('carries whether the sign-in records were read', () => {
    expect(read([], [], DAY, true).signInsRead).toBe(true)
    expect(read([], [], DAY, false).signInsRead).toBe(false)
  })

  it('leaves out a seat with no line in the log and says how many', () => {
    const log = [line('alex', 'reserved', '2027-01-10T18:00:00+00:00')]
    const seats = [
      seat('alex'),
      seat('nolines'),
      seat('badtime', { reservedAt: 'not a time' }),
      // Made after the cut-off: never part of this read, so not a gap in it either.
      seat('later', { reservedAt: '2027-02-02T18:00:00+00:00' }),
    ]
    const result = read(log, seats)
    expect(result.tally.real).toBe(1)
    expect(result.unlogged).toBe(2)
    expect(read(log, [seat('alex')]).unlogged).toBe(0)
  })

  it('ignores a log line for a seat that is no longer there', () => {
    const log = [line('alex', 'reserved', '2027-01-10T18:00:00+00:00'), line('gone', 'reserved', '2027-01-11T18:00:00+00:00')]
    const result = read(log, [seat('alex')])
    expect(result.tally.real).toBe(1)
    expect(result.unlogged).toBe(0)
  })
})

describe('frozen reads', () => {
  const log = [
    line('alex', 'reserved', '2027-01-10T18:00:00+00:00'),
    line('sam', 'reserved', '2027-01-11T18:00:00+00:00'),
    line('casey', 'reserved', '2027-01-12T18:00:00+00:00'),
    line('robin', 'reserved', '2027-01-13T18:00:00+00:00'),
  ]
  const seats = [
    seat('alex'),
    seat('sam', { invitedBy: 'profile-alex' }),
    seat('casey', { invitedBy: 'profile-alex', personClass: 'unconfirmed' }),
    seat('robin', { personClass: 'staff' }),
  ]
  const nothingSaved = parseSavedReads(null)
  const freeze = (input: Partial<Parameters<typeof freezeRead>[0]> = {}) =>
    freezeRead({ saved: nothingSaved, read: read(log, seats), now: AFTER_THE_DAY, by: JORDAN, ...input })
  const frozenReads = (outcome: ReturnType<typeof freezeRead>): Map<string, FrozenRead> => {
    if (outcome.status !== 'frozen') throw new Error(`expected a frozen read, got ${outcome.status}`)
    return outcome.reads
  }

  it('survives garbage: text it cannot read is nothing saved, never a crash', () => {
    for (const text of [null, undefined, '', '   ']) {
      expect(parseSavedReads(text)).toEqual({ reads: new Map(), damaged: false })
    }
    const garbage = ['not json', '{', '[]', 'null', '42', '"text"', '{}', '{"version":2,"reads":{}}', '{"version":1}', '{"version":1,"reads":[]}', '{"version":1,"reads":null}', '{"version":"1","reads":{}}']
    for (const text of garbage) {
      expect(parseSavedReads(text)).toEqual({ reads: new Map(), damaged: true })
    }
    expect(parseSavedReads('{"version":1,"reads":{}}')).toEqual({ reads: new Map(), damaged: false })
  })

  it('keeps the reads it can read and flags the ones it cannot', () => {
    const good = serializeSavedReads(frozenReads(freeze()))
    const mixed = JSON.parse(good) as { reads: Record<string, unknown> }
    mixed.reads['2027-02-28'] = { tally: { real: -1 } }
    mixed.reads['not-a-day'] = mixed.reads[DAY]
    mixed.reads['2027-03-31'] = 'frozen'
    const saved = parseSavedReads(JSON.stringify(mixed))
    expect([...saved.reads.keys()]).toEqual([DAY])
    expect(saved.damaged).toBe(true)
  })

  it('holds numbers and profile ids only, with when it was frozen and by whom', () => {
    const frozen = frozenReads(freeze()).get(DAY)
    expect(frozen).toEqual({
      tally: { real: 2, staff: 1, test: 0, system: 0, unconfirmed: 1, unknown: 0 },
      inviters: [{ inviterId: 'profile-alex', seats: 1 }],
      noLink: 1,
      unlogged: 0,
      frozenAt: '2027-02-01T17:00:00.000Z',
      frozenBy: JORDAN,
    })
  })

  it('never lets a name or an address ride along in the saved text', () => {
    const text = serializeSavedReads(frozenReads(freeze()))
    const withExtras = JSON.parse(text) as { reads: Record<string, Record<string, unknown>> }
    withExtras.reads[DAY].name = 'Alex'
    withExtras.reads[DAY].email = 'alex@example.test'
    ;(withExtras.reads[DAY].inviters as Array<Record<string, unknown>>)[0].name = 'Alex'
    const saved = parseSavedReads(JSON.stringify(withExtras))
    expect(saved.damaged).toBe(false)
    const again = serializeSavedReads(saved.reads)
    expect(again).toBe(text)
    expect(again).not.toContain('Alex')
    expect(again).not.toContain('example.test')
  })

  it('reads back exactly what it saved, with the days in order', () => {
    const first = frozenReads(freeze())
    const second = frozenReads(freeze({ saved: { reads: first, damaged: false }, read: read(log, seats, '2027-01-12') }))
    const text = serializeSavedReads(second)
    expect(text.indexOf('2027-01-12')).toBeLessThan(text.indexOf(DAY))
    expect(JSON.parse(text).version).toBe(1)
    const back = parseSavedReads(text)
    expect(back.damaged).toBe(false)
    expect(back.reads).toEqual(second)
    expect(serializeSavedReads(back.reads)).toBe(text)
  })

  it("a frozen read is returned unchanged even when the seats' classes are different now", () => {
    const text = serializeSavedReads(frozenReads(freeze()))
    const frozen = parseSavedReads(text).reads.get(DAY)

    // Later: the unconfirmed account confirms its address, a real one is marked a test account, and one
    // account is deleted, which takes its seat and its lines with it.
    const seatsNow = [seat('alex', { personClass: 'test' }), seat('casey', { invitedBy: 'profile-alex', personClass: 'real' }), seat('robin', { personClass: 'staff' })]
    const logNow = log.filter((entry) => entry.seatId !== 'seat-sam')
    const readNow = read(logNow, seatsNow)
    expect(readNow.tally).toEqual({ real: 1, staff: 1, test: 1, system: 0, unconfirmed: 0, unknown: 0 })

    // The saved numbers are still the ones from the day it was frozen, and nothing replaces them.
    const savedNow = parseSavedReads(text)
    expect(savedNow.reads.get(DAY)).toEqual(frozen)
    expect(savedNow.reads.get(DAY)?.tally).toEqual({ real: 2, staff: 1, test: 0, system: 0, unconfirmed: 1, unknown: 0 })
    expect(freezeRead({ saved: savedNow, read: readNow, now: new Date('2027-03-01T17:00:00Z'), by: 'profile-staff-sam' })).toEqual({ status: 'already_frozen' })
    expect(serializeSavedReads(savedNow.reads)).toBe(text)
  })

  it('keeps the reads that were already there when another day is frozen', () => {
    const first = frozenReads(freeze())
    const both = frozenReads(freeze({ saved: { reads: first, damaged: false }, read: read(log, seats, '2027-01-12'), now: new Date('2027-02-02T17:00:00Z') }))
    expect([...both.keys()].sort()).toEqual(['2027-01-12', DAY])
    expect(both.get(DAY)).toEqual(first.get(DAY))
    expect(both.get('2027-01-12')?.tally.real).toBe(2)
    expect(first.size).toBe(1)
  })

  it('will not freeze a day that has not ended', () => {
    const stillRunning = new Date('2027-02-01T07:59:00Z')
    expect(freezeRefusal({ read: read(log, seats), now: stillRunning, saved: nothingSaved })).toBe('not_ended')
    expect(freeze({ now: stillRunning })).toEqual({ status: 'refused', reason: 'not_ended' })
    expect(freeze({ read: read(log, seats, '2027-12-31') })).toEqual({ status: 'refused', reason: 'not_ended' })
  })

  it('will not freeze a read made while the sign-in records could not be read', () => {
    const unsure = read(log, seats, DAY, false)
    expect(freezeRefusal({ read: unsure, now: AFTER_THE_DAY, saved: nothingSaved })).toBe('sign_ins_unread')
    expect(freeze({ read: unsure })).toEqual({ status: 'refused', reason: 'sign_ins_unread' })
  })

  it('will not save on top of saved text it could not read', () => {
    const damaged = parseSavedReads('{"version":2,"reads":{"2027-01-31":{}}}')
    expect(freezeRefusal({ read: read(log, seats), now: AFTER_THE_DAY, saved: damaged })).toBe('saved_unreadable')
    expect(freeze({ saved: damaged })).toEqual({ status: 'refused', reason: 'saved_unreadable' })
  })

  it('offers a freeze when the day is over, the sign-ins were read and the saved text is sound', () => {
    expect(freezeRefusal({ read: read(log, seats), now: AFTER_THE_DAY, saved: nothingSaved })).toBeNull()
    expect(freeze().status).toBe('frozen')
  })
})
