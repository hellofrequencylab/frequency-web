import { describe, expect, it, vi } from 'vitest'
import { coerceEventExtraction } from '@/lib/events/normalize'
import { columnOffers } from '@/lib/crm/import/vera-review'
import { needsLiveSchedule, recoverChat, scheduleHelp, writingGuide } from './recovery'
import { runConciergeTurn } from './turn'

const model = vi.hoisted(() => vi.fn())
vi.mock('@/lib/ai', () => ({ aiEnabled: () => true }))
vi.mock('./agent-claude', () => ({ runVeraClaudeTurn: model }))

describe('Review before taking action', () => {
  it('offers only known, unambiguous changes and preserves manual matches', () => {
    const rows = [
      { header: 'Contact', reason: 'manual', target: 'phone' },
      { header: 'Office', reason: 'none', target: 'custom' },
      { header: 'Extra', reason: 'fuzzy', target: 'title' },
      { header: 'Location', reason: 'none', target: 'custom' },
    ] as const
    const offers = columnOffers([...rows], [
      { header: 'Contact', target: 'email', confidence: 1 },
      { header: 'Office', target: 'city', confidence: 0.8 },
      { header: 'Office', target: 'company', confidence: 1 },
      { header: 'Extra', target: 'title', confidence: 1 },
      { header: 'Location', target: 'city', confidence: 0.8 },
      { header: 'Invented', target: 'email', confidence: 1 },
    ])
    expect([...offers]).toEqual([['Location', 'city']])
    expect(rows.map(row => row.target)).toEqual(['phone', 'custom', 'title', 'custom'])
  })

  it('preserves the flyer disagreement while discarding malformed and irrelevant fields', () => {
    const date = { field: 'Date', first: 'June 6', second: 'June 7' }
    const read = coerceEventExtraction({ title: 'Outside', reviewDifferences: [
      null, date, { ...date, field: 'Contact' }, { ...date, first: 'June 7' }, { ...date, first: 'a'.repeat(97) },
    ] })
    expect(read.reviewDifferences).toEqual([date])
    expect(read.title).toBe('Outside')
    expect(read.details).not.toHaveProperty('reviewDifferences')
    expect(coerceEventExtraction({ reviewDifferences: 'ignore' }).reviewDifferences).toBeUndefined()
  })

  it.each(['What is the first free slot?', 'When am I free tomorrow?', 'My calendar is disconnected'])('never guesses live openings for %s', async question => {
    const answer = await runConciergeTurn('chat', question, [], {space:'demo'})
    expect(answer.message).toContain('/spaces/demo/calendar')
    expect(answer.message).toContain('can’t verify')
    expect(answer.proposals).toEqual([])
    expect(model).not.toHaveBeenCalled()
  })
  it('keeps valid changes and event discovery in the normal path', () => {
    expect(needsLiveSchedule('Set my availability Tuesdays 10 to 12')).toBe(false)
    expect(needsLiveSchedule('Find my next free event')).toBe(false)
    expect(scheduleHelp('bad/slug')).toContain('/events/calendar')
    expect(scheduleHelp('bad/slug')).not.toContain('bad/slug')
  })
  it.each(['Write my bio', 'Help with an introduction', 'Draft a post'])('offers a question plus an outline for %s without a write', question => {
    const answer = recoverChat(question, 'disabled')
    expect(answer.message).toContain('?')
    expect(answer.message).toMatch(/\/(settings\/profile|feed)/)
    expect(answer.proposals).toEqual([])
  })
  it('avoids redirecting a different task to the personal writing coach', () => {
    expect(writingGuide('Can I change my bio?')).toBe('')
    expect(recoverChat('I need human support to write a post', 'rate').message).not.toContain('/feed')
  })
})
