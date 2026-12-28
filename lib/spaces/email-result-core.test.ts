import { describe, expect, it } from 'vitest'
import { foldOneEmail, linkLabel, sentLine } from './email-result-core'

describe('one email results (EMAIL-197)', () => {
  it('words a link without tracking tags', () => {
    expect(linkLabel('https://www.frequencylocal.com/events/winter/?utm_source=x&id=2')).toBe('frequencylocal.com/events/winter?id=2')
    expect(linkLabel('not a url')).toBe('not a url')
  })
  it('counts each person once and never invents delivery', () => {
    const f = foldOneEmail(
      [{ email: 'A@x.com', status: 'queued' }, { email: 'b@x.com', status: 'queued' }, { email: 'c@x.com', status: 'suppressed' }],
      [
        { email: 'a@x.com', kind: 'clicked', url: 'https://x.com/a' },
        { email: 'a@x.com', kind: 'click', url: 'https://x.com/b' },
        { email: 'd@x.com', kind: 'bounced', url: null },
      ],
    )
    expect(f.reached).toBe(3)
    expect(f.delivered).toBeNull()
    expect(f.clicked).toBe(1)
    expect(f.bounced).toBe(1)
    expect(f.links).toEqual([{ label: 'x.com/a', count: 1 }, { label: 'x.com/b', count: 1 }])
    expect(f.clickers).toEqual([{ email: 'a@x.com', link: 'x.com/a' }])
    expect(f.quiet.map((p) => p.email)).toEqual(['b@x.com'])
  })
  it('says when and to how many', () => {
    expect(sentLine('2026-12-18T17:00:00Z', 248, 'America/Los_Angeles')).toBe('Sent Dec 18 to 248 people')
    expect(sentLine(null, 1, 'UTC')).toBe('Sent to 1 person')
  })
})
