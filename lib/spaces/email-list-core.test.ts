import { describe, expect, it } from 'vitest'
import { buildEmailRows, filterEmailRows, type ListCampaign } from './email-list-core'

const c = (id: string, status: ListCampaign['status'], subject: string): ListCampaign => ({
  id, subject, status, recipientCount: 62, scheduledFor: '2027-01-12T16:00:00Z', sentAt: '2026-12-18T16:00:00Z', createdAt: '2026-12-20T16:00:00Z',
})

describe('the one Emails list (EMAIL-151)', () => {
  const rows = buildEmailRows(
    'cedar',
    [c('d', 'draft', 'New hours in January'), c('s', 'scheduled', 'Two spots open on Thursday'), c('x', 'sent', 'Holiday hours and a thank you'), c('f', 'failed', 'Broken one')],
    [{ id: 'q', name: 'First visit', enabled: true, steps: [{ id: 'st2', order: 2, subject: 'Come back soon', enabled: true }, { id: 'st1', order: 1, subject: 'Thanks for your first visit', enabled: true }] }],
    new Map([['x', 14]]),
    new Map([['x', 4]]),
  )

  it('puts campaigns and sequence emails in one list', () => {
    // LIVE-4975: newest first (scheduled Jan 12, edited Dec 20 twice in list order, sent Dec 18), sequences after.
    expect(rows.map((r) => r.subject)).toEqual([
      'Two spots open on Thursday', 'New hours in January', 'Broken one', 'Holiday hours and a thank you',
      'Thanks for your first visit', 'Come back soon',
    ])
    const by = (k: string) => rows.find((r) => r.key === k)!
    expect(by('s-st1').detail).toBe('Email 1 of First visit')
    expect(by('c-x')).toMatchObject({ clicked: 14, replied: 4, detail: 'To 62 people' })
    expect(by('c-d').clicked).toBeNull()
  })

  it('opens a draft or a failed send in the writer and the rest where they live', () => {
    const by = (k: string) => rows.find((r) => r.key === k)!
    expect(by('c-d').href).toBe('/spaces/cedar/email/write/d')
    expect(by('c-f').href).toBe('/spaces/cedar/email/write/f')
    expect(by('c-x').href).toBe('/spaces/cedar/email/results/x')
    expect(by('s-st1').href.startsWith('/spaces/cedar/email/sequences/')).toBe(true)
  })

  it('filters by tab and search', () => {
    expect(filterEmailRows(rows, 'drafts', '').map((r) => r.key)).toEqual(['c-d', 'c-f'])
    expect(filterEmailRows(rows, 'scheduled', '').map((r) => r.key)).toEqual(['c-s'])
    expect(filterEmailRows(rows, 'sent', '').map((r) => r.key)).toEqual(['c-x'])
    expect(filterEmailRows(rows, 'sequence', '')).toHaveLength(2)
    expect(filterEmailRows(rows, 'all', 'HOLIDAY').map((r) => r.key)).toEqual(['c-x'])
    expect(filterEmailRows(rows, 'all', 'first visit')).toHaveLength(2)
    expect(filterEmailRows(rows, 'all', 'retreat')).toEqual([])
  })
})

describe('Sent shows every email that went out (LIVE-4975)', () => {
  const sent: ListCampaign = { id: 'w', subject: 'Welcome!', status: 'sent', recipientCount: 1, scheduledFor: null, sentAt: '2026-12-26T02:09:35Z', createdAt: '2026-12-26T02:00:00Z' }
  const rows = buildEmailRows(
    'cedar',
    [sent],
    [{ id: 'q', name: 'Founder outreach', enabled: true, steps: [{ id: 'a', order: 1, subject: 'hello from a neighbor', enabled: true }, { id: 'b', order: 2, subject: 'one more note', enabled: true }] }],
    new Map(),
    null,
    [
      { id: 'm1', conversationId: 'c1', subject: 'Hey Yo', to: 'pat@example.com', at: '2026-10-12T20:51:34Z' },
      // The one-person campaign's own thread: the same email, not a second send.
      { id: 'm2', conversationId: 'c2', subject: 'Welcome!', to: 'sam@example.com', at: '2026-12-26T02:09:34Z' },
      { id: 'm3', conversationId: 'c3', subject: 'Welcome!', to: 'lee@example.com', at: '2026-12-29T10:00:00Z' },
    ],
    new Map([['a', { sent: 120, lastSentAt: '2026-12-28T18:00:42Z' }]]),
  )

  it('lists one-to-one emails as sent and opens their thread', () => {
    const m1 = rows.find((r) => r.key === 'm-m1')!
    expect(m1).toMatchObject({ status: 'sent', detail: 'To pat@example.com', campaignId: null, href: '/spaces/cedar/email/messages/c1' })
  })

  it("does not show a one-person campaign's thread twice, but a later email with the same subject is its own send", () => {
    expect(rows.some((r) => r.key === 'm-m2')).toBe(false)
    expect(rows.some((r) => r.key === 'm-m3')).toBe(true)
  })

  it('puts sequence emails that went out in Sent, newest first, with how many people got them', () => {
    expect(filterEmailRows(rows, 'sent', '').map((r) => r.key)).toEqual(['m-m3', 's-a', 'c-w', 'm-m1'])
    expect(rows.find((r) => r.key === 's-a')!.detail).toBe('Email 1 of Founder outreach, sent to 120 people')
    expect(rows.find((r) => r.key === 's-b')!.detail).toBe('Email 2 of Founder outreach')
    expect(filterEmailRows(rows, 'sequence', '')).toHaveLength(2)
  })
})
