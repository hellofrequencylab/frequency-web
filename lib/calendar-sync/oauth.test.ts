import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { refreshCalendarTokens } from './oauth'

// SCAN-1471: a passing Google or network failure while refreshing must never read as a lost connection.
const expired = { accessToken: 'old', refreshToken: 'refresh-token', expiresAt: new Date(Date.now() - 1000).toISOString() }
const answer = (status: number, body: unknown = {}) =>
  (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch

beforeEach(() => {
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', 'client')
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret')
})
afterEach(() => vi.unstubAllEnvs())

describe('refreshCalendarTokens', () => {
  it('keeps a token that is not near expiry', async () => {
    const live = { ...expired, expiresAt: new Date(Date.now() + 3_600_000).toISOString() }
    expect(await refreshCalendarTokens(live)).toEqual({ kind: 'ok', tokens: live })
  })
  it('says retry on a Google 503 or 429', async () => {
    expect((await refreshCalendarTokens(expired, answer(503))).kind).toBe('retry')
    expect((await refreshCalendarTokens(expired, answer(429))).kind).toBe('retry')
  })
  it('says retry when the network drops', async () => {
    const drop = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    expect((await refreshCalendarTokens(expired, drop)).kind).toBe('retry')
  })
  it('says refused when Google rejects the grant', async () => {
    expect((await refreshCalendarTokens(expired, answer(400, { error: 'invalid_grant' }))).kind).toBe('refused')
  })
  it('returns new tokens and keeps the refresh token', async () => {
    const out = await refreshCalendarTokens(expired, answer(200, { access_token: 'new', expires_in: 3600, scope: 'https://www.googleapis.com/auth/calendar.events' }))
    expect(out.kind).toBe('ok')
    if (out.kind === 'ok') expect(out.tokens).toMatchObject({ accessToken: 'new', refreshToken: 'refresh-token' })
  })
})
