import { describe, expect, it } from 'vitest'
import { dealMeetingEntry } from './deal-meeting-core'

describe('dealMeetingEntry (SCAN-1384)', () => {
  const base = { dealId: 'd1', dealTitle: 'Sunrise Yoga', startsAt: '2026-12-03T18:00:00.000Z', body: 'Intro call', timeZone: 'America/Denver' }

  it('writes a team-only meeting that holds its time and points back at the deal', () => {
    expect(dealMeetingEntry(base)).toMatchObject({
      kind: 'meeting',
      title: 'Meeting: Sunrise Yoga',
      notes: 'Intro call',
      starts_at: '2026-12-03T18:00:00.000Z',
      ends_at: '2026-12-03T18:30:00.000Z',
      visibility: 'team',
      blocks_time: true,
      source_kind: 'crm_deal',
      source_id: 'd1',
      time_zone: 'America/Denver',
    })
  })

  it('refuses a start that is not a time', () => {
    expect(dealMeetingEntry({ ...base, startsAt: 'soon' })).toBeNull()
  })

  it('keeps the title inside the table limit and names an untitled deal plainly', () => {
    expect(dealMeetingEntry({ ...base, dealTitle: 'x'.repeat(400) })?.title).toHaveLength(200)
    expect(dealMeetingEntry({ ...base, dealTitle: ' ' })?.title).toBe('Meeting: a deal')
  })
})
