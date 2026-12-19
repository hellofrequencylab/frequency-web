import { beforeEach, describe, expect, it, vi } from 'vitest'
import { executeConfirmedTool } from './vera/execute'
import { claimMembersDueForSummary, getMemberContext, mergeFacts, reviewMyMemory, reviseMyMemory, writeDigest } from './memory'
import { summarizeVeraMemory } from './memory-summary'

function snapshot(id = 'self', count = 1) {
  return {
    profile_id: id, updated_at: '2026-01-01T00:00:00.000Z', interaction_count: count,
    facts: { goals: ['Weekdays'] }, milestones: {}, summary: 'Old note', last_summarized_at: null,
  }
}
const store = vi.hoisted(() => ({
  consent: true, reject: false, failRead: false, attempts: 0, rows: [] as ReturnType<typeof snapshot>[],
  beforeRead: () => {}, beforeWrite: () => {},
}))
vi.mock('@/lib/consent/consent', () => ({ hasConsent: async () => store.consent }))
vi.mock('@/lib/ai/usage', async original => ({ ...await original<object>(), aiAvailable: async () => false }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'profiles') return {
        update: () => ({ eq: (_key: string, id: string) => ({
          select: async () => ({ data: store.rows.filter(r => r.profile_id === id).map(() => ({ id })) }),
        }) }),
      }
      if (table !== 'ai_member_context') throw new Error('Unexpected storage')
      const filters: Record<string, string> = {}
      const filtered = () => store.rows.filter(row => Object.entries(filters).every(([key, value]) =>
        row[key as keyof typeof row] === value))
      const operation = (patch: Record<string, unknown> | null) => ({
        eq(key: string, value: string) { filters[key] = value; return this },
        async select() {
          store.attempts++
          store.beforeWrite()
          if (store.reject) return { error: { message: 'Inert error' } }
          const rows = filtered()
          if (patch) rows.forEach(row => Object.assign(row, patch))
          else store.rows = store.rows.filter(row => !rows.includes(row))
          return { data: rows }
        },
      })
      return {
        select() { return this },
        order() { return this },
        eq(key: string, value: string) { filters[key] = value; return this },
        async maybeSingle() {
          store.beforeRead()
          return store.failRead ? { data: null, error: { message: 'Inert failure' } } : { data: filtered()[0] ?? null }
        },
        async limit(n: number) { return { data: store.rows.slice(0, n) } },
        async range(a: number, b: number) { return { data: store.rows.slice(a, b + 1) } },
        update: operation,
        delete: () => operation(null),
        async upsert(row: ReturnType<typeof snapshot>, opts: { ignoreDuplicates: boolean; count: string }) {
          store.attempts++
          store.beforeWrite()
          if (store.reject || !opts.ignoreDuplicates || opts.count !== 'exact') return { error: { message: 'Inert failure' } }
          if (store.rows.some(v => v.profile_id === row.profile_id)) return { count: 0 }
          store.rows.push(row)
          return { count: 1 }
        },
      }
    },
  }),
}))
const save = (fact = 'Saturday') => executeConfirmedTool('self', 'remember_fact', { fact, category: 'goals' })
beforeEach(() => {
  Object.assign(store, { consent: true, reject: false, failRead: false, attempts: 0, rows: [], beforeRead: () => {}, beforeWrite: () => {} })
})

describe('verified persistence', () => {
  it('discards a personal welcome if permission changes during a read', async () => {
    store.rows = [snapshot()]
    store.beforeRead = () => { store.consent = false }
    expect(await getMemberContext('self')).toBeNull()
  })
  it('requires an affected profile before acknowledging an edit', async () => {
    const edit = () => executeConfirmedTool('self', 'set_profile_field', { field: 'display_name', value: 'Test Member' })
    store.rows = [snapshot('someone-else')]
    expect((await edit()).ok).toBe(false)
    store.rows.push(snapshot())
    expect((await edit()).ok).toBe(true)
  })
  it('confirms a committed save once and exposes its origin', async () => {
    expect((await save()).ok).toBe(true)
    expect((await save()).ok).toBe(true)
    expect(store.attempts).toBe(1)
    expect((await reviewMyMemory('self'))?.entries[0]).toMatchObject({ origin: { source: 'chat' }, value: 'Saturday' })
  })
  it('M1 rejects errors on both first save and later updates', async () => {
    store.reject = true
    expect((await save()).ok).toBe(false)
    store.rows = [snapshot()]
    expect((await save()).ok).toBe(false)
    expect(store.attempts).toBe(2)
  })
  it('M2 read failures cannot overwrite facts', async () => {
    store.failRead = true
    expect((await save()).ok).toBe(false)
    expect(store.attempts).toBe(0)
  })
  it('M3 the pure merge retains the newest candidate but storage requests a choice before losing anything', async () => {
    const row = snapshot()
    row.facts.goals = Array.from({ length: 25 }, (_, i) => String(i))
    store.rows = [row]
    expect(mergeFacts(row.facts, { goals: ['new'] }).goals).toContain('new')
    expect(await save()).toMatchObject({ ok: false, error: expect.stringMatching(/full/) })
    expect(store.attempts).toBe(0)
  })
  it('refuses collisions with newer saves and never resurrects a cleared snapshot', async () => {
    store.beforeWrite = () => { store.rows = [snapshot()] }
    expect((await save()).ok).toBe(false)
    store.beforeWrite = () => { store.rows = [snapshot()]; store.rows[0].updated_at = '2026-02-01T00:00:00Z' }
    expect((await save()).ok).toBe(false)
    expect(store.rows[0].facts.goals).toEqual(['Weekdays'])
    store.beforeWrite = () => { store.rows = [] }
    expect((await save()).ok).toBe(false)
    expect(store.rows).toHaveLength(0)
  })
  it('accepts only a known field and an existing integer position for corrections', async () => {
    store.rows = [snapshot()]
    const edit = { kind: 'edit', revision: store.rows[0].updated_at, field: 'goals', index: 0, value: 'Later' } as const
    for (const index of [-1, 0.5, 1, '0' as unknown as number]) {
      expect((await reviseMyMemory('self', { ...edit, index })).ok).toBe(false)
    }
    expect((await reviseMyMemory('self', { ...edit, field: 'unknown' as 'goals' })).ok).toBe(false)
    expect(store.rows).toEqual([snapshot()])
  })
  it('rejects stale edits and invalidates summaries on correction', async () => {
    store.rows = [snapshot()]
    const edit = { kind: 'edit', revision: store.rows[0].updated_at, field: 'goals', index: 0, value: 'Thursday' } as const
    expect((await reviseMyMemory('self', edit)).ok).toBe(true)
    expect(store.rows[0].facts.goals).toEqual(['Thursday'])
    expect(store.rows[0].summary).toBeNull()
    expect((await reviseMyMemory('self', edit)).ok).toBe(false)
    expect((await writeDigest('self', { summary: 'stale', facts: {} }, { revision: edit.revision, interactionCount: 1 })).ok).toBe(false)
  })
  it('off permits inspection, removal and erase only for the intended row', async () => {
    store.rows = [snapshot(), snapshot('other')]
    store.consent = false
    const revision = store.rows[0].updated_at
    expect((await reviseMyMemory('self', { revision, kind: 'edit', field: 'goals', index: 0, value: 'x' })).ok).toBe(false)
    expect((await reviseMyMemory('self', { revision, kind: 'forget', field: 'goals', index: 0 })).ok).toBe(true)
    expect((await reviewMyMemory('self'))?.entries).toEqual([])
    expect((await reviseMyMemory('self', { revision: store.rows[0].updated_at, kind: 'clear' })).ok).toBe(true)
    expect(store.rows).toEqual([snapshot('other')])
  })
  it('B1 pages beyond idle members and preserves every member-approved fact', async () => {
    store.rows = [...Array.from({ length: 260 }, (_, i) => snapshot(String(i))), snapshot('due', 26)]
    store.rows[260].facts.goals = Array.from({ length: 20 }, (_, i) => String(i))
    expect(await summarizeVeraMemory()).toMatchObject({ due: 1, compressed: 1, errors: 0 })
    expect(store.rows[260].facts.goals).toHaveLength(20)
    expect((await summarizeVeraMemory()).due).toBe(0)
    expect(await claimMembersDueForSummary(0)).toHaveLength(0)
  })
  it('B2 counts a rejected write as a failure', async () => {
    store.rows = [snapshot('due', 26)]
    store.reject = true
    expect(await summarizeVeraMemory()).toMatchObject({ due: 1, compressed: 0, errors: 1 })
    expect(store.attempts).toBe(1)
  })
})
