import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

// LIVE-4643. "This event and all future dates" carried everything but the time.

const notices = vi.hoisted(() => ({ sent: [] as unknown[][] }))
vi.mock('@/lib/events/date-change', () => ({ queueDateChangeNotice: async (...a: unknown[]) => { notices.sent.push(a) } }))
const { carryTimesForward, followedTimes } = await import('./series-times')

type Row = Record<string, unknown>
let rows: Row[]
let failRead = false
let failWrite: string | null = null
const client = { from() {
  const tests: Array<(r: Row) => boolean> = []
  let single = false, patch: Row | null = null
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'order']) q[m] = () => q
  q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
  q.neq = (k: string, v: unknown) => { tests.push((r) => r[k] !== v); return q }
  q.gt = (k: string, v: string) => { tests.push((r) => String(r[k]) > v); return q }
  q.update = (p: Row) => { patch = p; return q }
  q.maybeSingle = () => { single = true; return q }
  q.then = (resolve: (v: unknown) => void) => {
    if (!single && !patch && failRead) return resolve({ data: null, error: { message: 'down' } })
    const hit = rows.filter((r) => tests.every((t) => t(r)))
    if (patch) {
      if (hit.some((r) => r.id === failWrite)) return resolve({ data: null, error: { message: 'down' } })
      hit.forEach((r) => Object.assign(r, patch))
    }
    return resolve({ data: structuredClone(single ? hit[0] ?? null : hit), error: null })
  }
  return q
} } as never

const row = (id: string, day: string, from: string, to: string | null, over: Row = {}): Row => ({
  id, parent_event_id: 'a', is_cancelled: false, time_zone: 'America/Denver',
  starts_at: `2099-01-${day}T${from}:00.000Z`, ends_at: to ? `2099-01-${day}T${to}:00.000Z` : null, ...over,
})
const at = (id: string) => rows.find((r) => r.id === id)!
const before = { starts_at: '2099-01-08T18:00:00.000Z', ends_at: '2099-01-08T20:00:00.000Z' }

beforeEach(() => {
  notices.sent = []
  failRead = false
  failWrite = null
  rows = [
    row('a', '01', '18:00', '20:00', { parent_event_id: null }),
    row('b', '08', '19:00', '21:00'), // the date just saved, an hour later than it was
    row('c', '15', '18:00', '20:00'),
    row('d', '22', '09:00', '10:00'), // a date the host gave its own hour
    row('e', '29', '18:00', '20:00', { is_cancelled: true }),
  ]
})

describe('carryTimesForward', () => {
  it('moves the later dates that had the old time, on their own days, and tells their guests', async () => {
    expect(await carryTimesForward(client, 'b', before)).toBe(1)
    expect(at('c')).toMatchObject({ starts_at: '2099-01-15T19:00:00.000Z', ends_at: '2099-01-15T21:00:00.000Z' })
    expect(notices.sent).toEqual([['c', { starts_at: '2099-01-15T18:00:00.000Z', time_zone: 'America/Denver' }]])
  })
  it('leaves earlier dates, a date with its own hour, and a cancelled one', async () => {
    await carryTimesForward(client, 'b', before)
    expect(at('a').starts_at).toBe('2099-01-01T18:00:00.000Z')
    expect(at('d').starts_at).toBe('2099-01-22T09:00:00.000Z')
    expect(at('e').starts_at).toBe('2099-01-29T18:00:00.000Z')
  })
  it('does nothing when the time did not change', async () => {
    failRead = true
    expect(await carryTimesForward(client, 'b', { starts_at: '2099-01-08T19:00:00.000Z', ends_at: '2099-01-08T21:00:00.000Z' })).toBe(0)
  })
  it('refuses to claim success when the later dates cannot be read or written', async () => {
    failRead = true
    await expect(carryTimesForward(client, 'b', before)).rejects.toThrow('could not be read')
    await expect(carryTimesForward(client, 'b', null)).rejects.toThrow('old time')
    failRead = false
    failWrite = 'c'
    await expect(carryTimesForward(client, 'b', before)).rejects.toThrow('1 later date could not be moved')
    expect(notices.sent).toEqual([])
  })
})

describe('followedTimes', () => {
  it('follows a new length on its own, and a removed end', () => {
    const date = { starts_at: '2099-01-15T18:00:00.000Z', ends_at: '2099-01-15T20:00:00.000Z' }
    expect(followedTimes(date, before, { ...before, ends_at: '2099-01-08T21:00:00.000Z' })?.ends_at).toBe('2099-01-15T21:00:00.000Z')
    expect(followedTimes(date, before, { ...before, ends_at: null })?.ends_at).toBeNull()
  })
  it('keeps a length the host set on that date alone', () => {
    const date = { starts_at: '2099-01-15T18:00:00.000Z', ends_at: '2099-01-15T23:00:00.000Z' }
    expect(followedTimes(date, before, { starts_at: '2099-01-08T17:00:00.000Z', ends_at: '2099-01-08T19:00:00.000Z' }))
      .toEqual({ starts_at: '2099-01-15T17:00:00.000Z', ends_at: '2099-01-15T22:00:00.000Z' })
  })
})

it('the settings save asks for it only under "all future dates", and says so when it did not reach them', () => {
  const code = readFileSync('app/(main)/events/admin-actions.ts', 'utf8')
  expect(code).toContain('const carryTimes = plan.propagateForward && !!startsAt')
  expect(code).toContain('if (laterDatesError) return { occurrencesKept, error: laterDatesError }')
})
