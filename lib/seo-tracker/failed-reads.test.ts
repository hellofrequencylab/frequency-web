import { beforeEach, describe, expect, it, vi } from 'vitest'

// A failed read is never an empty list, and never a reason to pay for a second week of checks (LIVE-4668).

const m = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, writes: [] as string[], post: vi.fn(), read: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let verb = 'select'
      let head = false
      const q: Record<string, unknown> = {}
      for (const k of ['eq', 'order', 'gte', 'limit']) q[k] = () => q
      q.select = (_: string, o?: { head?: boolean }) => { if (o?.head) head = true; return q }
      for (const k of ['upsert', 'update', 'delete']) q[k] = () => { verb = k; m.writes.push(`${table}.${k}`); return q }
      q.then = (ok: (v: unknown) => unknown) => ok(m.answers[`${table}.${head ? 'count' : verb}`] ?? { data: [], error: null, count: 0 })
      return q
    },
  }),
}))
vi.mock('./dataforseo', () => ({ dataForSeoConfigured: () => true, postRankTasks: m.post, readRankTask: m.read }))
vi.mock('./gsc', () => ({ readSearchQueries: async () => null }))

import { addCompetitor, addKeyword, deactivateKeyword, listActiveKeywords, listCompetitors, loadKeywordHistory, removeCompetitor } from './store'
import { runRankCheck } from './run'

const broken = { data: null, error: { message: 'offline' }, count: null }
const word = { id: 'k1', keyword: 'sound bath', intent: 'local', location: 'San Diego', source: 'manual' }

beforeEach(() => {
  m.answers = {}
  m.writes = []
  vi.clearAllMocks()
  vi.stubEnv('SEO_RANK_CHECK_ENABLED', 'true')
  m.post.mockResolvedValue(new Map([['c1', 'task-1']]))
})

describe('the store', () => {
  it('throws on every failed read', async () => {
    m.answers = { 'seo_competitors.select': broken, 'seo_keywords.select': broken }
    await expect(listCompetitors()).rejects.toThrow('offline')
    await expect(listActiveKeywords()).rejects.toThrow('offline')
    m.answers = { 'seo_keywords.select': { data: [word], error: null }, 'seo_rank_checks.select': broken }
    await expect(loadKeywordHistory()).rejects.toThrow('offline')
  })
  it('throws on every failed write', async () => {
    m.answers = { 'seo_competitors.upsert': broken, 'seo_competitors.delete': broken, 'seo_keywords.update': broken, 'seo_keywords.upsert': broken }
    await expect(addCompetitor('a.com', 'A')).rejects.toThrow('offline')
    await expect(removeCompetitor('c')).rejects.toThrow('offline')
    await expect(deactivateKeyword('k')).rejects.toThrow('offline')
    await expect(addKeyword('one', 'local', 'x', 'manual', 200)).rejects.toThrow('offline')
  })
  it('says full only when it is full, and does not write past an unknown count', async () => {
    m.answers = { 'seo_keywords.count': { count: 200, error: null } }
    expect(await addKeyword('one', 'local', 'x', 'manual', 200)).toBe(false)
    m.answers = { 'seo_keywords.count': broken }
    await expect(addKeyword('one', 'local', 'x', 'manual', 200)).rejects.toThrow('offline')
    expect(m.writes).toEqual([])
  })
})

describe('the weekly check', () => {
  const ready = { 'seo_keywords.select': { data: [word], error: null }, 'seo_rank_checks.upsert': { data: [{ id: 'c1', keyword_id: 'k1' }], error: null } }

  it('posts a week nobody has posted', async () => {
    m.answers = ready
    expect((await runRankCheck(() => false)).posted).toBe(1)
  })
  it('posts nothing when it cannot tell whether this week was posted', async () => {
    m.answers = { ...ready, 'seo_rank_checks.count': broken }
    await expect(runRankCheck(() => false)).rejects.toThrow('offline')
    expect(m.post).not.toHaveBeenCalled()
  })
  it('posts nothing when the week could not be recorded', async () => {
    m.answers = { ...ready, 'seo_rank_checks.upsert': broken }
    await expect(runRankCheck(() => false)).rejects.toThrow('offline')
    expect(m.post).not.toHaveBeenCalled()
  })
  it('fails out loud when the queue could not be read', async () => {
    m.answers = { ...ready, 'seo_rank_checks.select': broken }
    await expect(runRankCheck(() => false)).rejects.toThrow('offline')
  })
})
