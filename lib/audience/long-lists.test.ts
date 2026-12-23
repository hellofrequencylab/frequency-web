import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4819. PostgREST in miniature: 1,000 rows at most per response, and a URL that holds 200 ids.
type Row = Record<string, unknown>
const m = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>, fail: null as { table: string; read: number } | null, reads: {} as Record<string, number>,
  changed: vi.fn(async (..._a: unknown[]) => {}), campaign: vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ data: { sent: 1, suppressed: 0, failed: 0 } })),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => {
  let rows = m.tables[table] ?? []
  let limit = 1000
  const keep = (f: (r: Row) => boolean) => { rows = rows.filter(f); return q }
  const out = (from = 0, to = Infinity) => {
    m.reads[table] = (m.reads[table] ?? 0) + 1
    if (m.fail?.table === table && m.reads[table] >= m.fail.read) return { data: null, error: { message: 'timeout' } }
    return { data: [...rows].sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1)).slice(from, Math.min(to + 1, from + limit)), error: null }
  }
  const q = {
    select: () => q, order: () => q, not: () => q, or: () => q, is: () => q,
    eq: (k: string, v: unknown) => keep((r) => !(k in r) || r[k] === v),
    neq: (k: string, v: unknown) => keep((r) => r[k] !== v),
    gte: (k: string, v: string) => keep((r) => String(r[k]) >= v),
    lt: (k: string, v: string) => keep((r) => String(r[k]) < v),
    gt: (k: string, v: string) => keep((r) => String(r[k]) > v),
    in: (k: string, vs: unknown[]) => { if (vs.length > 200) throw new Error('URL too long'); const s = new Set(vs); return keep((r) => s.has(r[k])) },
    limit: (n: number) => { limit = Math.min(n, 1000); return q },
    range: async (from: number, to: number) => out(from, to),
    maybeSingle: async () => { const r = out(); return { data: r.data?.[0] ?? null, error: r.error } },
    then: (ok: (v: unknown) => unknown) => Promise.resolve(out()).then(ok),
  }
  return q
} }) }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root' }))
vi.mock('@/lib/email', () => ({ sendEventDateChangedEmail: m.changed }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: vi.fn() }))
vi.mock('@/lib/events/cancellation', () => ({ resolveRecipient: async (_db: unknown, id: string) => ({ email: `${id}@x.test`, name: id }) }))
vi.mock('@/lib/metrics/ga', () => ({ readGaTraffic: async () => null }))
vi.mock('@/lib/metrics/people', () => ({ loadPeopleClasses: async () => ({ byProfile: new Map(m.tables.profiles.map((p) => [p.id, 'real'])) }) }))

import { AudienceReadError } from './read-every-row'
import { runEventDateChanged } from '@/lib/events/date-change'
import { resolveSegment } from '@/lib/studio/campaigns'
import { readFunnel } from '@/lib/metrics/funnel'

const N = 2300
const id = (n: number) => `p${String(n).padStart(6, '0')}`
const many = (make: (n: number) => Row) => Array.from({ length: N }, (_, n) => ({ id: id(n), ...make(n) }))
const NOW = new Date('2026-11-11T20:00:00Z')
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(m, { fail: null, reads: {} })
  m.tables = {
    events: [{ id: 'e', slug: 'e', title: 'Picnic', status: 'published', visibility: 'public', starts_at: '2099-01-22T18:00:00Z', time_zone: 'UTC', scope_type: 'public', scope_id: null }],
    event_rsvps: many((n) => ({ event_id: 'e', profile_id: id(n), status: 'going' })),
    event_tickets: [],
    contacts: many((n) => ({ profile_id: id(n), email: `${n}@x.test`, consent_state: 'subscribed' })),
    profiles: many(() => ({ created_at: '2026-11-01T00:00:00Z', last_seen_at: new Date(Date.now() - 15 * 86_400_000).toISOString() })),
    spaces: [], engagement_events: [],
  }
})
const dateChange = () => runEventDateChanged({ eventId: 'e', startsAt: '2099-01-15T19:00:00Z', timeZone: 'UTC' })
const reached = async (segment: string) => (await resolveSegment(segment)).length

describe('a date change', () => {
  it('reaches everyone who holds a place', async () => {
    await dateChange()
    expect(m.changed).toHaveBeenCalledTimes(N)
  })
  it('tells nobody when the list breaks off part way, so the retry can tell everybody once', async () => {
    m.fail = { table: 'event_rsvps', read: 2 }
    await expect(dateChange()).rejects.toBeInstanceOf(AudienceReadError)
    expect(m.changed).not.toHaveBeenCalled()
  })
})

describe('a Studio audience', () => {
  it('holds every guest, every named contact and every quiet member', async () => {
    expect(await reached('event:e')).toBe(N)
    expect(await reached(`contacts:${m.tables.contacts.map((c) => c.id).join(',')}`)).toBe(N)
    expect(await reached('quiet_14')).toBe(N)
  })
  it('throws, and is never a smaller one, when part of it cannot be read', async () => {
    for (const [segment, table, read] of [['event:e', 'event_rsvps', 2], ['quiet_14', 'profiles', 2], [`contacts:${id(1)}`, 'contacts', 1]] as const) {
      Object.assign(m, { fail: { table, read }, reads: {} })
      await expect(resolveSegment(segment)).rejects.toThrow()
    }
  })
})

describe('the Insights funnel', () => {
  const step = async (key: string) => (await readFunnel(NOW)).steps.find((s) => s.key === key)?.count
  it('counts everyone who joined, and what each of them did', async () => {
    // One busy member fills more than a whole response on their own.
    m.tables.event_rsvps = [...Array.from({ length: 1200 }, (_, n) => ({ id: `a${String(n).padStart(5, '0')}`, profile_id: id(0), status: 'going' })), { id: 'z', profile_id: id(1), status: 'going' }]
    expect(await step('joined')).toBe(N)
    expect(await step('first_step')).toBe(2)
  })
  it('is unknown, not smaller, when a page fails', async () => {
    m.fail = { table: 'profiles', read: 2 }
    expect(await step('joined')).toBeNull()
  })
})
