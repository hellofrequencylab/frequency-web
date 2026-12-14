import { beforeAll, describe, expect, it } from 'vitest'
import { linkStatus, linkToken, newStoredLink, readLinkToken, readStoredLink } from './link'

const PROFILE = '11111111-2222-4333-8444-555555555555'
const CONTACT = 'contact:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const now = new Date('2026-12-14T12:00:00Z')

beforeAll(() => {
  process.env.TEAM_ONBOARDING_SECRET = 'test-secret-for-team-onboarding-links'
})

describe('the onboarding link token', () => {
  it('round trips a pending contact and an account', () => {
    for (const who of [PROFILE, CONTACT]) {
      const link = newStoredLink(now)
      const token = linkToken(who, link)!
      expect(readLinkToken(token)).toEqual({ personId: who, id: link.id })
      expect(token).toMatch(/^[a-z0-9.]+$/)
    }
  })
  it('gives the same token for the same stored link, and a new one for a new link', () => {
    const link = newStoredLink(now)
    expect(linkToken(PROFILE, link)).toBe(linkToken(PROFILE, link))
    expect(linkToken(PROFILE, newStoredLink(now))).not.toBe(linkToken(PROFILE, link))
  })
  it('lasts 14 days', () => {
    expect(Date.parse(newStoredLink(now).exp) - now.getTime()).toBe(14 * 86_400_000)
  })
  it('refuses a forged, edited or malformed token', () => {
    const link = newStoredLink(now)
    const token = linkToken(PROFILE, link)!
    const [subject, id, exp, sig] = token.split('.')
    expect(readLinkToken(`${subject}.${id}.${exp}.${'0'.repeat(40)}`)).toBeNull()
    // Someone else's id, a later expiry or another link id, under the old signature.
    expect(readLinkToken(`${subject.replace(/1/g, '2')}.${id}.${exp}.${sig}`)).toBeNull()
    expect(readLinkToken(`${subject}.${id}.zzzzzz.${sig}`)).toBeNull()
    expect(readLinkToken(`${subject}.${'a'.repeat(32)}.${exp}.${sig}`)).toBeNull()
    for (const bad of ['', 'x', 'a.b.c', token + '.x', 'p'.repeat(300)]) expect(readLinkToken(bad)).toBeNull()
  })
  it('will not mint for an id that is not a person', () => {
    expect(linkToken('not-a-uuid', newStoredLink(now))).toBeNull()
  })
  it('a signature under another secret does not verify', () => {
    const token = linkToken(PROFILE, newStoredLink(now))!
    process.env.TEAM_ONBOARDING_SECRET = 'a-different-secret'
    expect(readLinkToken(token)).toBeNull()
    process.env.TEAM_ONBOARDING_SECRET = 'test-secret-for-team-onboarding-links'
    expect(readLinkToken(token)).not.toBeNull()
  })
})

describe('linkStatus', () => {
  const link = newStoredLink(now)
  it('is live until it expires', () => {
    expect(linkStatus(link, link.id, PROFILE, now)).toBe('live')
    expect(linkStatus(link, link.id, PROFILE, new Date(Date.parse(link.exp) - 1))).toBe('live')
    expect(linkStatus(link, link.id, PROFILE, new Date(link.exp))).toBe('expired')
  })
  it('is gone once revoked or replaced', () => {
    expect(linkStatus(null, link.id, PROFILE, now)).toBe('gone')
    expect(linkStatus(newStoredLink(now), link.id, PROFILE, now)).toBe('gone')
  })
  it('works once: used for everyone else, and only a way back in for the person who used it', () => {
    const used = { ...link, usedAt: now.toISOString(), usedBy: PROFILE }
    expect(linkStatus(used, link.id, PROFILE, now)).toBe('mine')
    expect(linkStatus(used, link.id, 'someone-else', now)).toBe('used')
    expect(linkStatus(used, link.id, null, now)).toBe('used')
  })
})

describe('readStoredLink', () => {
  it('reads a stored link and refuses anything else', () => {
    const link = newStoredLink(now)
    expect(readStoredLink({ ...link, by: 'janitor' })).toEqual(link)
    for (const bad of [null, 'x', [], {}, { id: 'short', exp: link.exp }, { id: link.id, exp: 'never' }]) expect(readStoredLink(bad)).toBeNull()
  })
})
