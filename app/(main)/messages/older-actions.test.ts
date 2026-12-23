import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown> & { id: string; created_at: string }
const m = vi.hoisted(() => ({ me: 'me' as string | null, tables: {} as Record<string, Record<string, unknown>[]>, broken: '' }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => m.me }))
// A small table that really applies the keyset filter, the order and the limit, so a wrong page shows up.
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  rpc: async () => ({ data: [{ id: 'ann', display_name: 'Ann', handle: 'ann', avatar_url: null, is_admin: false }], error: null }),
  from: (table: string) => {
    let rows = [...(m.tables[table] ?? [])] as Row[]
    let limit = Infinity
    const orders: ('created_at' | 'id')[] = []
    const out = () => ({ data: m.broken === table ? null : rows.sort((a, b) => { for (const k of orders) if (a[k] !== b[k]) return a[k] < b[k] ? 1 : -1; return 0 }).slice(0, limit), error: m.broken === table ? { message: 'down' } : null })
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { rows = rows.filter(r => r[k] === v); return q },
      in: (k: string, vs: unknown[]) => { rows = rows.filter(r => vs.includes(r[k])); return q },
      or: (f: string) => { const [, at, id] = /^created_at\.lt\."(.+?)",and\(created_at\.eq\.".+?",id\.lt\.(.+)\)$/.exec(f)!; rows = rows.filter(r => r.created_at < at || (r.created_at === at && r.id < id)); return q },
      order: (k: 'created_at' | 'id') => { orders.push(k); return q },
      limit: (n: number) => { limit = n; return q },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(out()).then(resolve),
    }
    return q
  },
}) }))
import { loadOlderDmMessages, loadOlderRoomMessages } from './older-actions'
import { beforeCursor, oldestOf } from '@/lib/messages/older'

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
// Three messages share every instant, so page edges fall inside a tie.
const at = (n: number) => `2026-01-01T00:${String(Math.floor(n / 180)).padStart(2, '0')}:${String(Math.floor(n / 3) % 60).padStart(2, '0')}.123456+00:00`
beforeEach(() => {
  m.me = 'me'; m.broken = ''
  m.tables = {
    messages: Array.from({ length: 250 }, (_, n) => ({ id: uid(n), created_at: at(n), conversation_id: 'c', sender_id: 'me', body: String(n) })),
    conversation_participants: [{ conversation_id: 'c', profile_id: 'me' }],
    rooms: [{ id: 'pub', visibility: 'public' }, { id: 'chan', visibility: 'channel' }],
    room_members: [{ room_id: 'pub', profile_id: 'me' }],
    room_messages: [{ id: uid(1), created_at: at(1), room_id: 'pub', author_id: 'ann', body: 'a' }, { id: uid(2), created_at: at(2), room_id: 'pub', author_id: 'gone', body: 'b' }, { id: uid(3), created_at: at(3), room_id: 'chan', author_id: 'gone', body: 'c' }],
    profiles: [{ id: 'gone', display_name: 'Gone', handle: 'gone', avatar_url: null }],
  }
})
const top = { created_at: at(249), id: uid(249) }
const data = <T,>(r: { data: T } | { error: string }): T => { if ('error' in r) throw new Error(r.error); return r.data }

describe('older direct messages', () => {
  it('walks back to the first message with no repeat and no gap', async () => {
    const seen: string[] = []
    let before = top, more = true
    while (more) {
      const page = data(await loadOlderDmMessages('c', before))
      expect(page.messages.length).toBeLessThanOrEqual(100)
      seen.unshift(...page.messages.map(x => x.body))
      before = oldestOf(page.messages)!
      more = page.hasMore
    }
    expect(seen).toEqual(Array.from({ length: 249 }, (_, n) => String(n)))
  })
  it('gives nothing to someone who left, is signed out, or sends a cursor that is not one', async () => {
    m.tables.conversation_participants = []
    expect(await loadOlderDmMessages('c', top)).toEqual({ error: 'You are no longer in this conversation.' })
    m.me = null
    expect(await loadOlderDmMessages('c', top)).toHaveProperty('error')
    m.me = 'me'
    expect(await loadOlderDmMessages('c', { created_at: '2026-01-01T00:00:00Z",id.gt.0', id: uid(1) })).toHaveProperty('error')
    expect(beforeCursor({ created_at: at(1), id: '1),or(id.gt.0' })).toBeNull()
  })
  it('says a failed read failed, never that the conversation starts here', async () => {
    m.broken = 'messages'
    expect(await loadOlderDmMessages('c', top)).toEqual({ error: 'Older messages could not be loaded. Try again.' })
  })
})

describe('older room messages', () => {
  it('names members from the roster and past authors from their profile', async () => {
    expect(data(await loadOlderRoomMessages('pub', top)).messages.map(x => x.author?.display_name)).toEqual(['Ann', 'Gone'])
  })
  it('asks the page\'s own question: a member or an open Channel reads, anyone else does not', async () => {
    m.tables.room_members = []
    expect(await loadOlderRoomMessages('pub', top)).toEqual({ error: 'Join this room to read it.' })
    expect(data(await loadOlderRoomMessages('chan', top)).messages).toHaveLength(1)
    expect(await loadOlderRoomMessages('hidden', top)).toHaveProperty('error')
  })
})
