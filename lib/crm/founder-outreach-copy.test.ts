import { describe, expect, it } from 'vitest'
import { FOUNDER_SEQUENCES, founderSequenceForSource } from './founder-outreach-copy'

// FOUNDER OUTREACH COPY (LIVE-2932): relaxed and human, one question, no booking link on a first email.

const all = Object.values(FOUNDER_SEQUENCES).flatMap((s) => s.steps)
const words = (t: string) => t.split(/\s+/).filter(Boolean).length

describe('founder outreach copy', () => {
  it('keeps every email short, plain and free of em or en dashes', () => {
    for (const step of all) {
      expect(words(step.body)).toBeLessThanOrEqual(90)
      expect(step.body + step.subject).not.toMatch(/[–—]/)
      expect(step.body).not.toMatch(/https?:\/\//)
    }
  })

  it('sends no booking link and asks one question in every first email', () => {
    for (const seq of Object.values(FOUNDER_SEQUENCES)) {
      const first = seq.steps[0]
      expect(first.day).toBe(0)
      expect(first.replyInThread).toBe(false)
      expect(first.body).not.toContain('{{call_link}}')
      expect(first.subject.toLowerCase().startsWith('re:')).toBe(false)
      expect((first.body.match(/\?/g) ?? []).length).toBe(1)
    }
  })

  it('runs four touches over 14 days, follow-ups in the same thread', () => {
    for (const seq of Object.values(FOUNDER_SEQUENCES)) {
      expect(seq.steps.map((s) => s.day)).toEqual([0, 3, 7, 14])
      expect(seq.steps.slice(1).every((s) => s.replyInThread)).toBe(true)
    }
  })

  it('picks the sequence from how we found the person', () => {
    expect(founderSequenceForSource('found_event')).toBe('listed_event')
    expect(founderSequenceForSource('business_card')).toBe('met')
    expect(founderSequenceForSource('referral')).toBe('met')
    expect(founderSequenceForSource('flowweb')).toBe('come_host')
    expect(founderSequenceForSource(null)).toBe('come_host')
  })

  it('sends a place that hosts the venue note, never the creator note', () => {
    expect(founderSequenceForSource('flowweb', { notes: 'Hunt: Businesses that host the community' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { notes: 'hunt: Venues and series hosts' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { title: 'Baba Coffee' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { notes: 'Organization: Pizza Port Brewing' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { title: 'Sunday Breathwork Circle' })).toBe('come_host')
    expect(founderSequenceForSource('found_event', { title: 'Vinyl night at Baba Coffee' })).toBe('listed_event')
    expect(FOUNDER_SEQUENCES.venue.steps[0].body.toLowerCase()).not.toContain('creator')
  })

  it('never mentions money: no free, prices, trials or deadlines (owner ruling 2026-12-02)', () => {
    for (const seq of Object.values(FOUNDER_SEQUENCES)) {
      for (const step of seq.steps) {
        expect(`${step.subject}\n${step.body}`).not.toMatch(/free|\$|price|trial|discount|january|jan 31|founding/i)
      }
    }
  })
})
