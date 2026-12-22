import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The freeze action against the real rules (lib/fifth-seat/cutoff.ts), with the gate, the record and the
// page refresh stubbed. Every number it saves has to come from the log and the seats it read itself.

const JORDAN = 'profile-staff-jordan'
const DAY = '2027-01-31'

const state = vi.hoisted(() => ({
  admitted: true,
  log: [] as Array<{ id: string; seatId: string; kind: string; actorProfileId: string | null; createdAt: string }>,
  seats: [] as Array<Record<string, unknown>>,
  signInsRead: true,
  saved: null as string | null,
  /** What each save answers, in order. A save past the end of the list goes through. */
  saveAnswers: [] as Array<'saved' | 'changed' | 'failed'>,
  /** What someone else saved in between: the text the NEXT load returns after a save answered `changed`. */
  savedByOthers: [] as string[],
  logFails: false,
}))
const calls = vi.hoisted(() => ({
  order: [] as string[],
  gate: [] as unknown[][],
  saves: [] as Array<{ value: string; savedBy: string | null; stamp: string | null }>,
  refreshed: [] as string[],
}))

vi.mock('@/lib/admin/guard', () => ({
  requireAdmin: async (...args: unknown[]) => {
    calls.order.push('gate')
    calls.gate.push(args)
    // The real gate redirects a caller it turns away, which reaches the action as a throw.
    if (!state.admitted) throw new Error('NEXT_REDIRECT')
    return { profileId: 'profile-staff-jordan', role: 'member', webRole: 'admin', staffRole: null }
  },
}))
vi.mock('next/cache', () => ({
  revalidatePath: (path: string) => {
    calls.refreshed.push(path)
  },
}))
vi.mock('@/lib/fifth-seat/reservations', () => ({
  listSeatEvents: async () => {
    calls.order.push('log')
    if (state.logFails) throw new Error('fifth_seat_events read failed: down')
    return state.log
  },
  listClassedSeats: async () => {
    calls.order.push('seats')
    return { seats: state.seats, signInsRead: state.signInsRead }
  },
  // The stamp stands in for the row's own: null with no row yet, otherwise a mark that changes with the text.
  loadSavedReads: async () => {
    calls.order.push('saved')
    return { value: state.saved, stamp: state.saved === null ? null : `stamp-${state.saved.length}` }
  },
  saveSavedReads: async (value: string, savedBy: string | null, stamp: string | null) => {
    calls.order.push('save')
    calls.saves.push({ value, savedBy, stamp })
    const answer = state.saveAnswers.shift() ?? 'saved'
    // `changed` means someone else saved first: what they saved is what the next load finds.
    if (answer === 'changed') state.saved = state.savedByOthers.shift() ?? state.saved
    if (answer === 'saved') state.saved = value
    return answer
  },
}))

import { freezeCutoffRead } from './cutoff-actions'

const line = (who: string, kind: string, createdAt: string) => ({ id: `line-${who}-${kind}-${createdAt}`, seatId: `seat-${who}`, kind, actorProfileId: `profile-${who}`, createdAt })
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
const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}
const freeze = (fields: Record<string, string> = { cutoff: DAY }) => freezeCutoffRead(null, form(fields))
const savedReads = () => JSON.parse(calls.saves[0].value) as { version: number; reads: Record<string, Record<string, unknown>> }

/** A read frozen earlier, as the record keeps it. */
const earlier = (real: number, frozenBy = 'profile-staff-sam') => ({
  tally: { real, staff: 0, test: 0, system: 0, unconfirmed: 0, unknown: 0 },
  inviters: [],
  noLink: real,
  unlogged: 0,
  frozenAt: '2027-01-20T17:00:00.000Z',
  frozenBy,
})

beforeEach(() => {
  vi.useFakeTimers()
  // Ten in the morning in Pacific time on February 1: January 31 is over.
  vi.setSystemTime(new Date('2027-02-01T18:00:00Z'))
  Object.assign(state, { admitted: true, signInsRead: true, saved: null, saveAnswers: [], savedByOthers: [], logFails: false })
  state.log = [
    line('alex', 'reserved', '2027-01-10T18:00:00+00:00'),
    line('sam', 'reserved', '2027-01-11T18:00:00+00:00'),
    line('casey', 'reserved', '2027-01-12T18:00:00+00:00'),
    line('robin', 'reserved', '2027-01-13T18:00:00+00:00'),
    line('robin', 'released', '2027-01-14T18:00:00+00:00'),
    // After the cut-off: one more reservation, and an earlier seat let go.
    line('devon', 'reserved', '2027-02-01T09:00:00+00:00'),
    line('alex', 'released', '2027-02-01T10:00:00+00:00'),
  ]
  state.seats = [
    seat('alex', { status: 'released' }),
    seat('sam', { invitedBy: 'profile-alex' }),
    seat('casey', { personClass: 'unconfirmed' }),
    seat('robin', { status: 'released', personClass: 'staff' }),
    seat('devon', { reservedAt: '2027-02-01T09:00:00+00:00' }),
  ]
  calls.order.length = 0
  calls.gate.length = 0
  calls.saves.length = 0
  calls.refreshed.length = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('who may freeze a read', () => {
  it('asks the gate itself, before it reads anything', async () => {
    await freeze()
    expect(calls.gate).toEqual([['admin']])
    expect(calls.order[0]).toBe('gate')
  })

  it('reads and saves nothing for a caller the gate turns away', async () => {
    state.admitted = false
    await expect(freeze()).rejects.toThrow('NEXT_REDIRECT')
    expect(calls.order).toEqual(['gate'])
    expect(calls.saves).toEqual([])
    expect(calls.refreshed).toEqual([])
  })
})

describe('what it refuses', () => {
  it('refuses a cut-off that is not a real calendar day, and reads nothing', async () => {
    const notDays: Array<Record<string, string>> = [{}, { cutoff: '' }, { cutoff: 'tomorrow' }, { cutoff: '2027-02-30' }, { cutoff: '2027-01-31 ' }, { day: DAY }]
    for (const fields of notDays) {
      expect(await freeze(fields)).toEqual({ ok: false, error: 'That is not a day this page can read. Choose the cut-off day again.' })
    }
    expect(calls.order.filter((step) => step !== 'gate')).toEqual([])
    expect(calls.refreshed).toEqual([])
  })

  it('refuses a day that has not ended in Pacific time, and a day still to come', async () => {
    const notYet = { ok: false, error: 'That day has not ended in Pacific time, so its read cannot be frozen yet.' }
    expect(await freeze({ cutoff: '2027-12-31' })).toEqual(notYet)
    // Eleven at night on January 31 in Pacific time is already February 1 in UTC.
    vi.setSystemTime(new Date('2027-02-01T07:00:00Z'))
    expect(await freeze()).toEqual(notYet)
    expect(calls.saves).toEqual([])
    expect(calls.refreshed).toEqual([])
  })

  it('refuses when the sign-in records could not be read', async () => {
    state.signInsRead = false
    expect(await freeze()).toEqual({
      ok: false,
      error: 'The sign-in records could not be read, so test and unconfirmed accounts may be counted as real. Nothing was frozen. Try again in a minute.',
    })
    expect(calls.saves).toEqual([])
  })

  it('refuses to save on top of saved text it could not read', async () => {
    state.saved = '{"version":2,"reads":{"2027-01-15":{}}}'
    expect(await freeze()).toEqual({ ok: false, error: 'Some saved reads could not be read, so nothing was frozen and nothing was written over.' })
    expect(calls.saves).toEqual([])
  })
})

describe('what it saves', () => {
  it("saves the read it computed itself, under the staff member's id", async () => {
    // A form that tries to carry numbers and a name: none of it is read.
    const result = await freeze({ cutoff: DAY, real: '999', tally: '{"real":999}', noLink: '999', frozenBy: 'profile-someone-else', frozenAt: '2020-01-01T00:00:00.000Z' })
    expect(result).toEqual({ ok: true, already: false })
    expect(calls.saves).toHaveLength(1)
    expect(calls.saves[0].savedBy).toBe(JORDAN)
    expect(savedReads()).toEqual({
      version: 1,
      reads: {
        [DAY]: {
          tally: { real: 2, staff: 0, test: 0, system: 0, unconfirmed: 1, unknown: 0 },
          inviters: [{ inviterId: 'profile-alex', seats: 1 }],
          noLink: 1,
          unlogged: 0,
          frozenAt: '2027-02-01T18:00:00.000Z',
          frozenBy: JORDAN,
        },
      },
    })
    expect(calls.saves[0].value).not.toContain('999')
    expect(calls.refreshed).toEqual(['/admin/fifth-seat'])
  })

  it('reads the log, then the seats, then what is saved, right before it writes', async () => {
    await freeze()
    expect(calls.order).toEqual(['gate', 'log', 'seats', 'saved', 'save'])
  })

  it('never overwrites a read that is already frozen: the first freeze wins', async () => {
    state.saved = JSON.stringify({ version: 1, reads: { [DAY]: earlier(7) } })
    expect(await freeze()).toEqual({ ok: true, already: true })
    expect(calls.saves).toEqual([])
    expect(calls.refreshed).toEqual(['/admin/fifth-seat'])
  })

  it('says a read is already frozen even when this one could not have been', async () => {
    state.saved = JSON.stringify({ version: 1, reads: { [DAY]: earlier(7) } })
    state.signInsRead = false
    expect(await freeze()).toEqual({ ok: true, already: true })
    expect(calls.saves).toEqual([])
  })

  it('keeps the days that were frozen before when it saves a new one', async () => {
    state.saved = JSON.stringify({ version: 1, reads: { '2027-01-15': earlier(4) } })
    expect(await freeze()).toEqual({ ok: true, already: false })
    const saved = savedReads()
    expect(Object.keys(saved.reads)).toEqual(['2027-01-15', DAY])
    expect(saved.reads['2027-01-15']).toEqual(earlier(4))
    expect(saved.reads[DAY].frozenBy).toBe(JORDAN)
  })
})

describe('when someone else freezes a read at the same moment', () => {
  const OTHER_DAY = '2027-01-15'

  it('hands the save the stamp of what it loaded: none for the first read ever kept', async () => {
    await freeze()
    expect(calls.saves[0].stamp).toBeNull()
    state.saved = JSON.stringify({ version: 1, reads: { [OTHER_DAY]: earlier(4) } })
    calls.saves.length = 0
    await freeze({ cutoff: '2027-01-30' })
    expect(calls.saves[0].stamp).toBe(`stamp-${JSON.stringify({ version: 1, reads: { [OTHER_DAY]: earlier(4) } }).length}`)
  })

  it('adds its day to the one they froze instead of writing over it', async () => {
    // Both started from nothing saved. Theirs landed first, so this save is told so and starts over.
    state.saveAnswers = ['changed']
    state.savedByOthers = [JSON.stringify({ version: 1, reads: { [OTHER_DAY]: earlier(4) } })]
    expect(await freeze()).toEqual({ ok: true, already: false })
    expect(calls.order).toEqual(['gate', 'log', 'seats', 'saved', 'save', 'saved', 'save'])
    expect(calls.saves).toHaveLength(2)
    // The first try would have dropped their day. The one that went through carries both.
    expect(Object.keys(JSON.parse(calls.saves[0].value).reads)).toEqual([DAY])
    const kept = JSON.parse(calls.saves[1].value) as { reads: Record<string, Record<string, unknown>> }
    expect(Object.keys(kept.reads)).toEqual([OTHER_DAY, DAY])
    expect(kept.reads[OTHER_DAY]).toEqual(earlier(4))
    expect(kept.reads[DAY].frozenBy).toBe(JORDAN)
    // And it proved it again: the second save names what the second load found, not the first.
    expect(calls.saves[0].stamp).toBeNull()
    expect(calls.saves[1].stamp).not.toBeNull()
  })

  it('leaves the same day alone when they froze it first: theirs stands, and nothing more is written', async () => {
    state.saveAnswers = ['changed']
    state.savedByOthers = [JSON.stringify({ version: 1, reads: { [DAY]: earlier(7) } })]
    expect(await freeze()).toEqual({ ok: true, already: true })
    expect(calls.saves).toHaveLength(1)
    expect(JSON.parse(state.saved ?? '{}').reads[DAY]).toEqual(earlier(7))
    expect(calls.refreshed).toEqual(['/admin/fifth-seat'])
  })

  it('gives up after three tries, says nothing was changed, and does not call the page refreshed', async () => {
    state.saveAnswers = ['changed', 'changed', 'changed', 'changed']
    expect(await freeze()).toEqual({ ok: false, error: 'That could not be saved just now. Nothing was changed. Try again in a minute.' })
    expect(calls.saves).toHaveLength(3)
    expect(calls.refreshed).toEqual([])
  })
})

describe('when something does not go through', () => {
  it('says so when the save fails, and does not call the page refreshed', async () => {
    state.saveAnswers = ['failed']
    expect(await freeze()).toEqual({ ok: false, error: 'That could not be saved just now. Nothing was changed. Try again in a minute.' })
    expect(calls.saves).toHaveLength(1)
    expect(calls.refreshed).toEqual([])
  })

  it('says so when the log cannot be read, and saves nothing', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    state.logFails = true
    expect(await freeze()).toEqual({ ok: false, error: 'That could not be saved just now. Nothing was changed. Try again in a minute.' })
    expect(calls.saves).toEqual([])
    expect(calls.refreshed).toEqual([])
    expect(logged).toHaveBeenCalledWith('[fifth-seat] freezing a read failed', 'fifth_seat_events read failed: down')
  })
})
