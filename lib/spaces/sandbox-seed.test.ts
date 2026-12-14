import { describe, it, expect, vi } from 'vitest'

// LIVE-3783. The reset removes exactly what a seeding wrote, so the ids it reads back must be clean.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/circles/draft', () => ({ createBlankCircleDraft: vi.fn() }))
vi.mock('@/lib/comms/conversations', () => ({ openOrGetConversation: vi.fn() }))
vi.mock('@/lib/crm/pipeline', () => ({ getStages: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({ patchSpacePreferences: vi.fn() }))
vi.mock('@/lib/team/onboarding/progress', () => ({ getMyOnboarding: vi.fn() }))

import { readSandboxSeed } from './sandbox-seed'

describe('readSandboxSeed', () => {
  it('is null for a Space that was never seeded', () => {
    expect(readSandboxSeed(null)).toBeNull()
    expect(readSandboxSeed({})).toBeNull()
    expect(readSandboxSeed({ sandboxSeed: 'nope' })).toBeNull()
  })

  it('keeps only string ids, so a reset never deletes on a junk value', () => {
    const seed = readSandboxSeed({
      sandboxSeed: { contactIds: ['c1', 2, '', 'c2'], circleId: 'circle', eventIds: ['e1'], journeyId: 7, dealId: '' },
    })
    expect(seed).toEqual({
      contactIds: ['c1', 'c2'],
      circleId: 'circle',
      eventIds: ['e1'],
      journeyId: null,
      postId: null,
      reportId: null,
      ticketId: null,
      conversationId: null,
      dealId: null,
    })
  })
})
