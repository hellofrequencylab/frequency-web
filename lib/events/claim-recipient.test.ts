import { describe, it, expect, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('no db in tests') } }))

const { pickClaimRecipient } = await import('./claim-recipient')

const now = Date.parse('2026-12-11T00:00:00Z')
const tok = 'tN_nWzT1a16XfPBOEdvdj-6-baGNq-f1'
const send = (email: string, daysAgo: number, link = `https://frequencylocal.com/events/claim/${tok}`) => ({
  email,
  last_sent_at: new Date(now - daysAgo * 86_400_000).toISOString(),
  context: { claim_link: link },
})

describe('pickClaimRecipient (LIVE-3501)', () => {
  it('prefers the listing contact when it is an email', () => {
    expect(pickClaimRecipient(' Anna@Delve.com ', [send('x@y.com', 1)], tok, now)).toBe('anna@delve.com')
  })
  it('takes the latest outreach send of this exact token', () => {
    expect(pickClaimRecipient('760-232-6695', [send('old@y.com', 20), send('new@y.com', 2)], tok, now)).toBe('new@y.com')
  })
  it('ignores other tokens, stale sends and unsent rows', () => {
    expect(pickClaimRecipient(null, [send('a@y.com', 1, 'https://frequencylocal.com/events/claim/other-token-123')], tok, now)).toBeNull()
    expect(pickClaimRecipient(null, [send('a@y.com', 120)], tok, now)).toBeNull()
    expect(pickClaimRecipient(null, [{ email: 'a@y.com', last_sent_at: null, context: { claim_link: tok } }], tok, now)).toBeNull()
  })
})
