import { beforeEach, expect, it, vi } from 'vitest'
import { reseedSpaceBlockCopy } from './actions'

const mocks = vi.hoisted(() => ({ access: vi.fn(), intake: vi.fn(), coach: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner' }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 'space' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ resolveSpaceManageAccess: mocks.access }))
vi.mock('@/lib/importer/store', () => ({ getIntakeBySpaceId: mocks.intake }))
vi.mock('@/lib/importer/compose', () => ({ reseedBlockCopy: mocks.coach }))
beforeEach(() => {
  vi.resetAllMocks()
  mocks.access.mockResolvedValue({ canManage: true })
  mocks.intake.mockResolvedValue(null)
})
it('offers reviewed prompts to handmade Spaces without running the model or accepting unknown blocks', async () => {
  expect(await reseedSpaceBlockCopy('slug', 'text', {})).toEqual({ questions: ['Who is this for?'] })
  expect((await reseedSpaceBlockCopy('slug', 'bogus', {})).error).toBeTruthy()
  expect(mocks.coach).not.toHaveBeenCalled()
})
it('denies a non-editor before reading anything and checks access again after coaching', async () => {
  mocks.access.mockResolvedValueOnce({ canManage: false })
  expect((await reseedSpaceBlockCopy('slug', 'text', {})).error).toMatch(/permission/)
  expect(mocks.intake).not.toHaveBeenCalled()
  mocks.access.mockResolvedValueOnce({ canManage: true }).mockResolvedValueOnce({ canManage: false })
  mocks.intake.mockResolvedValueOnce({ draft: { name: 'Space' } })
  mocks.coach.mockResolvedValueOnce({ questions: ['Who is this for?'] })
  expect(await reseedSpaceBlockCopy('slug', 'text', {})).toEqual({ error: expect.stringMatching(/access changed/) })
})
