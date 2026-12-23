// A RUN SEATS ITS WHOLE CIRCLE OR NOBODY (lib/journeys/runs.ts startRun).
//
// The roster goes to the locked count-and-write (lib/journeys/capacity.ts). Three answers matter:
// seated under the lock (startRun must NOT insert the seats a second time), not installed (startRun
// inserts them the way it always did), and refused because another request took the seats (the Run
// row is removed and the host is not told it started).
//
// MOCKED: the database (an in-memory fake that records writes) and the locked call itself; the
// race is proven on real PostgreSQL in test/local-db/journeys_capacity_races.py.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const t = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  writes: [] as string[],
  seats: { ok: true, locked: true } as { ok: true; locked: boolean } | { ok: false; error: string },
  asked: [] as unknown[],
  adopted: [] as string[][],
}))

function query(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  let op: 'read' | 'delete' = 'read'
  let inserted: Row[] | null = null
  const rows = () => (t.tables[table] ?? []).filter((r) => tests.every((f) => f(r)))
  const settle = () => {
    if (op === 'delete') t.tables[table] = (t.tables[table] ?? []).filter((r) => !tests.every((f) => f(r)))
    return { data: inserted ?? rows(), error: null }
  }
  const api = {
    select: () => api,
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
    insert: (row: Row | Row[]) => {
      inserted = (Array.isArray(row) ? row : [row]).map((r, i) => ({ id: `${table}-${(t.tables[table] ?? []).length + i + 1}`, ...r }))
      ;(t.tables[table] ??= []).push(...inserted)
      t.writes.push(`insert:${table}:${inserted.length}`)
      return api
    },
    delete: () => ((op = 'delete'), t.writes.push(`delete:${table}`), api),
    maybeSingle: async () => { const a = settle(); return { data: (a.data as Row[])[0] ?? null, error: null } },
    then: (resolve: (r: unknown) => unknown) => Promise.resolve(settle()).then(resolve),
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => query(table) }) }))
vi.mock('./capacity', () => ({ takeJourneySeats: async (...args: unknown[]) => (t.asked.push(args), t.seats) }))
vi.mock('@/lib/journey-plans', () => ({ adoptPlanForRunMembers: async (ids: string[]) => void t.adopted.push(ids) }))
vi.mock('@/lib/circles/store', () => ({ spaceIdForCircle: async () => null }))

import { startRun } from './runs'

const start = () => startRun({ planId: 'plan-1', circleId: 'circle-1', hostId: 'sample-host' })

beforeEach(() => {
  t.writes = []
  t.asked = []
  t.adopted = []
  t.seats = { ok: true, locked: true }
  t.tables = {
    journey_runs: [],
    journey_enrollments: [],
    memberships: ['local-member', 'sample-visitor', 'sample-host'].map((profile_id) => ({ circle_id: 'circle-1', profile_id, status: 'active' })),
  }
})

describe('startRun and the locked seats', () => {
  it('hands the whole roster and the new Run to the locked writer, and does not insert the seats again', async () => {
    const runId = await start()
    expect(runId).toBe('journey_runs-1')
    expect(t.asked).toEqual([['plan-1', ['local-member', 'sample-visitor', 'sample-host'], { runId: 'journey_runs-1' }]])
    expect(t.writes).toEqual(['insert:journey_runs:1'])
    expect(t.adopted).toEqual([['local-member', 'sample-visitor', 'sample-host']])
  })

  it('NOT INSTALLED: writes the seats itself, as before', async () => {
    t.seats = { ok: true, locked: false }
    expect(await start()).toBe('journey_runs-1')
    expect(t.writes).toEqual(['insert:journey_runs:1', 'insert:journey_enrollments:3'])
    expect(t.tables.journey_enrollments.every((r) => r.run_id === 'journey_runs-1')).toBe(true)
  })

  it('REFUSED (the seats went to another request): the Run is removed, nobody is seated or sent practices', async () => {
    t.seats = { ok: false, error: 'This Journey is full.' }
    expect(await start()).toBeNull()
    expect(t.tables.journey_runs).toEqual([])
    expect(t.tables.journey_enrollments).toEqual([])
    expect(t.adopted).toEqual([])
  })
})
