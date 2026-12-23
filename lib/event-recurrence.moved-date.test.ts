import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4641. A host moved one date of a weekly series to another day. Nobody had answered yet, so the
// nightly run deleted it as a date the rule does not produce, and the next step minted the old day again.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ events: [] as Record<string, unknown>[] }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  let single = false, removing = false, adding: Row[] = []
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit', 'or']) q[m] = () => q
  q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
  q.neq = (k: string, v: unknown) => { tests.push((r) => r[k] !== v); return q }
  q.is = (k: string, v: unknown) => { tests.push((r) => (r[k] ?? null) === v); return q }
  q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
  q.gte = (k: string, v: string) => { tests.push((r) => String(r[k]) >= v); return q }
  q.maybeSingle = () => { single = true; return q }
  q.delete = () => { removing = true; return q }
  q.upsert = (rows: Row[]) => { adding = rows; return q }
  q.then = (resolve: (v: unknown) => void) => {
    if (table !== 'events') return resolve({ data: [], error: null })
    if (adding.length) {
      const fresh = adding.filter((a) => !fx.events.some((e) => e.slug === a.slug)).map((a) => ({ ...a, id: String(a.slug) }))
      fx.events.push(...fresh)
      return resolve({ data: fresh, error: null })
    }
    const rows = fx.events.filter((r) => tests.every((t) => t(r)))
    if (removing) fx.events = fx.events.filter((r) => !rows.includes(r))
    return resolve({ data: single ? rows[0] ?? null : rows, error: null })
  }
  return q
} }) }))

const { generateAllOccurrences, staleOccurrenceIds } = await import('./event-recurrence')

const days = () => fx.events.filter((e) => e.parent_event_id).map((e) => String(e.starts_at).slice(0, 10)).sort()

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2027-01-01T00:00:00Z') })
  fx.events = [{
    id: 'a', slug: 'cowork', title: 'Cowork', parent_event_id: null, starts_at: '2027-01-07T18:00:00.000Z', ends_at: null,
    recurrence_type: 'weekly', recurrence_rule: null, recurrence_until: null, is_cancelled: false, removed_at: null,
  }]
  await generateAllOccurrences()
})
afterEach(() => vi.useRealTimers())

describe('a date the host moved to another day', () => {
  it('survives the nightly run, and the day it left is not put back', async () => {
    const moved = fx.events.find((e) => e.slug === 'cowork-2027-01-14')!
    moved.starts_at = '2027-01-15T18:00:00.000Z'
    const run = await generateAllOccurrences()
    expect(run).toMatchObject({ occurrencesRetired: 0, occurrencesCreated: 0 })
    expect(days()).toContain('2027-01-15')
    expect(days()).not.toContain('2027-01-14')
  })
  it('still goes when the series stops, like every other unattended date', async () => {
    fx.events.find((e) => e.slug === 'cowork-2027-01-14')!.starts_at = '2027-01-15T18:00:00.000Z'
    const ids = staleOccurrenceIds(fx.events.filter((e) => e.parent_event_id) as never, [], new Date())
    expect(ids).toContain('cowork-2027-01-14')
  })
  it('an unmoved date the rule no longer makes is still retired', () => {
    const child = { id: 'x', slug: 'cowork-2027-01-14', starts_at: '2027-01-14T18:00:00.000Z' }
    expect(staleOccurrenceIds([child], [new Date('2027-01-21T18:00:00Z')], new Date())).toEqual(['x'])
  })
})
