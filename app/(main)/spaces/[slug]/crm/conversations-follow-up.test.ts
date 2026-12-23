import { beforeEach, describe, expect, it, vi } from 'vitest'

const checks = vi.hoisted(() => ({
  manager: true, crm: true, owner: 'here', contact: 'person', save: vi.fn(), revalidate: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: checks.revalidate }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'manager' }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'here', slug: 'studio', status: 'active', type: 'business', name: 'Workshop' }),
}))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: () => true }))
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: async () => ({ canManage: checks.manager }),
  getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }),
}))
vi.mock('@/lib/spaces/function-access', () => ({ spaceFunctionAccessLive: async () => checks.crm }))
vi.mock('@/lib/crm/space-conversation-follow-up', () => ({ saveConversationFollowUp: checks.save }))
vi.mock('@/lib/comms/conversations', () => ({
  getConversationById: async () => ({ id: 'thread', ref: '37', spaceId: checks.owner, contactId: checks.contact }),
}))
vi.mock('@/lib/email', () => ({}))
vi.mock('@/lib/ai/vera', () => ({}))
vi.mock('@/lib/messages/offer-times-read', () => ({}))
vi.mock('@/lib/spaces/drip-enroll', () => ({}))
vi.mock('@/lib/comms/vera-conversation', () => ({}))
import { addSpaceConversationFollowUp } from './conversations-actions'

beforeEach(() => {
  checks.manager = checks.crm = true
  checks.owner = 'here'
  checks.contact = 'person'
  checks.save.mockReset().mockResolvedValue({ data: { existing: false } })
  checks.revalidate.mockReset()
})
const request = () => addSpaceConversationFollowUp('studio', 'thread', 'person', { dealId: 'ours', days: 2 })

describe('Space follow-up permissions at save time', () => {
  it.each(['manager', 'crm', 'contact', 'owner'] as const)('refuses a changed %s before saving', async key => {
    if (key === 'manager' || key === 'crm') checks[key] = false
    else checks[key] = 'changed'
    expect(await request()).toHaveProperty('error')
    expect(checks.save).not.toHaveBeenCalled()
    expect(checks.revalidate).not.toHaveBeenCalled()
  })
  it('uses the verified Space and revalidates both Today and the selected deal', async () => {
    await request()
    expect(checks.save).toHaveBeenCalledWith(expect.objectContaining({
      viewerProfileId: 'manager', slug: 'studio', contactId: 'person', spaceId: 'here', conversationId: 'thread', ref: '37',
    }), { dealId: 'ours', days: 2 })
    expect(checks.revalidate).toHaveBeenCalledWith('/spaces/studio/settings/today')
    expect(checks.revalidate).toHaveBeenCalledWith('/spaces/studio/crm/deals/ours')
  })
})
