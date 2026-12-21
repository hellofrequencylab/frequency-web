import { beforeEach, describe, expect, it, vi } from 'vitest'

// Keeping the frozen reads (LIVE-4606): the write in lib/fifth-seat/reservations.ts, against a stand-in
// for the one table row it lives in. What these prove is the rule a plain overwrite would break: a save
// never writes over a save it did not see.

vi.mock('server-only', () => ({}))

type Row = { key: string; value: string; updated_at: string; updated_by: string | null }
const table = vi.hoisted(() => ({
  row: null as Row | null,
  /** Set to make the next call fail the way the database would. */
  fail: null as null | { code: string; message: string },
  calls: [] as string[],
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (name: string) => {
      if (name !== 'platform_settings') throw new Error(`unexpected table ${name}`)
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => (table.fail ? { data: null, error: table.fail } : { data: table.row ? { value: table.row.value, updated_at: table.row.updated_at } : null, error: null }),
          }),
        }),
        insert: async (row: Row) => {
          table.calls.push('insert')
          if (table.fail) return { error: table.fail }
          // The key is unique: a second row is refused the way Postgres refuses it.
          if (table.row) return { error: { code: '23505', message: 'duplicate key value violates unique constraint' } }
          table.row = { ...row }
          return { error: null }
        },
        update: (patch: Partial<Row>) => {
          const filters: Record<string, string> = {}
          const chain = {
            eq: (column: string, value: string) => {
              filters[column] = value
              return chain
            },
            select: async () => {
              table.calls.push('update')
              if (table.fail) return { data: null, error: table.fail }
              const hit = table.row !== null && table.row.key === filters.key && table.row.updated_at === filters.updated_at
              if (hit && table.row) table.row = { ...table.row, ...patch }
              return { data: hit ? [{ key: filters.key }] : [], error: null }
            },
          }
          return chain
        },
        upsert: async () => {
          throw new Error('a frozen read must never be saved with a plain upsert')
        },
      }
    },
  }),
}))

import { loadSavedReads, saveSavedReads } from './reservations'

const KEY = 'fifth_seat_reads'
const STAFF = 'profile-staff-jordan'

beforeEach(() => {
  table.row = null
  table.fail = null
  table.calls.length = 0
  vi.restoreAllMocks()
})

describe('loading the frozen reads', () => {
  it('answers no text and no stamp when nothing has been kept yet', async () => {
    expect(await loadSavedReads()).toEqual({ value: null, stamp: null })
  })

  it('answers the text with the stamp of its save, exactly as the database gave it', async () => {
    table.row = { key: KEY, value: '{"version":1,"reads":{}}', updated_at: '2027-02-01T18:00:00.123+00:00', updated_by: STAFF }
    expect(await loadSavedReads()).toEqual({ value: '{"version":1,"reads":{}}', stamp: '2027-02-01T18:00:00.123+00:00' })
  })

  it('throws when the row cannot be read, so nobody mistakes a failure for nothing saved', async () => {
    table.fail = { code: '57014', message: 'canceling statement due to statement timeout' }
    await expect(loadSavedReads()).rejects.toThrow('platform_settings read failed')
  })
})

describe('saving the frozen reads', () => {
  it('makes the row when nothing was kept, under the staff member who froze the read', async () => {
    expect(await saveSavedReads('first', STAFF, null)).toBe('saved')
    expect(table.calls).toEqual(['insert'])
    expect(table.row).toMatchObject({ key: KEY, value: 'first', updated_by: STAFF })
  })

  it('writes nothing when someone else made the row first, and says it changed', async () => {
    table.row = { key: KEY, value: 'theirs', updated_at: '2027-02-01T18:00:00.000+00:00', updated_by: 'profile-staff-sam' }
    expect(await saveSavedReads('mine', STAFF, null)).toBe('changed')
    expect(table.row.value).toBe('theirs')
  })

  it('replaces the text only while the row still carries the stamp it loaded', async () => {
    table.row = { key: KEY, value: 'old', updated_at: '2027-02-01T18:00:00.000+00:00', updated_by: 'profile-staff-sam' }
    expect(await saveSavedReads('new', STAFF, '2027-02-01T18:00:00.000+00:00')).toBe('saved')
    expect(table.calls).toEqual(['update'])
    expect(table.row).toMatchObject({ value: 'new', updated_by: STAFF })
  })

  it('writes nothing when someone else saved after that stamp, and says it changed', async () => {
    table.row = { key: KEY, value: 'theirs', updated_at: '2027-02-01T18:00:05.000+00:00', updated_by: 'profile-staff-sam' }
    expect(await saveSavedReads('mine', STAFF, '2027-02-01T18:00:00.000+00:00')).toBe('changed')
    expect(table.row).toMatchObject({ value: 'theirs', updated_by: 'profile-staff-sam' })
  })

  it('always moves the stamp forward, even when the clock has not moved since the last save', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2027-02-01T18:00:00.000Z'))
      table.row = { key: KEY, value: 'old', updated_at: '2027-02-01T18:00:00.000Z', updated_by: STAFF }
      expect(await saveSavedReads('new', STAFF, '2027-02-01T18:00:00.000Z')).toBe('saved')
      expect(table.row.updated_at).toBe('2027-02-01T18:00:00.001Z')
    } finally {
      vi.useRealTimers()
    }
  })

  it('says it failed, and logs why, when the database refuses for any other reason', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    table.fail = { code: '57014', message: 'canceling statement due to statement timeout' }
    expect(await saveSavedReads('mine', STAFF, null)).toBe('failed')
    expect(await saveSavedReads('mine', STAFF, '2027-02-01T18:00:00.000+00:00')).toBe('failed')
    expect(logged).toHaveBeenCalledTimes(2)
    expect(logged).toHaveBeenCalledWith('[fifth-seat] saving a frozen read failed', '57014', 'canceling statement due to statement timeout')
  })
})
