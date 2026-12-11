import { describe, it, expect, vi, beforeEach } from 'vitest'

// LIVE-3631: "Remind me" on an unclaimed listing captures the visitor's address as a signup lead, beside the queued
// reminder, and records lead.captured. A signed-in member is not captured, and a failed capture never changes the reply.

vi.mock('@/lib/analytics/leads', () => ({ recordVerifiedLeadCapture: vi.fn(async () => {}) }))
vi.mock('next/headers', () => ({ headers: async () => new Map([['x-forwarded-for', '1.2.3.4']]) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: vi.fn(async () => true) }))
vi.mock('@/lib/email', () => ({ sendGuestEventReminderEmail: vi.fn(async () => {}) }))
vi.mock('@/lib/attribution/server', () => ({ resolveAcquisition: vi.fn(async () => ({ channel: 'event_guest' })) }))

const EVENT = {
  id: '11111111-1111-4111-8111-111111111111', slug: 'a-listing', title: 'A listing',
  starts_at: new Date(Date.now() + 5 * 86400000).toISOString(), time_zone: 'America/Los_Angeles',
  is_cancelled: false, status: 'published', visibility: 'public', removed_at: null,
  posted_by_profile_id: 'poster', claimed_at: null, host_id: null,
}
let user: { email: string } | null = null
const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ data: { id: 'lead-1' } as unknown, error: null as { message: string } | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: EVENT, error: null }) }) }) }),
    rpc,
  }),
}))

import { recordVerifiedLeadCapture } from '@/lib/analytics/leads'
import { sendGuestEventReminderEmail } from '@/lib/email'
import { requestListingReminder } from './listing-reminder-actions'

beforeEach(() => { vi.clearAllMocks(); user = null })

describe('Remind me captures a lead (LIVE-3631)', () => {
  it('captures a visitor as an event_rsvp lead with the listing named, and records lead.captured', async () => {
    expect(await requestListingReminder({ eventId: EVENT.id, email: ' Pat@Example.com ' })).toEqual({ ok: true })
    expect(sendGuestEventReminderEmail).toHaveBeenCalledOnce()
    const call = rpc.mock.calls.find((c) => c[0] === 'capture_signup_lead')
    expect(call?.[1]).toMatchObject({ p_email: 'pat@example.com', p_source: 'event_rsvp', p_payload: { eventId: EVENT.id, kind: 'listing_reminder' }, p_attribution: { channel: 'event_guest' } })
    expect(recordVerifiedLeadCapture).toHaveBeenCalledWith('lead-1', 'event_rsvp')
  })
  it('does not capture a signed-in member', async () => {
    user = { email: 'member@example.com' }
    expect(await requestListingReminder({ eventId: EVENT.id })).toEqual({ ok: true })
    expect(rpc).not.toHaveBeenCalled()
  })
  it('keeps the same reply when the capture fails', async () => {
    rpc.mockImplementationOnce(async () => ({ data: null, error: { message: 'down' } }))
    expect(await requestListingReminder({ eventId: EVENT.id, email: 'pat@example.com' })).toEqual({ ok: true })
    expect(recordVerifiedLeadCapture).not.toHaveBeenCalled()
  })
})
