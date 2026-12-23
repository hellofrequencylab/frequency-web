import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// THE REAL RATE LIMITER, with no counter store configured. The other city search tests replace the
// limiter with a stand-in. This file runs lib/rate-limit.ts itself (Path A's file, read only) to
// prove what the search does when the store is missing: closed in production, open elsewhere.
//
// MOCKED: the session and the network. No counter store was contacted, because none is configured
// here, so the counting itself (30 searches in 60 seconds, on a live store) is NOT proven.
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'local-member' }) }))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => true }))

const outside = vi.fn(async () => new Response(JSON.stringify({ features: [] }), { status: 200 }))

async function searchIn(env: Record<string, string>) {
  vi.resetModules()
  for (const name of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'VERCEL_ENV']) vi.stubEnv(name, '')
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  const { rateLimitConfigured } = await import('@/lib/rate-limit')
  expect(rateLimitConfigured()).toBe(false)
  const { searchBirthCityAction } = await import('@/app/(main)/apps/onesky/actions')
  return searchBirthCityAction('Sampleton')
}

beforeEach(() => { outside.mockClear(); vi.stubGlobal('fetch', outside) })
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('the birth city search with no rate limit store configured', () => {
  it.each([
    ['a production deployment', { VERCEL_ENV: 'production' }],
    ['a production build outside Vercel', { NODE_ENV: 'production' }],
  ])('is refused in %s, and no outside request is made', async (_label, env) => {
    expect(await searchIn(env)).toEqual({ status: 'limited' })
    expect(outside).not.toHaveBeenCalled()
  })

  it.each([
    ['a preview deployment', { VERCEL_ENV: 'preview', NODE_ENV: 'production' }],
    ['local development', { NODE_ENV: 'development' }],
  ])('still works in %s', async (_label, env) => {
    expect(await searchIn(env)).toEqual({ status: 'ok', places: [] })
    expect(outside).toHaveBeenCalledTimes(1)
  })
})
