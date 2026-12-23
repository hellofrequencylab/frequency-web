import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4642. A series copied its first date's booking window and replay link onto every other date, so
// RSVPs were shut on dates still to come and the follow-up email carried another week's recording. It
// also minted open dates from a series that asks the host to approve each person.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], failReads: false }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from() {
  const tests: Array<(r: Row) => boolean> = []
  let single = false, patch: Row | null = null
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
  q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
  q.or = (f: string) => { const id = f.split(',')[0].slice(6); tests.push((r) => r.id === id || r.parent_event_id === id); return q }
  q.gt = (k: string, v: string) => { tests.push((r) => String(r[k]) > v); return q }
  q.gte = (k: string, v: string) => { tests.push((r) => String(r[k]) >= v); return q }
  q.update = (p: Row) => { patch = p; return q }
  q.maybeSingle = () => { single = true; return q }
  q.then = (resolve: (v: unknown) => void) => {
    if (!single && !patch && fx.failReads) return resolve({ data: null, error: { message: 'down' } })
    const rows = fx.rows.filter((r) => tests.every((t) => t(r)))
    if (patch) rows.forEach((r) => Object.assign(r, patch))
    return resolve({ data: single ? rows[0] ?? null : rows, error: null })
  }
  return q
} }) }))

const { detailsForDate } = await import('./series-details')
const { occurrenceRow, propagateEditsForward } = await import('@/lib/event-recurrence')

const window = { opensAt: '2099-01-01T09:00:00.000Z', closesAt: '2099-01-07T09:00:00.000Z' }
const anchor = {
  id: 'a', slug: 's', title: 'New title', description: null, host_id: 'h', scope_id: 'c', scope_type: 'circle', location: null,
  parent_event_id: null, starts_at: '2099-01-08T18:00:00.000Z', ends_at: null, recurrence_type: 'weekly' as const, recurrence_until: null,
  is_cancelled: false, removed_at: null, rsvp_requires_approval: true,
  details: { features: ['Tea'], rsvpWindow: window, replayUrl: 'https://video.example/first' },
}
const at = (id: string) => fx.rows.find((r) => r.id === id)!

beforeEach(() => {
  fx.failReads = false
  fx.rows = [
    { ...anchor },
    { id: 'past', parent_event_id: 'a', title: 'Old', starts_at: '2020-01-01T18:00:00.000Z', details: {} },
    { id: 'b', parent_event_id: 'a', title: 'Old', starts_at: '2099-01-15T18:00:00.000Z', details: { replayUrl: 'https://video.example/first' } },
    { id: 'c', parent_event_id: 'a', title: 'Old', starts_at: '2099-01-22T18:00:00.000Z', details: { replayUrl: 'https://video.example/third' } },
  ]
})

describe('a newly made date', () => {
  const row = occurrenceRow(anchor, new Date('2099-01-15T18:00:00.000Z'), null)
  it('opens and closes RSVPs the same distance before its own start', () => {
    expect(row.details).toEqual({ features: ['Tea'], rsvpWindow: { opensAt: '2099-01-08T09:00:00.000Z', closesAt: '2099-01-14T09:00:00.000Z' } })
  })
  it('asks for approval when the series does', () => {
    expect(row.rsvp_requires_approval).toBe(true)
  })
})

describe('"this and all future dates"', () => {
  it('moves the window with each date, drops a copied replay link and keeps a date\'s own', async () => {
    expect(await propagateEditsForward('a')).toBe(2)
    expect(at('b')).toMatchObject({ title: 'New title', rsvp_requires_approval: true })
    expect(at('b').details).toEqual({ features: ['Tea'], rsvpWindow: { opensAt: '2099-01-08T09:00:00.000Z', closesAt: '2099-01-14T09:00:00.000Z' } })
    expect(at('c').details).toEqual({
      features: ['Tea'], rsvpWindow: { opensAt: '2099-01-15T09:00:00.000Z', closesAt: '2099-01-21T09:00:00.000Z' }, replayUrl: 'https://video.example/third',
    })
  })
  it('leaves a date that has already happened alone, even when the edit was made on an older one', async () => {
    at('a').starts_at = '2019-01-01T18:00:00.000Z'
    await propagateEditsForward('a')
    expect(at('past').title).toBe('Old')
  })
  it('writes nothing when the later dates could not be read', async () => {
    fx.failReads = true
    expect(await propagateEditsForward('a')).toBe(0)
    expect(at('b').title).toBe('Old')
  })
})

it('a bag with no window, a broken date or no bag at all passes through', () => {
  expect(detailsForDate({ details: { other: [] }, starts_at: anchor.starts_at }, '2099-02-01T00:00:00Z')).toEqual({ other: [] })
  expect(detailsForDate({ details: { rsvpWindow: { opensAt: 'soon', closesAt: null } }, starts_at: anchor.starts_at }, '2099-02-01T00:00:00Z'))
    .toEqual({ rsvpWindow: { opensAt: 'soon', closesAt: null } })
  expect(detailsForDate({ details: null, starts_at: anchor.starts_at }, '2099-02-01T00:00:00Z')).toBeNull()
})
