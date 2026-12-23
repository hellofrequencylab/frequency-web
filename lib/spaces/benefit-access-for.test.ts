import { afterEach, describe, expect, it, vi } from 'vitest'

// spaceBenefitFor: the membership decision for a NAMED person (a scheduled job, the Journey Library).
// MOCKED: the Space read and the two membership readers. It must give the same answers as
// mySpaceBenefit, for the profile it was handed and nobody else, and never look at the session.

const world = vi.hoisted(() => ({ mine: 0, asked: [] as [string, string][], rows: {} as Record<string, unknown>, throws: false }))
vi.mock('server-only', () => ({}))
vi.mock('./store', () => ({ getSpaceById: async (id: string) => (id === 'gone' ? null : { id, status: id === 'paused' ? 'suspended' : id === 'closed' ? 'archived' : 'active' }) }))
vi.mock('./memberships', () => ({
  getMyMembership: async () => { world.mine++; return { status: 'active', tierId: 'blue', source: 'own' } },
  getMembershipOf: async (spaceId: string, profileId: string) => {
    world.asked.push([spaceId, profileId])
    if (world.throws) throw new Error('offline')
    return world.rows[`${spaceId}/${profileId}`] ?? null
  },
}))

import { mySpaceBenefit, spaceBenefitFor } from './benefit-access'

const rule = { spaceId: 'studio', tierId: 'blue', expiresAt: null }
const own = { status: 'active', tierId: 'blue', source: 'own' }
afterEach(() => { Object.assign(world, { mine: 0, asked: [], rows: {}, throws: false }); vi.useRealTimers() })

describe('spaceBenefitFor', () => {
  it('allows the named person who holds the tier, and reads them, not the session', async () => {
    world.rows['studio/ana'] = own
    expect(await spaceBenefitFor('ana', rule)).toEqual({ allowed: true, expiresAt: null })
    expect(world.asked).toEqual([['studio', 'ana']])
    expect(world.mine).toBe(0)
  })

  it('refuses another person, another tier, another Space, a waitlist place and a missing row', async () => {
    world.rows['studio/ana'] = own
    expect((await spaceBenefitFor('ben', rule)).allowed).toBe(false)
    expect((await spaceBenefitFor('ana', { ...rule, tierId: 'red' })).allowed).toBe(false)
    expect((await spaceBenefitFor('ana', { ...rule, spaceId: 'second' })).allowed).toBe(false)
    world.rows['studio/ana'] = { ...own, status: 'waitlist' }
    expect((await spaceBenefitFor('ana', rule)).allowed).toBe(false)
    delete world.rows['studio/ana']
    expect((await spaceBenefitFor('ana', rule)).allowed).toBe(false)
  })

  it('answers the same on every ask, and follows a cancellation and a return', async () => {
    world.rows['studio/ana'] = own
    for (let i = 0; i < 3; i++) expect((await spaceBenefitFor('ana', rule)).allowed).toBe(true)
    delete world.rows['studio/ana']
    for (let i = 0; i < 2; i++) expect((await spaceBenefitFor('ana', rule)).allowed).toBe(false)
    world.rows['studio/ana'] = own
    expect((await spaceBenefitFor('ana', rule)).allowed).toBe(true)
    expect(world.asked).toHaveLength(6)
  })

  it('refuses a Space that is suspended, archived or gone, without reading the membership', async () => {
    for (const spaceId of ['paused', 'closed', 'gone']) {
      world.rows[`${spaceId}/ana`] = own
      expect((await spaceBenefitFor('ana', { ...rule, spaceId })).allowed).toBe(false)
    }
    expect(world.asked).toEqual([])
  })

  it('needs an explicit yes before a Collective membership counts', async () => {
    world.rows['studio/ana'] = { status: 'active', tierId: 'blue', source: 'collective', via: { spaceId: 'parent' } }
    expect((await spaceBenefitFor('ana', { ...rule, tierId: null })).allowed).toBe(false)
    expect((await spaceBenefitFor('ana', { ...rule, tierId: null, allowCollective: true })).allowed).toBe(true)
  })

  it('refuses an empty profile, an empty rule, an elapsed window and a failed read', async () => {
    world.rows['studio/ana'] = own
    for (const profile of ['', '   ', undefined as unknown as string, null as unknown as string]) {
      expect((await spaceBenefitFor(profile, rule)).allowed).toBe(false)
    }
    expect((await spaceBenefitFor('ana', { ...rule, spaceId: '' })).allowed).toBe(false)
    expect((await spaceBenefitFor('ana', { ...rule, tierId: '' })).allowed).toBe(false)
    vi.useFakeTimers().setSystemTime(new Date('2027-03-14T00:00:00Z'))
    expect((await spaceBenefitFor('ana', { ...rule, expiresAt: '2027-03-13T00:00:00Z' })).allowed).toBe(false)
    expect(await spaceBenefitFor('ana', { ...rule, expiresAt: '2027-03-15T00:00:00Z' })).toEqual({ allowed: true, expiresAt: '2027-03-15T00:00:00Z' })
    world.throws = true
    expect((await spaceBenefitFor('ana', rule)).allowed).toBe(false)
  })

  it('leaves mySpaceBenefit on the signed-in person', async () => {
    expect((await mySpaceBenefit(rule)).allowed).toBe(true)
    expect(world.mine).toBe(1)
    expect(world.asked).toEqual([])
  })
})
