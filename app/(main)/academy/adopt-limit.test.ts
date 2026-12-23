import { beforeEach, describe, expect, it, vi } from 'vitest'

// Adopting a Starter adds a Circle to the Space, so it is counted by the Space's Circle meter
// (`space_circles`, lib/pricing/meter-limits.ts). These pin the edge of that meter for adoption:
// one below the allowance, at it and above it, then what an upgrade, a downgrade and a
// cancellation change. The allowance itself is never typed here; it is read from the shared
// table, so a change to the proposed numbers moves these cases with it.
//
// REAL: the meter (lib/spaces/counted-meters.ts), the verdict seam Path A owns
// (lib/pricing/space-allowance.ts) and the pure allowance maths (lib/pricing/feature-meters.ts).
// FAKED at the existing boundary: the Space's plan (the `spaces.plan` column billing writes), the
// "gates are live" switch, and the count of Circles the Space already has. The governed writer and
// the draft writer are mocked, so "created" means the writer was called.

const io = vi.hoisted(() => ({
  plan: 'business' as string, live: true, circles: 0, waived: false,
  existing: vi.fn(), create: vi.fn(), remix: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      let cols = ''
      const q = {
        select: (c: string) => { cols = c; return q },
        eq: () => q, in: () => q, gte: () => q, is: () => q, not: () => q, or: () => q,
        async maybeSingle() {
          if (table !== 'spaces') return { data: null, error: null }
          return { data: cols.includes('limits_waived') ? { limits_waived: io.waived } : { type: 'business', plan: io.plan }, error: null }
        },
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ count: table === 'circles' ? io.circles : 0, error: null }).then(resolve),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => io.live }))
vi.mock('@/lib/collective/member-spaces-store', () => ({ inheritedSpacePlan: async (_id: string, plan: string | null) => plan ?? 'free' }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'north-admin' }) }))
vi.mock('@/lib/programs/academy', () => ({
  academySpace: async () => ({ id: 'space-north', slug: 'north' }),
  academyStarters: async () => [{ id: 'starter', slug: 'wildheart', name: 'Wildheart' }],
}))
vi.mock('@/lib/ai/vera/create-entity', () => ({ proposeAndConfirmCreate: io.create }))
vi.mock('@/lib/circles/remix', () => ({ remixTemplate: io.remix, existingProgramDraft: io.existing }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

import { adoptProgram } from './actions'
import { allowanceAt } from '@/lib/pricing/feature-meters'

const limit = (plan: string) => allowanceAt('space_circles', plan)
const adopt = () => adoptProgram('north', 'wildheart')
const created = () => io.remix.mock.calls.length

beforeEach(() => {
  io.plan = 'business'; io.live = true; io.circles = 0; io.waived = false
  for (const fn of [io.existing, io.create, io.remix]) fn.mockReset()
  io.existing.mockResolvedValue(null)
  io.create.mockImplementation(async ({ commit }) => ({ data: await commit({ actorProfileId: 'north-admin', spaceId: 'space-north' }) }))
  io.remix.mockResolvedValue({ slug: 'draft', circleId: 'circle' })
})

describe.each(['free', 'business', 'collective'])('adopting a Starter on the %s plan', (plan) => {
  const cap = limit(plan) as number
  beforeEach(() => { io.plan = plan })

  it('has a published Circle allowance to test against', () => {
    expect(Number.isInteger(cap) && cap > 0).toBe(true)
  })

  it('creates the draft one below the allowance', async () => {
    io.circles = cap - 1
    expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
    expect(io.remix).toHaveBeenCalledWith(expect.objectContaining({ program: expect.objectContaining({ resumeOnly: false }) }))
  })

  it('refuses a new draft at the allowance and says what stays', async () => {
    io.circles = cap
    const result = await adopt()
    expect(result).toHaveProperty('error')
    expect((result as { error: string }).error).toMatch(/Every Circle you have stays/)
    expect(created()).toBe(0)
    expect(io.create).not.toHaveBeenCalled()
  })

  it('refuses a new draft above the allowance, and removes nothing', async () => {
    io.circles = cap + 1
    expect(await adopt()).toHaveProperty('error')
    expect(created()).toBe(0)
  })

  it('still finishes a draft the same member already started, at or above the allowance', async () => {
    io.existing.mockResolvedValue({ id: 'unfinished' })
    for (const count of [cap, cap + 1]) {
      io.circles = count
      expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
    }
    expect(io.remix).toHaveBeenLastCalledWith(expect.objectContaining({ program: expect.objectContaining({ resumeOnly: true }) }))
  })
})

describe('what a plan change does to adoption', () => {
  it('an upgrade opens room straight away', async () => {
    io.plan = 'business'; io.circles = limit('business') as number
    expect(await adopt()).toHaveProperty('error')
    io.plan = 'collective'
    expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
  })

  it('a downgrade keeps every Circle and stops only the next one', async () => {
    io.plan = 'collective'; io.circles = (limit('business') as number) + 2
    expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
    io.plan = 'business'
    expect(await adopt()).toHaveProperty('error')
    expect(created()).toBe(1) // only the adoption made before the downgrade
  })

  it('a cancellation or refund back to the free plan stops new drafts and still lets a started one finish', async () => {
    io.plan = 'free'; io.circles = limit('business') as number
    expect(await adopt()).toHaveProperty('error')
    io.existing.mockResolvedValue({ id: 'unfinished' })
    expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
  })

  it('a plan with no Circle limit is never stopped', async () => {
    io.plan = 'network'; io.circles = 500
    expect(limit('network')).toBeNull()
    expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
  })

  it('a Space whose limits staff waived is never stopped', async () => {
    io.plan = 'free'; io.circles = 50; io.waived = true
    expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
  })

  it('nothing is counted or refused while the gates are not live', async () => {
    io.live = false; io.plan = 'free'; io.circles = 50
    expect(await adopt()).toEqual({ href: '/circles/draft/edit' })
  })
})

// Round 5. The count above is this request's own. The count that decides is taken again under the
// Space's lock, in the same database call as the insert (lib/circles/capacity.ts). When that call
// finds the last place taken by someone else's request, the draft writer throws CircleCapacityError.
describe('the last place is taken between this request\'s count and its write', () => {
  it('says the Space is full in the meter\'s own words, not a generic failure', async () => {
    const { CircleCapacityError } = await import('@/lib/circles/capacity')
    io.plan = 'business'; io.circles = (limit('business') as number) - 1
    io.create.mockImplementation(async ({ commit }) => {
      try { return { data: await commit({ actorProfileId: 'north-admin', spaceId: 'space-north' }) } } catch (e) { return { error: (e as Error).message } }
    })
    io.remix.mockImplementation(async () => { io.circles += 1; throw new CircleCapacityError() })
    const result = await adopt()
    expect(result).toEqual({ error: expect.stringContaining('Every Circle you have stays.') })
    expect(created()).toBe(1)
  })
})
