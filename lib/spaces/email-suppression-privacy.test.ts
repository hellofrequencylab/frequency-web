import { beforeEach, describe, expect, it, vi } from 'vitest'

// PRIVACY: a Space's opt-out list must never show a platform-wide opt-out for somebody the Space does
// not already hold as a contact, and must fail closed when that cannot be checked.

type Row = { id: string; space_id: string | null; email: string; reason: string; created_at: string }
const db = vi.hoisted(() => ({
  rows: [] as unknown[],
  contacts: [] as { space_id: string; email: string }[],
  contactError: false,
  unionReads: 0,
}))

vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner', webRole: 'none' }) }))
vi.mock('./store', () => ({ getSpaceById: async () => ({ id: 'space-1' }) }))
vi.mock('./entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: true }) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      let space: string | null = null
      let or = ''
      let window: [number, number] = [0, Infinity]
      const q = {
        select: () => q,
        order: () => q,
        eq: (_: string, v: string) => ((space = v), q),
        or: (f: string) => ((or = f), q),
        limit: (n: number) => ((window = [0, n - 1]), q),
        range: (a: number, b: number) => ((window = [a, b]), q),
        then(resolve: (r: unknown) => unknown) {
          if (table === 'contacts') {
            if (db.contactError) return Promise.resolve(resolve({ data: null, error: { message: 'down' } }))
            const asked = [...or.matchAll(/email\.ilike\."([^"]+)"/g)].map((m) => m[1])
            const data = db.contacts.filter((c) => c.space_id === space && asked.includes(c.email.toLowerCase()))
            return Promise.resolve(resolve({ data, error: null }))
          }
          if (or) db.unionReads += 1
          const data = (db.rows as Row[])
            .filter((r) => (or ? r.space_id === null || r.space_id === 'space-1' : r.space_id === space))
            .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
            .slice(window[0], window[1] + 1)
          return Promise.resolve(resolve({ data, error: null }))
        },
      }
      return q
    },
  }),
}))

import { listSpaceSuppressions } from './email-analytics'

const row = (id: string, space: string | null, email: string, minute = 0): Row => ({
  id, space_id: space, email, reason: 'unsubscribe',
  created_at: new Date(Date.UTC(2026, 5, 1) + minute * 60_000).toISOString(),
})

beforeEach(() => {
  db.rows = []
  db.contacts = []
  db.contactError = false
  db.unionReads = 0
})

describe('listSpaceSuppressions privacy', () => {
  it('shows a global row only for this Space’s own contact, ignoring case', async () => {
    db.rows = [row('own', 'space-1', 'mine@x.com'), row('g1', null, 'ada@x.com'), row('g2', null, 'stranger@x.com')]
    db.contacts = [{ space_id: 'space-1', email: 'Ada@X.com' }, { space_id: 'space-2', email: 'stranger@x.com' }]
    const list = await listSpaceSuppressions('space-1')
    expect(list.map((s) => s.id).sort()).toEqual(['g1', 'own'])
    expect(list.find((s) => s.id === 'g1')?.isGlobal).toBe(true)
  })

  it('shows only the Space’s own rows when the contact check cannot be read', async () => {
    db.rows = [row('own', 'space-1', 'mine@x.com'), row('g1', null, 'ada@x.com', 5)]
    db.contacts = [{ space_id: 'space-1', email: 'ada@x.com' }]
    db.contactError = true
    expect((await listSpaceSuppressions('space-1')).map((s) => s.id)).toEqual(['own'])
  })

  it('hidden global rows do not use up the limit, across pages', async () => {
    db.rows = [
      ...Array.from({ length: 700 }, (_, i) => row(`g${i}`, null, `s${i}@x.com`, 1000 + i)),
      row('old-own', 'space-1', 'mine@x.com', 1),
      row('old-global', null, 'ada@x.com', 2),
    ]
    db.contacts = [{ space_id: 'space-1', email: 'ada@x.com' }]
    expect((await listSpaceSuppressions('space-1', 2)).map((s) => s.id)).toEqual(['old-global', 'old-own'])
    expect(db.unionReads).toBe(2)
  })

  it('still shows the Space’s own rows behind a global list longer than the scan', async () => {
    db.rows = [
      ...Array.from({ length: 5100 }, (_, i) => row(`g${i}`, null, `s${i}@x.com`, 1000 + i)),
      row('old-own', 'space-1', 'mine@x.com', 1),
    ]
    expect((await listSpaceSuppressions('space-1')).map((s) => s.id)).toEqual(['old-own'])
  })
})
