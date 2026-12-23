import { beforeEach, describe, expect, it, vi } from 'vitest'

// MOCKED: the service-role client, as two in-memory tables. The database rules themselves (who may take a
// handle, what a rename and a deletion record) live in migration 20270403030100 and were proven on a
// throwaway PostgreSQL; this proves what the app does with a history row once it exists.
type Row = Record<string, unknown>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: '' as string, throws: false, reads: [] as string[] }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    if (db.throws) throw new Error('offline')
    return {
      from: (table: string) => {
        const tests: ((r: Row) => boolean)[] = []
        const api = {
          select: () => api,
          eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
          maybeSingle: async () => {
            db.reads.push(table)
            if (db.fail === table) return { data: null, error: { message: 'read failed' } }
            return { data: (db.tables[table] ?? []).find((r) => tests.every((t) => t(r))) ?? null, error: null }
          },
        }
        return api
      },
    }
  },
}))

import { HANDLE_RESERVATION_DAYS, currentHandleForOldHandle, movedHandlePath } from './public-profile'

const NOW = Date.parse('2026-12-21T12:00:00Z')
const DAY = 86_400_000
const history = (over: Row = {}): Row => ({ old_handle: 'river', profile_id: 'p1', reserved_until: new Date(NOW + 300 * DAY).toISOString(), ...over })
beforeEach(() => {
  db.fail = ''
  db.throws = false
  db.reads = []
  db.tables = { profile_handle_history: [history()], profiles: [{ id: 'p1', handle: 'delta', is_active: true }, { id: 'p2', handle: 'stone', is_active: true }] }
})

describe('an old member handle', () => {
  it('forwards to the handle the same member has now', async () => {
    expect(await currentHandleForOldHandle('river', NOW)).toBe('delta')
    expect(await currentHandleForOldHandle('  river ', NOW)).toBe('delta')
  })
  it('follows a second rename without a second history lookup', async () => {
    db.tables.profiles[0].handle = 'ember'
    db.tables.profile_handle_history.push(history({ old_handle: 'delta' }))
    expect(await currentHandleForOldHandle('river', NOW)).toBe('ember')
    expect(await currentHandleForOldHandle('delta', NOW)).toBe('ember')
  })
  it('stops forwarding the moment the reservation ends, whoever holds the handle by then', async () => {
    db.tables.profile_handle_history = [history({ reserved_until: new Date(NOW).toISOString() })]
    expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
    db.tables.profile_handle_history = [history({ reserved_until: new Date(NOW + 1000).toISOString() })]
    expect(await currentHandleForOldHandle('river', NOW)).toBe('delta')
    db.tables.profile_handle_history = [history({ reserved_until: 'not a date' })]
    expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
  })
  it('forwards nowhere for a deleted or inactive account', async () => {
    db.tables.profile_handle_history = [history({ profile_id: null })]
    expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
    expect(db.reads).toEqual(['profile_handle_history'])
    db.tables.profile_handle_history = [history()]
    db.tables.profiles[0].is_active = false
    expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
    db.tables.profiles = db.tables.profiles.slice(1)
    expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
  })
  it('never sends a visitor to another member: a handle nobody gave up, or a live one, is not forwarded', async () => {
    expect(await currentHandleForOldHandle('stone', NOW)).toBeNull()
    expect(await currentHandleForOldHandle('meadow', NOW)).toBeNull()
    // A row that points at the handle it is filed under would loop; it is not a forward.
    db.tables.profiles[0].handle = 'river'
    expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
  })
  it('is a plain not-found on any failed read, an empty value or an oversized one', async () => {
    for (const table of ['profile_handle_history', 'profiles']) {
      db.fail = table
      expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
    }
    db.fail = ''
    db.throws = true
    expect(await currentHandleForOldHandle('river', NOW)).toBeNull()
    db.throws = false
    db.reads = []
    expect(await currentHandleForOldHandle('', NOW)).toBeNull()
    expect(await currentHandleForOldHandle('x'.repeat(81), NOW)).toBeNull()
    expect(await currentHandleForOldHandle(undefined as unknown as string, NOW)).toBeNull()
    expect(db.reads).toEqual([])
  })
  it('holds a handle for a year, the same number the migration uses', async () => {
    expect(HANDLE_RESERVATION_DAYS).toBe(365)
    const { readFileSync } = await import('node:fs')
    const sql = readFileSync('supabase/migrations/20270403030100_profile_handle_history.sql', 'utf8')
    expect(sql.match(/reserved_days constant integer := (\d+)/g)).toEqual(['reserved_days constant integer := 365', 'reserved_days constant integer := 365'])
  })
  it('builds the same page under the new handle', () => {
    expect(movedHandlePath('/spotlight', 'delta')).toBe('/spotlight/delta')
    expect(movedHandlePath('/people', 'jo.b_1')).toBe('/people/jo.b_1')
    expect(movedHandlePath('/people', 'a b/c')).toBe('/people/a%20b%2Fc')
    expect(movedHandlePath('/people', 'delta', 'vcard')).toBe('/people/delta/vcard')
  })
})
