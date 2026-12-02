import { beforeEach, expect, it, vi } from 'vitest'
import type { LaunchSnapshot } from './state'
// LIVE-2902: a new Space refused because it needs Crew after the beta keeps its door through /launch, so the step can
// show the Crew line and link /upgrade instead of a bare "try again".
const calls = vi.hoisted(() => ({ create: vi.fn(), attach: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/create-space/plan-intent-io', () => ({ planIntentCarry: async () => ({}) }))
vi.mock('@/lib/spaces/provision', () => ({ createSpace: calls.create }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => null, getSpaceBySlug: async () => null, patchSpacePreferences: vi.fn() }))
vi.mock('./store', () => ({ attachSpace: calls.attach, markStepPublished: vi.fn() }))
vi.mock('./events', () => ({ recordLaunchEvent: vi.fn() }))
import { SPACE_NEEDS_CREW_HREF } from '@/lib/pricing/space-limits'
import { makeSpace, publishSpotlightStep } from './spotlight-io'

const refusal = { error: 'New spaces open with Crew now that the beta has ended.', href: SPACE_NEEDS_CREW_HREF }
const launch = { id: 'launch', ownerId: 'owner', spaceId: null, niche: 'coaches', intents: [], resume: null } as unknown as LaunchSnapshot
const input = { type: 'business', name: 'Sample', slug: 'sample' } as Parameters<typeof makeSpace>[1]

beforeEach(() => {
  calls.create.mockReset()
  calls.attach.mockReset()
})

it('makeSpace keeps the door a refused create names', async () => {
  calls.create.mockResolvedValue(refusal)
  expect(await makeSpace('owner', input)).toEqual(refusal)
})

it('makeSpace keeps a plain failure plain (no door)', async () => {
  calls.create.mockResolvedValue({ error: 'Something else went wrong.' })
  expect(await makeSpace('owner', input)).toEqual({ error: 'Something else went wrong.' })
})

it('publishSpotlightStep stops at the Crew refusal, keeps its door, and does not retry the handle', async () => {
  calls.create.mockResolvedValue(refusal)
  const made = await publishSpotlightStep('owner', launch, { name: 'Sample', line: 'A line', link: '' })
  expect(made).toEqual(refusal)
  expect(calls.create).toHaveBeenCalledTimes(1)
  expect(calls.attach).not.toHaveBeenCalled()
})
