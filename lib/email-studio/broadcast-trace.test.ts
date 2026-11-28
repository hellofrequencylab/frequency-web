import { describe, it, expect, beforeEach, vi } from 'vitest'

// SCAN-1386: a campaign send lands on every recipient's conversation timeline, once.

const h = vi.hoisted(() => ({ calls: [] as { inputs: Record<string, unknown>[]; spaceId: unknown }[] }))
vi.mock('@/lib/crm/interactions', () => ({
  recordContactInteractions: vi.fn(async (inputs: Record<string, unknown>[], spaceId: unknown) => {
    h.calls.push({ inputs, spaceId })
    return inputs.length
  }),
}))

import { traceCampaignOnTimeline } from './broadcast'

beforeEach(() => {
  h.calls.length = 0
})

describe('traceCampaignOnTimeline', () => {
  const base = { campaignId: 'c1', ownerProfileId: 'daniel', spaceId: 'root', subject: 'Doors open Jan 1' }

  it('writes one outbound email touch per person, keyed by campaign and person', async () => {
    const n = await traceCampaignOnTimeline({
      ...base,
      recipients: [{ contactId: 'k1', profileId: 'p1' }, { contactId: null, profileId: 'p2' }, { contactId: '', profileId: null }],
    })
    expect(n).toBe(2)
    expect(h.calls[0]!.spaceId).toBe('root')
    expect(h.calls[0]!.inputs).toEqual([
      expect.objectContaining({
        ownerProfileId: 'daniel', subjectKind: 'contact', subjectId: 'k1', channel: 'email', direction: 'outbound',
        summary: 'Doors open Jan 1', idempotencyKey: 'campaign:c1:k1', scope: { kind: 'campaign', id: 'c1' },
      }),
      expect.objectContaining({ subjectKind: 'profile', subjectId: 'p2', idempotencyKey: 'campaign:c1:p2' }),
    ])
  })

  it('writes nothing when there is nobody to attribute the send to', async () => {
    expect(await traceCampaignOnTimeline({ ...base, ownerProfileId: null, recipients: [{ contactId: 'k1' }] })).toBe(0)
    expect(h.calls).toHaveLength(0)
  })
})
