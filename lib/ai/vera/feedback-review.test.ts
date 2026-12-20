import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guideIssues, guideRevision, verifiedRevisions } from './article-review'
import { fileCorrection } from './feedback-correction'
import { recordQuality } from './outcome-store'
import { searchPublishedHelp } from './grounding-help'

const guide = { category: 'book', slug: 'times', title: 'Hours', body: 'Select Monday.' }
const revision = guideRevision(guide)
const earlier = guideRevision({ ...guide, body: 'Select Tuesday.' })
const mocks = vi.hoisted(() => ({
  create: vi.fn(), read: vi.fn(), insert: vi.fn(), consent: vi.fn(), articles: vi.fn(),
}))
vi.mock('@/lib/support/store', () => ({ createTicket: mocks.create, getTicketForViewer: mocks.read }))
vi.mock('@/lib/help/content', () => ({
  getAllArticles: mocks.articles,
  getSearchIndex: async () => [],
  helpHref: (c: string, s: string) => '/help/' + c + '/' + s,
}))
vi.mock('@/lib/ai/help-rag', () => ({ retrieveHelpChunks: async () => [] }))
vi.mock('@/lib/help/search', () => ({ searchHelp: () => [{ href: '/help/book/times' }] }))
vi.mock('@/lib/consent/consent', () => ({ hasConsent: mocks.consent }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ insert: mocks.insert }) }),
}))
beforeEach(() => {
  vi.resetAllMocks()
  mocks.articles.mockResolvedValue([guide])
  mocks.consent.mockResolvedValue(true)
  mocks.insert.mockResolvedValue({ error: null })
  mocks.create.mockResolvedValue({ id: 'private' })
  mocks.read.mockImplementation(async () => ({
    messages: [{ authorId: 'me', authorKind: 'member', body: mocks.create.mock.calls[0][0].body }],
  }))
})

describe('Vera guide evidence', () => {
  it('cites a version of the published guide, never its internal lookup text', async () => {
    const citeGuide = vi.fn()
    await searchPublishedHelp('move my booking', { citeGuide })
    expect(citeGuide).toHaveBeenCalledWith('/help/book/times', revision)
    expect(revision).not.toBe(earlier)
    expect(revision).not.toContain('book')
    expect(verifiedRevisions([revision, earlier, revision, '/people/member'], [guide])).toEqual([revision])
    expect(verifiedRevisions(Array(7).fill(revision), [guide])).toEqual([])
  })
  it('does not store a reference or load article data without analytics consent', async () => {
    mocks.consent.mockResolvedValue(false)
    expect(await recordQuality('me', 'outdated', 'calendar', [revision])).toBe(false)
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.articles).not.toHaveBeenCalled()
  })
  it('persists only fresh guide IDs and the rating, never the sender, text or dropped references', async () => {
    await recordQuality('me', 'incorrect', 'calendar', [revision, earlier, 'MY QUESTION', revision])
    expect(mocks.insert).toHaveBeenCalledWith({ kind: 'vera_quality_v1', surface: 'vera',
      props: { topic: 'calendar', result: 'incorrect', version: 1, guides: [revision] } })
    await recordQuality('me', 'preference', 'calendar', [revision])
    expect(mocks.insert.mock.calls[1][0].props).not.toHaveProperty('guides')
  })
  it('keeps separate revisions distinct without double counting citations or rating every source as wrong', () => {
    const refs = guideIssues([
      { props: { result: 'outdated', guides: [earlier, earlier] } },
      { props: { result: 'incorrect', guides: [revision] } },
      { props: { result: 'helpful', guides: [revision] } },
      { props: { result: 'incorrect', guides: ['untrusted text'] } },
    ], [guide])
    expect(refs).toMatchObject([{ title: 'Hours', current: false, count: 1 }, { title: 'Hours', current: true, count: 1 }])
  })
})

describe('member corrections', () => {
  it('rejects empty, oversized and invalid inputs without opening a thread', async () => {
    for (const note of ['', ' ', 'x'.repeat(501)]) expect(await fileCorrection('me', 'failed', note, [])).toBeNull()
    expect(await fileCorrection('me', 'helpful', 'detail', [])).toBeNull()
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('writes only a deliberate private note plus verified public details and checks its receipt', async () => {
    expect(await fileCorrection('me', 'incorrect', 'Choose Wednesday.', [revision, 'PRIVATE', earlier]))
      .toEqual({ id: 'private', confirmed: true })
    expect(mocks.create).toHaveBeenCalledWith({ profileId: 'me', subject: 'Vera answer correction', type: 'feedback',
      body: 'Wrong information\nHours · ' + revision.split('.')[1].slice(0, 10) + '\n\nChoose Wednesday.' })
    expect(mocks.read).toHaveBeenCalledWith('private', 'me')
    expect(mocks.insert).not.toHaveBeenCalled()
  })
  it('never acknowledges a missing message, wrong author or failed read', async () => {
    mocks.read.mockResolvedValueOnce({ messages: [] })
      .mockResolvedValueOnce({ messages: [{ authorId: 'other', authorKind: 'member', body: 'Action failed\n\nRetry' }] })
      .mockRejectedValueOnce(new Error('Unavailable'))
    for (let i = 0; i < 3; i++) {
      expect(await fileCorrection('me', 'failed', 'Retry', undefined)).toEqual({ id: 'private', confirmed: false })
    }
  })
})
