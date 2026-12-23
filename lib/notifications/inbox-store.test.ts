import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown> & { id: string }
const m = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], broken: false, redirect: vi.fn((to: string) => { throw new Error(`to ${to}`) }) }))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: m.redirect }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'me' }))
vi.mock('@/lib/connections/matching', () => ({ getProfileSummaries: async (ids: string[]) => new Map(ids.map(id => [id, { displayName: `Name ${id}`, handle: id, avatarUrl: null }])) }))
// A small notifications table that applies the filters the store sends, including PostgREST's or().
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: () => {
  let rows = m.rows as Row[]
  const keep = (f: (r: Row) => boolean) => { rows = rows.filter(f); return q }
  const cmp = (op: string, have: unknown, want: string) => {
    if (op === 'is') return have === null
    if (have === null) return false
    return op === 'eq' ? have === want : op === 'lt' ? have! < want : op === 'gt' ? have! > want : have! <= want
  }
  const term = (r: Row, t: string) => { const [, k, op, v] = /^(\w+)\.(\w+)\."?(.*?)"?$/.exec(t)!; return cmp(op, r[k], v) }
  const orders: [string, boolean][] = []
  let limit = Infinity, count = false, patch: Record<string, unknown> | null = null
  const q = {
    select: (_: string, o?: { count?: string }) => { count = !!o?.count; return q },
    update: (p: Record<string, unknown>) => { patch = p; return q },
    eq: (k: string, v: unknown) => keep(r => r[k] === v),
    is: (k: string) => keep(r => r[k] === null),
    gt: (k: string, v: string) => keep(r => cmp('gt', r[k], v)),
    in: (k: string, vs: unknown[]) => keep(r => vs.includes(r[k])),
    not: (k: string, op: string, v: string | null) => keep(r => op === 'is' ? r[k] !== null : !v!.includes(`"${r[k]}"`)),
    or: (f: string) => { const [, a, b] = /^([^,]+),(.+)$/.exec(f)!; const second = /^and\((.+),(.+)\)$/.exec(b); return keep(r => term(r, a) || (second ? term(r, second[1]) && term(r, second[2]) : term(r, b))) },
    order: (k: string, o: { ascending: boolean }) => { orders.push([k, o.ascending]); return q },
    limit: (n: number) => { limit = n; return q },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => {
      if (m.broken) return Promise.resolve({ data: null, count: null, error: { code: 'x', message: 'down' } }).then(resolve)
      if (patch) rows.forEach(r => Object.assign(r, patch))
      const sorted = [...rows].sort((a, b) => { for (const [k, up] of orders) if (a[k] !== b[k]) return ((a[k] as string) < (b[k] as string)) === up ? -1 : 1; return 0 })
      return Promise.resolve({ data: count ? null : sorted.slice(0, limit), count: count ? rows.length : null, error: null }).then(resolve)
    },
  }
  return q
} }) }))
const { countInbox, doneNotice, loadInbox } = await import('./inbox-store')
const { inboxPath, parseInboxCursor } = await import('./inbox')
const { archiveNotice, unarchiveNotice } = await import('@/app/(main)/inbox/actions')

const NOW = new Date('2026-12-01T00:00:00Z')
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const note = (n: number, extra: Record<string, unknown> = {}) => ({ id: uid(n), type: 'event_rsvp', reference_type: null, reference_id: null, body: `b${n}`, read_at: null, created_at: `2026-11-01T00:00:${String(Math.floor(n / 4) % 60).padStart(2, '0')}+00:00`, actor_id: 'ann', snoozed_until: null, archived_at: null, ...extra })
beforeEach(() => { vi.clearAllMocks(); m.broken = false; m.rows = [] })
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f }

describe('reading a view', () => {
  it('reaches an old open notice however many newer ones are done, and pages to the end', async () => {
    m.rows = [...Array.from({ length: 120 }, (_, n) => note(n)), ...Array.from({ length: 300 }, (_, n) => note(1000 + n, { created_at: '2026-11-30T00:00:00+00:00', archived_at: 'x', read_at: 'x' }))]
    const seen: string[] = []
    let cursor = null as Parameters<typeof loadInbox>[1]
    for (let i = 0; i < 9; i++) {
      const load = await loadInbox('other', cursor, NOW)
      if (load.kind !== 'ok') throw new Error('error')
      seen.push(...load.items.map(x => x.id))
      if (!load.next) break
      cursor = parseInboxCursor(new URLSearchParams(inboxPath({ view: 'other', before: load.next }).split('?')[1]).get('before'))
      expect(cursor).toEqual(load.next)
    }
    expect(seen).toHaveLength(120)
    expect(new Set(seen).size).toBe(120)
  })
  it('splits the views and names the person behind each notice', async () => {
    m.rows = [note(1, { type: 'mention' }), note(2), note(3, { snoozed_until: '2026-12-05T00:00:00+00:00' }), note(4, { type: 'partner_invite', read_at: 'x' }), note(5, { snoozed_until: '2026-11-02T00:00:00+00:00' })]
    const ids = async (view: 'priority' | 'other' | 'snoozed') => { const l = await loadInbox(view, null, NOW); return l.kind === 'ok' ? l.items.map(x => x.id).sort() : [] }
    expect(await ids('priority')).toEqual([uid(1), uid(4)])
    expect(await ids('other')).toEqual([uid(2), uid(5)])
    expect(await ids('snoozed')).toEqual([uid(3)])
    expect(await loadInbox('snoozed', null, NOW)).toMatchObject({ items: [{ actor: { display_name: 'Name ann' } }] })
    expect(await countInbox(NOW)).toEqual({ views: { priority: 1, other: 2, snoozed: 1 }, unread: 4 })
  })
  it('says a failed read failed', async () => {
    m.broken = true
    expect(await loadInbox('other', null, NOW)).toEqual({ kind: 'error' })
    expect(await countInbox(NOW)).toBeNull()
  })
})

describe('Done and Undo', () => {
  it('comes back to the same page with Undo, which restores it unread', async () => {
    m.rows = [note(1)]
    const before = `2026-11-01T00:00:00+00:00~${uid(9)}`
    await expect(archiveNotice(form({ id: uid(1), unread: '1', view: 'other', before }))).rejects.toThrow('to /inbox')
    const url = new URL(m.redirect.mock.calls[0][0], 'https://x.test')
    expect(Object.fromEntries(url.searchParams)).toEqual({ view: 'other', before, done: uid(1), unread: '1' })
    expect(await doneNotice(uid(1))).toMatchObject({ id: uid(1), body: 'b1' })
    await expect(unarchiveNotice(form({ id: uid(1), unread: '1', view: 'other' }))).rejects.toThrow('to /inbox?view=other')
    expect(m.rows[0]).toMatchObject({ archived_at: null, read_at: null })
    expect(await doneNotice(uid(1))).toBeNull()
  })
  it('never redirects off the Inbox or changes a row for a bad id', async () => {
    m.rows = [note(1)]
    await archiveNotice(form({ id: 'nope', view: 'https://evil.test' }))
    expect(m.redirect).not.toHaveBeenCalled()
    await expect(unarchiveNotice(form({ id: uid(1), view: '//evil.test', before: 'x~y' }))).rejects.toThrow(/^to \/inbox$/)
    expect(parseInboxCursor(`2026-11-01T00:00:00+00:00",id.gt.0~${uid(1)}`)).toBeNull()
  })
})
