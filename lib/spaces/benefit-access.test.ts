import { afterEach, expect, it, vi } from 'vitest'
import { mySpaceBenefit } from './benefit-access'

const read = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('./store', () => ({ getSpaceById: async (id: string) => ({ id, status: id === 'paused' ? 'suspended' : 'active' }) }))
vi.mock('./memberships', () => ({ getMyMembership: read }))
const rule = { spaceId: 'studio', tierId: 'blue', expiresAt: '2027-03-15T01:30:00Z' }
const member = { status: 'active', tierId: 'blue', source: 'own' }
afterEach(() => {
  vi.useRealTimers()
  read.mockReset()
})
it('rechecks the Space and tier after revocation, including from an open tab', async () => {
  vi.useFakeTimers().setSystemTime(new Date('2027-03-14T00:00:00Z'))
  read.mockImplementation(async id => id === 'studio' ? member : null)
  expect(await mySpaceBenefit(rule)).toEqual({ allowed: true, expiresAt: rule.expiresAt })
  expect((await mySpaceBenefit({ ...rule, tierId: 'red' })).allowed).toBe(false)
  expect((await mySpaceBenefit({ ...rule, spaceId: 'second' })).allowed).toBe(false)
  read.mockResolvedValueOnce({ ...member, status: 'waitlist' }).mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('offline'))
  for (let i = 0; i < 3; i++) expect((await mySpaceBenefit(rule)).allowed).toBe(false)
})
it('fails closed on invalid, unzoned or elapsed windows, including while reading', async () => {
  vi.useFakeTimers().setSystemTime(new Date('2027-03-14T00:00:00Z'))
  read.mockImplementation(async () => {
    vi.setSystemTime(new Date(rule.expiresAt))
    return member
  })
  for (const expiresAt of ['bad', '2027-04-01T12:00:00', rule.expiresAt, rule.expiresAt]) {
    expect((await mySpaceBenefit({ ...rule, expiresAt })).allowed).toBe(false)
  }
  expect(read).toHaveBeenCalledTimes(1)
})
it('requires an explicit collective policy and never invents an expiry', async () => {
  const shared = { ...rule, expiresAt: null, tierId: null }
  read.mockResolvedValue({ ...member, source: 'collective', via: { spaceId: 'parent' } })
  expect((await mySpaceBenefit(shared)).allowed).toBe(false)
  expect(await mySpaceBenefit({ ...shared, allowCollective: true })).toEqual({ allowed: true, expiresAt: null })
})

it('refuses a suspended Space even when an active membership remains', async () => {
  read.mockResolvedValue(member)
  expect((await mySpaceBenefit({ ...rule, expiresAt: null, spaceId: 'paused' })).allowed).toBe(false)
  expect(read).not.toHaveBeenCalled()
})
