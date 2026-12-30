import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mintPayPalConnectState, payPalConnectStateMatches } from './paypal-connect-state'

// LIVE-4992: PayPal's connect return works once, in the browser that started it, for that Space and person.
const want = { spaceId: 'space-1', profileId: 'person-1' }

beforeEach(() => {
  process.env.OAUTH_STATE_SECRET = 'test-secret-for-paypal-connect'
})
afterEach(() => {
  delete process.env.OAUTH_STATE_SECRET
})

describe('PayPal connect state', () => {
  it('matches its own nonce, Space and person', () => {
    const s = mintPayPalConnectState(want.spaceId, want.profileId)!
    expect(payPalConnectStateMatches(s.cookie, { ...want, nonce: s.nonce })).toBe(true)
  })

  it('refuses another nonce, Space or person, a tampered cookie, a stale one and no cookie', () => {
    const now = Date.now()
    const s = mintPayPalConnectState(want.spaceId, want.profileId, now)!
    expect(payPalConnectStateMatches(s.cookie, { ...want, nonce: 'other' })).toBe(false)
    expect(payPalConnectStateMatches(s.cookie, { ...want, spaceId: 'space-2', nonce: s.nonce })).toBe(false)
    expect(payPalConnectStateMatches(s.cookie, { ...want, profileId: 'former-admin', nonce: s.nonce })).toBe(false)
    expect(payPalConnectStateMatches(`x${s.cookie}`, { ...want, nonce: s.nonce })).toBe(false)
    expect(payPalConnectStateMatches(s.cookie, { ...want, nonce: s.nonce }, now + 2 * 60 * 60 * 1000)).toBe(false)
    expect(payPalConnectStateMatches(null, { ...want, nonce: s.nonce })).toBe(false)
  })

  it('mints nothing without a signing secret', () => {
    delete process.env.OAUTH_STATE_SECRET
    const saved = { u: process.env.UNSUBSCRIBE_SECRET, c: process.env.CRON_SECRET, k: process.env.SUPABASE_SERVICE_ROLE_KEY }
    delete process.env.UNSUBSCRIBE_SECRET
    delete process.env.CRON_SECRET
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    expect(mintPayPalConnectState(want.spaceId, want.profileId)).toBeNull()
    Object.assign(process.env, Object.fromEntries(Object.entries({ UNSUBSCRIBE_SECRET: saved.u, CRON_SECRET: saved.c, SUPABASE_SERVICE_ROLE_KEY: saved.k }).filter(([, v]) => v)))
  })
})
