import { describe, it, expect, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('no db in tests') } }))

const { readPublicListedState } = await import('./public-listed-state')

const base = {
  posted_by_profile_id: 'p1',
  claimed_at: null,
  host_id: null,
  claim_token: 'tok-secret',
  status: 'published',
  organizer_name: ' Delve Wellness ',
  details: { source_name: 'Eventbrite', source_url: 'https://www.eventbrite.com/e/kitten-yoga' },
}

describe('readPublicListedState (LIVE-3500)', () => {
  it('reads an unclaimed seeded listing, without the token', () => {
    const s = readPublicListedState(base, false)
    expect(s).toEqual({
      organizerName: 'Delve Wellness',
      sourceName: 'Eventbrite',
      sourceUrl: 'https://www.eventbrite.com/e/kitten-yoga',
      claimable: true,
    })
    expect(JSON.stringify(s)).not.toContain('tok-secret')
  })
  it('is null once claimed, hosted, Space-hosted, or never posted on a behalf', () => {
    expect(readPublicListedState({ ...base, claimed_at: '2026-12-01' }, false)).toBeNull()
    expect(readPublicListedState({ ...base, host_id: 'h1' }, false)).toBeNull()
    expect(readPublicListedState(base, true)).toBeNull()
    expect(readPublicListedState({ ...base, posted_by_profile_id: null }, false)).toBeNull()
  })
  it('is not claimable without a token', () => {
    expect(readPublicListedState({ ...base, claim_token: null }, false)?.claimable).toBe(false)
  })
})
