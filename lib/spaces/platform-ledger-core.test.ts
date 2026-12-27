import { describe, expect, it } from 'vitest'
import { foldPlatformEvents } from './platform-ledger-core'

describe('foldPlatformEvents (EMAIL-178)', () => {
  it('counts each person once per campaign and kind', () => {
    const f = foldPlatformEvents([
      { campaign_id: 'a', email: 'Sam@x.co', event_type: 'sent' },
      { campaign_id: 'a', email: 'sam@x.co', event_type: 'delivered' },
      { campaign_id: 'a', email: 'sam@x.co', event_type: 'clicked' },
      { campaign_id: 'a', email: 'sam@x.co', event_type: 'clicked' },
      { campaign_id: 'a', email: 'lee@x.co', event_type: 'sent' },
      { campaign_id: 'a', email: 'lee@x.co', event_type: 'bounced' },
      { campaign_id: 'b', email: 'sam@x.co', event_type: 'click' },
      { campaign_id: 'b', email: 'sam@x.co', event_type: 'opened' },
    ])
    expect(f.clicksByCampaign.get('a')).toBe(1)
    expect(f.clicksByCampaign.get('b')).toBe(1)
    expect(f).toMatchObject({ sent: 2, delivered: 1, bounced: 1, complained: 0, opened: 1, clicked: 2 })
  })

  it('skips rows without a campaign, an address or a known kind', () => {
    const f = foldPlatformEvents([
      { campaign_id: null, email: 'a@x.co', event_type: 'clicked' },
      { campaign_id: 'a', email: '', event_type: 'clicked' },
      { campaign_id: 'a', email: 'a@x.co', event_type: 'weird' },
    ])
    expect(f.clicked).toBe(0)
    expect(f.clicksByCampaign.size).toBe(0)
  })
})

describe('platformStatusByRecipient (EMAIL-178)', () => {
  it('keeps the furthest status, opens count as delivered', async () => {
    const { platformStatusByRecipient } = await import('./platform-ledger-core')
    const m = platformStatusByRecipient([
      { campaign_id: 'a', email: 'Sam@x.co', event_type: 'sent' },
      { campaign_id: 'a', email: 'sam@x.co', event_type: 'opened' },
      { campaign_id: 'a', email: 'lee@x.co', event_type: 'delivered' },
      { campaign_id: 'a', email: 'lee@x.co', event_type: 'bounced' },
    ])
    expect(m.get('a:sam@x.co')).toBe('delivered')
    expect(m.get('a:lee@x.co')).toBe('bounced')
  })
})
