import { describe, expect, it, vi } from 'vitest'

process.env.UNSUBSCRIBE_SECRET ??= 'test-secret'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

import { finaleFacts } from './finale-send'
import { buildHuntFinishedEmail, huntFinishedSubject } from '@/lib/email'
import { resolveNotificationType } from '@/lib/notifications/registry'
import { notificationHref } from '@/lib/notifications/href'

const row = (payload: Record<string, unknown>) => ({ id: 'o1', consumer: 'finale_inapp', semantic_key: 'k', lease_token: 't', payload })

describe('finale notice (FH-031V)', () => {
  it('needs a profile, a version and an event before it tells anyone', () => {
    expect(finaleFacts(row({ version_id: 'v', event_id: 'e', profile_id: 'p' }))).toEqual({ profileId: 'p', versionId: 'v', eventId: 'e' })
    expect(finaleFacts(row({ version_id: 'v', event_id: 'e', profile_id: null }))).toEqual({ skip: 'no profile on the run' })
    expect(finaleFacts(row({ profile_id: 'p' }))).toEqual({ skip: 'payload missing version or event' })
  })

  it('uses the words the owner approved', () => {
    expect(huntFinishedSubject('Coast Trail')).toBe('You finished Coast Trail')
    const email = buildHuntFinishedEmail({ to: 'a@example.com', recipientProfileId: 'p', trailTitle: 'Coast Trail', eventTitle: 'Bonfire Night' })
    expect(email.text).toContain('You made it. Every stop on Coast Trail is yours, and you closed it out at Bonfire Night. Your badge is waiting on your profile. Thanks for walking it with us.')
    expect(email.text).not.toMatch(/[–—]/)
    const inapp = resolveNotificationType('hunt.finished_inapp').render({ profileId: 'p', trailTitle: 'Coast Trail' }).inapp
    expect(inapp?.body).toBe('You finished Coast Trail. Your badge is on your profile.')
  })

  it('opens the member profile from the bell', () => {
    expect(notificationHref({ id: 'n', type: 'hunt_finished', reference_type: 'profile', reference_id: 'p', body: '', read_at: null, created_at: '', actor: null } as never)).toBe('/profile')
  })
})
