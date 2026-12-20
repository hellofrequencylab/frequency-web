import { expect, it, vi } from 'vitest'
import { getMemberContext } from '@/lib/ai/memory'
import { welcomeProfile } from './welcome-profile'

vi.mock('@/lib/ai/memory', () => ({ getMemberContext: vi.fn() }))
const profile = { id: 'viewer', display_name: 'Alice Smith', meta: { beta: { interests: 'erased' }, persona: 'builder' } }
it('uses no profile, intake answers or Vera Circle ranking after opt-out or deletion', async () => {
  vi.mocked(getMemberContext).mockResolvedValue(null)
  expect(await welcomeProfile(profile)).toBeNull()
  expect(getMemberContext).toHaveBeenCalledWith('viewer')
})
it('only uses current interests and goals when memory is available', async () => {
  vi.mocked(getMemberContext).mockResolvedValue({
    summary: null, facts: { interests: ['clay'], goals: ['pottery'] }, milestones: {}, interactionCount: 1,
  })
  expect(await welcomeProfile(profile)).toEqual({
    firstName: 'Alice', persona: 'builder', interests: 'clay', circleInterests: ['clay'], intent: 'pottery', location: null,
  })
})
