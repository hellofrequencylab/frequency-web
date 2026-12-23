import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4816. "This and all future dates" from a date partway through changed only the dates that existed.
// The nightly run kept making the newer ones from the first date: its old time, place and price.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ events: [] as Record<string, unknown>[], edits: [] as Record<string, unknown>[], down: '' as string }))
vi.mock('@/lib/events/date-change', () => ({ queueDateChangeNotice: async () => undefined }))
const client = { from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  let single = false, removing = false, patch: Row | null = null, adding: Row[] = []
  const store = () => (table === 'events' ? fx.events : table === 'event_series_edits' ? fx.edits : [])
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'limit']) q[m] = () => q
  q.order = () => q
  q.or = (f: string) => {
    const id = /id\.eq\.(\w+)/.exec(f)?.[1]
    if (id) tests.push((r) => r.id === id || r.parent_event_id === id)
    return q
  }
  q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
  q.neq = (k: string, v: unknown) => { tests.push((r) => r[k] !== v); return q }
  q.is = (k: string, v: unknown) => { tests.push((r) => (r[k] ?? null) === v); return q }
  q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
  q.gte = (k: string, v: string) => { tests.push((r) => String(r[k]) >= v); return q }
  q.gt = (k: string, v: string) => { tests.push((r) => String(r[k]) > v); return q }
  q.maybeSingle = () => { single = true; return q }
  q.delete = () => { removing = true; return q }
  q.update = (p: Row) => { patch = p; return q }
  q.upsert = (rows: Row[]) => { adding = rows; return q }
  q.then = (resolve: (v: unknown) => void) => {
    if (table === 'event_series_edits' && fx.down) return resolve({ data: null, error: { code: fx.down, message: 'down' } })
    if (adding.length && table === 'event_series_edits') {
      for (const a of adding) {
        fx.edits = fx.edits.filter((e) => !(e.anchor_id === a.anchor_id && e.from_day === a.from_day)).concat({ ...a })
      }
      return resolve({ data: null, error: null })
    }
    if (adding.length) {
      const fresh = adding.filter((a) => !fx.events.some((e) => e.slug === a.slug)).map((a) => ({ ...a, id: String(a.slug), is_cancelled: false }))
      fx.events.push(...fresh)
      return resolve({ data: fresh, error: null })
    }
    const rows = store().filter((r) => tests.every((t) => t(r)))
    if (removing) fx.events = fx.events.filter((r) => !rows.includes(r))
    if (patch) rows.forEach((r) => Object.assign(r, patch))
    return resolve({ data: single ? (rows[0] ? { ...rows[0] } : null) : rows, error: null })
  }
  return q
} }
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client }))

const { generateAllOccurrences, propagateEditsForward } = await import('@/lib/event-recurrence')
const { carryTimesForward, readEventTimes } = await import('./series-times')
const { keepSeriesEdit } = await import('./series-edits')

const on = (day: string) => fx.events.find((e) => e.slug === `cowork-${day}`)!
/** What a settings save does under "this and all future dates". */
async function saveForward(id: string, change: Row) {
  const before = await readEventTimes(client as never, id)
  Object.assign(fx.events.find((e) => e.id === id)!, change)
  await carryTimesForward(client as never, id, before)
  await keepSeriesEdit(client, id, before)
  await propagateEditsForward(id)
}
const later = async () => { vi.setSystemTime(new Date('2027-02-01T00:00:00Z')); return generateAllOccurrences() }

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2027-01-01T00:00:00Z') })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  fx.down = ''
  fx.edits = []
  fx.events = [{
    id: 'a', slug: 'cowork', title: 'Cowork', venue_name: 'Old hall', price_cents: 2200, host_id: 'h', journey_id: null, parent_event_id: null,
    starts_at: '2027-01-07T18:00:00.000Z', ends_at: '2027-01-07T20:00:00.000Z',
    recurrence_type: 'weekly', recurrence_rule: null, recurrence_until: null, is_cancelled: false, removed_at: null,
  }]
  await generateAllOccurrences()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const change = { venue_name: 'New hall', price_cents: 3000, starts_at: '2027-01-21T19:00:00.000Z', ends_at: '2027-01-21T21:30:00.000Z' }

describe('dates made after an "all future dates" edit', () => {
  it('take its time, length, place and price, and the earlier dates stay as they were', async () => {
    await saveForward('cowork-2027-01-21', change)
    const made = await later()
    expect(made.occurrencesCreated).toBeGreaterThan(0)
    expect(on('2027-03-25')).toMatchObject({
      venue_name: 'New hall', price_cents: 3000, starts_at: '2027-03-25T19:00:00.000Z', ends_at: '2027-03-25T21:30:00.000Z',
    })
    expect(on('2027-01-14')).toMatchObject({ venue_name: 'Old hall', price_cents: 2200, starts_at: '2027-01-14T18:00:00.000Z' })
    expect(fx.events.find((e) => e.id === 'a')).toMatchObject({ venue_name: 'Old hall', starts_at: '2027-01-07T18:00:00.000Z' })
  })

  it('are made once: the nightly run deletes and repeats nothing', async () => {
    await saveForward('cowork-2027-01-21', change)
    await later()
    const count = fx.events.length
    expect(await generateAllOccurrences()).toMatchObject({ occurrencesCreated: 0, occurrencesRetired: 0 })
    expect(fx.events).toHaveLength(count)
    expect(new Set(fx.events.map((e) => String(e.starts_at).slice(0, 10))).size).toBe(count)
  })

  it('a day before the edit that has to be made again still follows the first date', async () => {
    await saveForward('cowork-2027-01-21', change)
    fx.events = fx.events.filter((e) => e.slug !== 'cowork-2027-01-14')
    await generateAllOccurrences()
    expect(on('2027-01-14')).toMatchObject({ venue_name: 'Old hall', starts_at: '2027-01-14T18:00:00.000Z' })
  })

  it('ignore a later "this event" change to the edited date, and outlive its deletion', async () => {
    await saveForward('cowork-2027-01-21', change)
    Object.assign(on('2027-01-21'), { title: 'One-off special' })
    fx.events = fx.events.filter((e) => e.slug !== 'cowork-2027-01-21')
    await later()
    expect(on('2027-03-25')).toMatchObject({ title: 'Cowork', venue_name: 'New hall' })
  })

  it('do not take the hour of a date that had its own when only the title was changed', async () => {
    Object.assign(on('2027-01-21'), { starts_at: '2027-01-21T21:00:00.000Z', ends_at: '2027-01-21T22:00:00.000Z' })
    await saveForward('cowork-2027-01-21', { title: 'Renamed' })
    await later()
    expect(on('2027-03-25')).toMatchObject({ title: 'Renamed', starts_at: '2027-03-25T18:00:00.000Z', ends_at: '2027-03-25T20:00:00.000Z' })
  })

  it('follow the newest word: an edit from the first date replaces one made partway through, but keeps its hour', async () => {
    await saveForward('cowork-2027-01-21', change)
    await saveForward('a', { venue_name: 'Third hall' })
    await later()
    expect(on('2027-03-25')).toMatchObject({ venue_name: 'Third hall', starts_at: '2027-03-25T19:00:00.000Z' })
  })

  it('keep the host the series has now', async () => {
    await saveForward('cowork-2027-01-21', change)
    fx.events.find((e) => e.id === 'a')!.host_id = 'new-host'
    await later()
    expect(on('2027-03-25').host_id).toBe('new-host')
  })
})

describe('when the edits cannot be reached', () => {
  it('no date is made on a guess, and the next run makes it right', async () => {
    await saveForward('cowork-2027-01-21', change)
    fx.down = '08006'
    expect((await later()).occurrencesCreated).toBe(0)
    fx.down = ''
    await generateAllOccurrences()
    expect(on('2027-03-25').venue_name).toBe('New hall')
  })
  it('the save is told', async () => {
    fx.down = '08006'
    await expect(keepSeriesEdit(client, 'cowork-2027-01-21', null)).rejects.toThrow('could not be read')
  })
  it('a table that is not there yet leaves today\'s behaviour', async () => {
    fx.down = 'PGRST205'
    await expect(keepSeriesEdit(client, 'cowork-2027-01-21', null)).resolves.toBeUndefined()
    expect((await later()).occurrencesCreated).toBeGreaterThan(0)
  })
})
