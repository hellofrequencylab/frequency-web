import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RECIPES, runRecipe } from './recipes'

const SPACE = '46c97de4-5983-4912-b33d-335312b699a2'
const NOW = '2026-12-20T01:00:00.000Z' // Dec 19 at 5pm Pacific
const listed = { title: 'Open Studio', slug: 'open-studio', starts_at: '2026-12-19T18:00:00Z', time_zone: 'America/Los_Angeles' }
const evidence = vi.hoisted(() => vi.fn())
vi.mock('@/lib/spaces/analytics', () => ({ getSpaceProfileEvidence: evidence }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }))

type Read = { table: string; filters: unknown[][] }
let reads: Read[]
let counts: (number | null)[]
let hosted: Record<string, unknown>
let visibility: string
let type: string
let failedTable: string
let events: (typeof listed)[]

function from(table: string) {
  const filters: unknown[][] = []
  reads.push({ table, filters })
  const chain: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'in', 'lt', 'gt', 'gte', 'or', 'is', 'not', 'order', 'limit', 'maybeSingle']) {
    chain[op] = (...args: unknown[]) => { filters.push([op, ...args]); return chain }
  }
  chain.then = (resolve: (value: unknown) => void) => {
    const error = table === failedTable ? { message: 'private data from backend' } : null
    if (table === 'spaces') return resolve({ data: { id: SPACE, visibility, type, ...hosted }, error })
    const count = counts.length ? counts.shift() : events.length
    resolve({ data: events, count, error })
  }
  return chain
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  reads = []
  hosted = {}
  counts = []
  visibility = 'network'
  type = 'space'
  failedTable = ''
  events = []
  evidence.mockReset().mockResolvedValue({ profileViews: 5, ctaClicks: 2 })
})

afterEach(() => vi.useRealTimers())

async function lines(id: string): Promise<string[]> {
  const result = await runRecipe(SPACE, id)
  if (!result.ok) throw new Error(result.error)
  expect(result.title).toBe(RECIPES.find(r => r.id === id)?.title)
  expect(result.lines.length).toBeLessThanOrEqual(8)
  return result.lines
}

describe('Space workflows', () => {
  it('rejects invalid identifiers and unavailable scopes before loading activity', async () => {
    expect((await runRecipe(SPACE, 'toString')).ok).toBe(false)
    expect((await runRecipe('not-a-space', 'today')).ok).toBe(false)
    expect(reads).toHaveLength(0)
    failedTable = 'spaces'
    expect((await runRecipe(SPACE, 'today')).ok).toBe(false)
    expect(reads).toHaveLength(1)
    expect(reads[0].filters).toEqual(expect.arrayContaining([
      ['eq', 'id', SPACE], ['eq', 'is_sandbox', false], ['eq', 'status', 'active'],
    ]))
  })

  it('scopes every secondary read and uses count-only requests outside the public roundup', async () => {
    for (const recipe of RECIPES) {
      reads = []
      counts = [1, 1, 1]
      events = [listed]
      const report = await lines(recipe.id)
      expect(report.join(' ')).not.toContain(SPACE)
      expect(reads[0].table).toBe('spaces')
      for (const { filters } of reads.slice(1)) {
        expect(filters).toContainEqual(['eq', 'space_id', SPACE])
        if (recipe.id !== 'local-pulse') expect(filters).toContainEqual(['select', 'id', { count: 'exact', head: true }])
      }
    }
    expect(evidence).toHaveBeenCalledWith(SPACE, 14)
  })

  it('includes tasks in progress and uses adjacent time windows', async () => {
    counts = [2, 3, 0]
    const report = await lines('today')
    expect(report[0]).toContain('Overdue open tasks: 2. Due in the next 24 hours: 3.')
    expect(report[2]).toContain('oldest overdue')
    expect(reads[1].filters).toContainEqual(['in', 'status', ['open', 'doing']])
    expect(reads[1].filters).toContainEqual(['lt', 'due_at', NOW])
    expect(reads[2].filters).toContainEqual(['gte', 'due_at', NOW])
    expect(reads[2].filters).toContainEqual(['lt', 'due_at', '2026-12-21T01:00:00.000Z'])
  })

  it('flags partial delivery risk, protects failures and distinguishes missing data from zero', async () => {
    counts = [1, 2, 3]
    expect((await lines('email-queue'))[1]).toContain('partial sends')
    counts = [0, null, 3]
    expect((await runRecipe(SPACE, 'email-queue')).ok).toBe(false)
    failedTable = 'campaigns'
    const result = await runRecipe(SPACE, 'today')
    expect(result.ok).toBe(false)
    expect(JSON.stringify(result)).not.toContain('private data')
  })

  it('returns the actual next 14 days in local time and includes only public listing fields', async () => {
    events = [
      { ...listed, title: 'Past event', starts_at: '2026-12-19T16:59:00Z' },
      { ...listed, title: 'Too late', starts_at: '2027-01-02T17:00:00Z' },
      { ...listed, title: 'Later event', starts_at: '2027-01-02T16:59:00Z' },
      listed,
    ]
    const report = await lines('local-pulse')
    expect(report[0]).toBe('Public events starting in the next 14 days: 2.')
    expect(report[1]).toBe('Check the public calendar before sharing a roundup.')
    expect(report[2]).toMatch(/Dec 19.*6:00 PM.*Open Studio.*\/events\/open-studio/)
    expect(report[3]).toContain('Later event')
    expect(reads[1].filters).toEqual(expect.arrayContaining([
      ['eq', 'status', 'published'], ['eq', 'visibility', 'public'], ['eq', 'is_cancelled', false], ['is', 'removed_at', null],
      ['eq', 'spaces.visibility', 'network'], ['eq', 'spaces.status', 'active'], ['eq', 'spaces.is_sandbox', false],
      ['limit', 200],
    ]))
  })

  it('does not print contact-like titles, unsafe routes, or more than five public listings', async () => {
    events = Array.from({ length: 9 }, () => ({ ...listed, title: 'private@example.org', slug: '../profile' }))
    events[1] = { ...listed, title: 'Call 555-555-5555', slug: 'call-555-555-5555' }
    const report = await lines('local-pulse')
    expect(report).toHaveLength(8)
    expect(report.join(' ')).not.toMatch(/555|private|profile/)
    counts = [210]
    expect((await runRecipe(SPACE, 'local-pulse')).ok).toBe(false)
  })

  it('never exposes a private calendar or root tenant as a public roundup', async () => {
    visibility = 'private'
    expect((await runRecipe(SPACE, 'local-pulse')).ok).toBe(false)
    visibility = 'network'
    type = 'root'
    expect((await runRecipe(SPACE, 'local-pulse')).ok).toBe(false)
    expect(reads.map(r => r.table)).toEqual(['spaces', 'spaces'])
  })

  it('separates draft and published host moments', async () => {
    counts = [0, 2]
    expect((await lines('host-moments'))[1]).toContain('older draft')
    expect(reads[1].filters).toContainEqual(['eq', 'visibility', 'public'])
    expect(reads[2].filters).toContainEqual(['eq', 'status', 'draft'])
  })

  it('keeps scan and follow totals separate from local reach and consent', async () => {
    counts = [3, 1]
    expect((await lines('local-saturation'))[2]).toContain('no scans')
    counts = [4, 3]
    expect((await lines('neighborhood-activation'))[1]).toContain('permission')
    counts = [0, 1]
    expect((await runRecipe(SPACE, 'local-saturation')).ok).toBe(false)
  })

  it('does not infer ad attribution from profile metrics or replace missing tracking with zero', async () => {
    expect((await lines('paid-ads'))[1]).toContain('unavailable')
    evidence.mockResolvedValue({ profileViews: 8, ctaClicks: null })
    expect((await runRecipe(SPACE, 'paid-ads')).ok).toBe(false)
  })

  it('checks the public website before legacy pages and returns only totals', async () => {
    hosted = {
      websitePublished: true, wornTheme: 'new-world',
      published: { theme: 'NewWorld', pages: [{
        slug: 'home', label: 'Home', comments: [], doc: { root: {}, content: [] },
        seo: { title: 'Private test marker', description: '  ' },
      }] },
    }
    const report = await lines('site-improvement')
    expect(report[0]).toContain('published version: 1. Empty search titles: 0. Empty search descriptions: 1.')
    expect(report.join(' ')).not.toContain('Private test marker')
    expect(reads).toHaveLength(1)
    expect(JSON.stringify(reads)).toContain('websiteEditor->published')
    expect(JSON.stringify(reads)).not.toMatch(/draft|versions|space_private_state/)
    hosted.websitePublished = false
    expect((await runRecipe(SPACE, 'site-improvement')).ok).toBe(false)
    hosted.websitePublished = true
    hosted.wornTheme = 'bold'
    expect((await runRecipe(SPACE, 'site-improvement')).ok).toBe(false)
  })

  it('checks the active private kit instead of a stale editor snapshot for its owner only', async () => {
    hosted = { slug: 'danieltyack', websitePublished: true, wornTheme: 'daniel-tyack', published: { theme: 'NewWorld' } }
    const result = await lines('site-improvement')
    expect(result[0]).toContain('Theme pages: 7. Empty search titles: 0. Empty search descriptions: 0.')
    expect(result.join(' ')).not.toMatch(/Daniel|maker|healer|NewWorld/i)
    hosted.slug = 'another-space'
    expect((await runRecipe(SPACE, 'site-improvement')).ok).toBe(false)
  })

  it('does not call a missing editor record a healthy site', async () => {
    expect((await runRecipe(SPACE, 'site-improvement')).ok).toBe(false)
    counts = [6, 0, 4]
    expect((await lines('site-improvement'))[1]).toContain('Summarize')
  })
})
