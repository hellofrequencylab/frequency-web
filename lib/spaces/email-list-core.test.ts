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
    expect(rows.map((r) => r.subject)).toEqual([
      'New hours in January', 'Two spots open on Thursday', 'Holiday hours and a thank you', 'Broken one',
      'Thanks for your first visit', 'Come back soon',
    ])
    expect(rows[4].detail).toBe('Email 1 of First visit')
    expect(rows[2]).toMatchObject({ clicked: 14, replied: 4, detail: 'To 62 people' })
    expect(rows[0].clicked).toBeNull()
  })

  it('opens a draft or a failed send in the writer and the rest where they live', () => {
    expect(rows[0].href).toBe('/spaces/cedar/settings/email?edit=d')
    expect(rows[3].href).toBe('/spaces/cedar/settings/email?edit=f')
    expect(rows[2].href).toBe('/spaces/cedar/settings/email?view=all#campaign-x')
    expect(rows[4].href).toBe('/spaces/cedar/settings/automation')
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
