import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/spaces/email-analytics', () => ({ canReadSpaceEmail: async () => false }))

import { OUTCOME_WINDOW_MS, creditOutcomes, loadSpaceEmailOutcomes } from './email-outcomes'

const H = 3_600_000
const sends = [
  { id: 's1', campaignId: 'c1', contactId: 'k1', email: 'Ana@Example.com' },
  { id: 's2', campaignId: null, contactId: 'k1', email: 'ana@example.com' },
  { id: 's3', campaignId: 'c2', contactId: 'k2', email: 'bo@example.com' },
]
const contacts = [
  { id: 'k1', profileId: 'p1', email: 'ana@example.com' },
  { id: 'k2', profileId: null, email: 'bo@example.com' },
]

describe('EMAIL-133 creditOutcomes', () => {
  it('credits the last click before the outcome, by profile or by address', () => {
    const rows = creditOutcomes(
      [{ sendId: 's1', at: 0 }, { sendId: 's2', at: 2 * H }, { sendId: 's3', at: 0 }],
      sends,
      contacts,
      [
        { kind: 'rsvp', at: 3 * H, profileId: 'p1', email: null },
        { kind: 'booking', at: H, profileId: null, email: 'ANA@example.com' },
        { kind: 'purchase', at: 5 * H, profileId: null, email: 'bo@example.com', cents: 2500 },
      ],
    )
    expect(rows).toEqual(
      expect.arrayContaining([
        { campaignId: null, rsvps: 1, bookings: 0, joins: 0, purchases: 0, purchaseCents: 0 },
        { campaignId: 'c1', rsvps: 0, bookings: 1, joins: 0, purchases: 0, purchaseCents: 0 },
        { campaignId: 'c2', rsvps: 0, bookings: 0, joins: 0, purchases: 1, purchaseCents: 2500 },
      ]),
    )
  })

  it('does not credit an outcome before the click, after the window, or with no click', () => {
    const rows = creditOutcomes(
      [{ sendId: 's3', at: 10 * H }],
      sends,
      contacts,
      [
        { kind: 'join', at: 9 * H, profileId: null, email: 'bo@example.com' },
        { kind: 'join', at: 10 * H + OUTCOME_WINDOW_MS + 1, profileId: null, email: 'bo@example.com' },
        { kind: 'join', at: 11 * H, profileId: 'someone-else', email: 'x@example.com' },
      ],
    )
    expect(rows).toEqual([])
  })

  it('ignores a click on a send it does not know', () => {
    expect(creditOutcomes([{ sendId: 'nope', at: 0 }], sends, contacts, [{ kind: 'join', at: H, profileId: 'p1', email: null }])).toEqual([])
  })

  it('reads nothing for a caller who may not read the Space email', async () => {
    await expect(loadSpaceEmailOutcomes('space-1')).resolves.toEqual({ rows: [], clicks: 0 })
  })
})
