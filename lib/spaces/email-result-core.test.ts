import { describe, expect, it } from 'vitest'
import { foldOneEmail, followUpEmails, linkLabel, markClicks, sentLine } from './email-result-core'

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

describe('follow-up audiences (EMAIL-221)', () => {
  const sends = [{ email: 'a@x.com', status: 'sent' }, { email: 'b@x.com', status: 'sent' }, { email: 'c@x.com', status: 'bounced' }, { email: 'd@x.com', status: 'sent' }]
  const events = [
    { email: 'a@x.com', kind: 'click', url: 'https://x.com/seat?utm_source=e' },
    { email: 'd@x.com', kind: 'click', url: 'https://x.com/circle' },
    { email: 'd@x.com', kind: 'click', url: 'https://x.com/seat' },
  ]
  it('reaches only people the first email reached who did not click, never a bounce', () => {
    expect([...followUpEmails(sends, events, 'quiet', null)]).toEqual(['b@x.com'])
  })
  it('reaches the people who clicked one link, or any link', () => {
    expect([...followUpEmails(sends, events, 'clicked', 'x.com/seat')].sort()).toEqual(['a@x.com', 'd@x.com'])
    expect([...followUpEmails(sends, events, 'clicked', 'x.com/circle')]).toEqual(['d@x.com'])
    expect([...followUpEmails(sends, events, 'clicked', 'x.com/nowhere')]).toEqual([])
    expect(foldOneEmail(sends, events).clickedLinks.get('d@x.com')?.sort()).toEqual(['x.com/circle', 'x.com/seat'])
  })
  it('is not cut to the 50 a list shows', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ email: `p${i}@x.com`, status: 'sent' }))
    expect(followUpEmails(many, [], 'quiet', null).size).toBe(80)
  })
})

describe('where people clicked, on the email (EMAIL-222)', () => {
  it('puts a count beside each clicked link and makes nothing clickable or runnable', () => {
    const html = '<p>Hi</p><a href="https://x.com/seat?utm_source=e" onclick="alert(1)">Save my seat</a> <a href=\'https://x.com/none\'>Other</a><script>bad()</script>'
    const out = markClicks(html, new Map([['x.com/seat', 38]]))
    expect(out).toContain('Save my seat</a><span')
    expect(out).toContain('>38</span>')
    expect(out).not.toContain('href=')
    expect(out).not.toContain('onclick')
    expect(out).not.toContain('<script')
    expect(out.match(/<span/g)?.length).toBe(1)
  })

  it('leaves no script or handler even when a removal would stitch one back together', () => {
    const out = markClicks('<scr<script>x</script>ipt>bad()</script ><p oonnclick=1 onmouseover="a()">Hi</p>', new Map())
    expect(out).not.toMatch(/<script/i)
    expect(out).not.toMatch(/\son[a-z]+\s*=/i)
  })
})

describe('the almost-booked nudge (EMAIL-235)', () => {
  it('leaves out who acted, and says when it is too early', async () => {
    const { almostEmails, tooEarly, wentOutLine, nudgeNotes, NUDGE_FIRST_NAME } = await import('./email-result-core')
    expect([...almostEmails(new Set(['a@x.com', 'B@x.com']), new Set(['a@x.com']))]).toEqual(['b@x.com'])
    const now = Date.parse('2026-12-29T12:00:00Z')
    expect(tooEarly('2026-12-29T11:40:00Z', false, now)).toBe(true)
    expect(tooEarly('2026-12-27T11:40:00Z', false, now)).toBe(false)
    expect(tooEarly(null, true, now)).toBe(true)
    expect(wentOutLine('2026-12-29T11:40:00Z', false, now)).toBe('It went out 20 minutes ago.')
    expect(wentOutLine('2026-12-29T09:00:00Z', false, now)).toBe('It went out 3 hours ago.')
    const n = nudgeNotes('Sit with us on Sunday')
    expect(n.note[0].startsWith(`Hi ${NUDGE_FIRST_NAME},`)).toBe(true)
    expect(n.note).toHaveLength(3)
    expect(n.shorter).toContain('Sit with us on Sunday')
  })
})
