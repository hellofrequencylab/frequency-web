import { beforeEach, describe, expect, it, vi } from 'vitest'

// A to-do added by hand is saved once: a double tap, two requests at the same moment, or a retry after
// the reply was lost. The table here keeps the one rule the real one brings: a primary key.
const db = vi.hoisted(() => ({
  rows: [] as { id: string; status: string; title: string }[],
  loseReply: false,
  readsWait: null as Promise<void> | null,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        in: async (_: string, ids: string[]) => {
          const data = db.rows.filter((r) => ids.includes(r.id))
          await db.readsWait
          return { data, error: null }
        },
      }),
      insert: ([row]: { id: string; status: string; title: string }[]) => ({
        select: () => ({
          maybeSingle: async () => {
            if (db.rows.some((r) => r.id === row!.id)) return { data: null, error: { code: '23505' } }
            db.rows.push({ ...row! })
            if (db.loseReply) throw new Error('reply lost')
            return { data: { id: row!.id }, error: null }
          },
        }),
      }),
    }),
  }),
}))

import { createTask } from './tasks'

const add = (over: Record<string, unknown> = {}, space = 'space-1') =>
  createTask({ createdBy: 'me', title: 'Call venue', planId: 'plan-1', once: true, ...over }, space)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-05T10:00:58Z'))
  db.rows = []
  db.loseReply = false
  db.readsWait = null
  return () => vi.useRealTimers()
})

describe('adding a to-do once', () => {
  it('answers a second send with the saved to-do, across the minute', async () => {
    const first = await add()
    expect(first?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/)
    vi.setSystemTime(new Date('2027-01-05T10:01:20Z'))
    expect(await add()).toEqual({ id: first!.id, repeated: true })
    expect(db.rows).toHaveLength(1)
  })

  it('writes one row when two sends read before either writes', async () => {
    let release = () => {}
    db.readsWait = new Promise((resolve) => { release = resolve })
    const both = Promise.all([add(), add()])
    release()
    const out = await both
    expect(db.rows).toHaveLength(1)
    expect(new Set(out.map((r) => r?.id)).size).toBe(1)
    expect(out.filter((r) => r?.repeated)).toHaveLength(1)
  })

  it('finds the row a lost reply had already saved', async () => {
    db.loseReply = true
    expect(await add()).toBeNull()
    db.loseReply = false
    expect(await add()).toEqual({ id: db.rows[0]!.id, repeated: true })
    expect(db.rows).toHaveLength(1)
  })

  it('keeps different work apart: another line, day, project, person or Space', async () => {
    for (const r of [add(), add({ title: 'Call band' }), add({ dueAt: '2027-01-09T12:00:00Z' }), add({ planId: 'plan-2' }), add({ createdBy: 'you' }), add({}, 'space-2')]) {
      expect(await r).not.toHaveProperty('repeated')
    }
    expect(db.rows).toHaveLength(6)
  })

  it('adds it again once the first is done, or after a few minutes', async () => {
    await add()
    db.rows[0]!.status = 'done'
    expect(await add()).not.toHaveProperty('repeated')
    vi.setSystemTime(new Date('2027-01-05T10:05:00Z'))
    expect(await add()).not.toHaveProperty('repeated')
    expect(db.rows).toHaveLength(3)
  })
})
