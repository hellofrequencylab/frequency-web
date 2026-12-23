import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Search tab's edits say what happened (LIVE-4668): a full list, a bad website and a failed write each
// answer in words, and a refused caller never reaches the store.

const m = vi.hoisted(() => ({ guard: vi.fn(), addKeyword: vi.fn(), deactivate: vi.fn(), addCompetitor: vi.fn(), remove: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: m.guard }))
vi.mock('next/cache', () => ({ revalidatePath: m.refresh }))
vi.mock('@/lib/seo-tracker/store', () => ({ addKeyword: m.addKeyword, deactivateKeyword: m.deactivate, addCompetitor: m.addCompetitor, removeCompetitor: m.remove }))

import { addSeoCompetitorAction, addSeoKeywordAction, removeSeoCompetitorAction, removeSeoKeywordAction } from './seo-actions'

const form = (fields: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}
const ID = '0b7a4c1e-5f1d-4b43-9d5c-2f5a8f1f0a11'

beforeEach(() => {
  vi.clearAllMocks()
  m.guard.mockResolvedValue({ profileId: 'staff' })
  m.addKeyword.mockResolvedValue(true)
})

describe('the watch list', () => {
  it('saves each keyword once', async () => {
    expect(await addSeoKeywordAction(form({ keywords: 'Sound Bath\nsound  bath, breathwork', intent: 'local' }))).toEqual({})
    expect(m.addKeyword.mock.calls.map((c) => c[0])).toEqual(['sound bath', 'breathwork'])
  })
  it('says how many did not fit when the list is full', async () => {
    m.addKeyword.mockResolvedValueOnce(true).mockResolvedValue(false)
    const { error } = await addSeoKeywordAction(form({ keywords: 'one\ntwo\nthree', intent: 'local' }))
    expect(error).toContain('full at 200 keywords, so 2 were not added')
    expect(m.refresh).toHaveBeenCalled() // the first one did save
  })
  it('says a failed save failed, not that the list is full', async () => {
    m.addKeyword.mockRejectedValue(new Error('offline'))
    const { error } = await addSeoKeywordAction(form({ keywords: 'one', intent: 'local' }))
    expect(error).toContain('could not save every keyword')
    expect(error).not.toContain('offline')
  })
  it('refuses nothing usable and more than fifty, before writing', async () => {
    expect((await addSeoKeywordAction(form({ keywords: ' , a', intent: 'local' }))).error).toContain('at least one keyword')
    const many = Array.from({ length: 51 }, (_, i) => `word ${i}`).join('\n')
    expect((await addSeoKeywordAction(form({ keywords: many, intent: 'local' }))).error).toContain('up to 50 keywords')
    expect(m.addKeyword).not.toHaveBeenCalled()
  })
  it('says when a keyword could not be dropped', async () => {
    m.deactivate.mockRejectedValue(new Error('offline'))
    expect((await removeSeoKeywordAction(ID)).error).toContain('could not stop watching')
    expect((await removeSeoKeywordAction('nope')).error).toContain('not found')
  })
})

describe('the competitor list', () => {
  it('answers a bad website in words instead of the error page', async () => {
    expect(await addSeoCompetitorAction(form({ domain: 'not a site', label: '' }))).toEqual({ error: 'Enter a website like example.com.' })
    expect(m.addCompetitor).not.toHaveBeenCalled()
  })
  it('saves a pasted address under its own name when none is given', async () => {
    expect(await addSeoCompetitorAction(form({ domain: 'https://www.Example.com/about', label: '' }))).toEqual({})
    expect(m.addCompetitor).toHaveBeenCalledWith('example.com', 'example.com')
  })
  it('says when a competitor could not be removed', async () => {
    m.remove.mockRejectedValue(new Error('offline'))
    expect((await removeSeoCompetitorAction(ID)).error).toContain('could not remove')
  })
})

it('lets nobody without access near the store', async () => {
  m.guard.mockRejectedValue(new Error('denied'))
  await expect(addSeoKeywordAction(form({ keywords: 'one' }))).rejects.toThrow('denied')
  await expect(removeSeoKeywordAction(ID)).rejects.toThrow('denied')
  await expect(addSeoCompetitorAction(form({ domain: 'example.com' }))).rejects.toThrow('denied')
  await expect(removeSeoCompetitorAction(ID)).rejects.toThrow('denied')
  for (const f of [m.addKeyword, m.deactivate, m.addCompetitor, m.remove]) expect(f).not.toHaveBeenCalled()
})
