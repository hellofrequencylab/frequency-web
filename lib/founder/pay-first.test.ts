import { describe, expect, it } from 'vitest'
import {
  FOUNDER_DEFAULT_THEME,
  FOUNDER_GUEST_SIGN_IN_WINDOW_SECONDS,
  founderSetupPending,
  founderThemeSuggestions,
  guestSignInAllowed,
  looksLikeEmail,
  placeholderHandle,
  placeholderSpaceName,
  readFounderPayFirst,
} from './pay-first'

const guestMarker = { plan: 'business' as const, period: 'year' as const, setupDone: false, guest: true }
const now = 2_000_000_000
const base = { marker: guestMarker, sessionStatus: 'complete', sessionCreatedUnix: now - 60, nowUnix: now, paidEmail: 'Sam@Example.com', ownerEmail: 'sam@example.com' }

describe('the pay-first marker', () => {
  it('reads the guest flag and defaults it to false', () => {
    expect(readFounderPayFirst({ founderPayFirst: { plan: 'collective', setupDone: false, guest: true } })).toEqual({ plan: 'collective', period: 'year', setupDone: false, guest: true })
    expect(readFounderPayFirst({ founderPayFirst: { plan: 'business' } })?.guest).toBe(false)
    expect(readFounderPayFirst({ founderPayFirst: { plan: 'pro' } })).toBeNull()
    expect(founderSetupPending({ founderPayFirst: { plan: 'business', setupDone: true } })).toBe(false)
  })
})

describe('signing a guest in from the paid session (LIVE-4230)', () => {
  it('allows a complete, recent session paid with the account address', () => {
    expect(guestSignInAllowed(base)).toBe(true)
  })
  it('refuses once the guest flag is spent, so a replayed session id signs nobody in', () => {
    expect(guestSignInAllowed({ ...base, marker: { ...guestMarker, guest: false } })).toBe(false)
    expect(guestSignInAllowed({ ...base, marker: null })).toBe(false)
  })
  it('refuses an unpaid, old or different-address session', () => {
    expect(guestSignInAllowed({ ...base, sessionStatus: 'open' })).toBe(false)
    expect(guestSignInAllowed({ ...base, sessionCreatedUnix: now - FOUNDER_GUEST_SIGN_IN_WINDOW_SECONDS - 1 })).toBe(false)
    expect(guestSignInAllowed({ ...base, paidEmail: 'other@example.com' })).toBe(false)
    expect(guestSignInAllowed({ ...base, paidEmail: '', ownerEmail: '' })).toBe(false)
  })
})

describe('the small helpers', () => {
  it('checks an email shape', () => {
    expect(looksLikeEmail('a@b.co')).toBe(true)
    expect(looksLikeEmail('a@b')).toBe(false)
    expect(looksLikeEmail('a b@c.co')).toBe(false)
  })
  it('names and handles the placeholder', () => {
    expect(placeholderSpaceName('Dana Lee')).toBe('Dana’s Space')
    expect(placeholderSpaceName(null)).toBe('My Space')
    expect(placeholderHandle('danas-space', 'A1b2')).toBe('danas-space-a1b2')
  })
  it('suggests three looks beside the default, from what they offer', () => {
    expect(founderThemeSuggestions('Hair salon in Encinitas')).toEqual(['services', 'designer', 'bold'])
    expect(founderThemeSuggestions('Sound healing and breathwork')).toEqual(['wildheart', 'free-human', 'services'])
    expect(founderThemeSuggestions('')).toHaveLength(3)
    expect(founderThemeSuggestions('anything')).not.toContain(FOUNDER_DEFAULT_THEME)
  })
})
