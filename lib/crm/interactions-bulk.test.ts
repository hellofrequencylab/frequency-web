import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1386: the bulk timeline write is keyed (a replay is a no-op), chunked, and never throws.

const h = vi.hoisted(() => ({ upserts: [] as { rows: Record<string, unknown>[]; opts: unknown }[], fail: false }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      upsert: async (rows: Record<string, unknown>[], opts: unknown) => {
        if (h.fail) throw new Error('down')
        h.upserts.push({ rows, opts })
        return { error: null }
      },
    }),
  }),
}))

import { recordContactInteractions } from './interactions'

const touch = (n: number, key: string | null = `k:${n}`) => ({
  ownerProfileId: 'owner', subjectKind: 'contact' as const, subjectId: `c${n}`, channel: 'email' as const, idempotencyKey: key,
})

beforeEach(() => {
  h.upserts.length = 0
  h.fail = false
})

describe('recordContactInteractions', () => {
  it('upserts keyed rows on the idempotency key, ignoring replays, and drops keyless rows', async () => {
    const n = await recordContactInteractions([touch(1), touch(2, null), touch(3)], 'root')
    expect(n).toBe(2)
    expect(h.upserts[0]!.opts).toEqual({ onConflict: 'idempotency_key', ignoreDuplicates: true })
    expect(h.upserts[0]!.rows.map((r) => r.subject_id)).toEqual(['c1', 'c3'])
    expect(h.upserts[0]!.rows[0]).toMatchObject({ space_id: 'root', idempotency_key: 'k:1' })
  })

  it('writes in chunks of 500', async () => {
    await recordContactInteractions(Array.from({ length: 1100 }, (_, i) => touch(i)), 'root')
    expect(h.upserts.map((u) => u.rows.length)).toEqual([500, 500, 100])
  })

  it('never throws when the table is down', async () => {
    h.fail = true
    expect(await recordContactInteractions([touch(1)], 'root')).toBe(0)
  })
})
