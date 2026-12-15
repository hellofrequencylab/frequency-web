import { describe, it, expect } from 'vitest'
import { forgetServedAddresses, requestSiteAddress, servedFreeAddress, siteAddressState, starterSiteState } from './site-address'

const answer = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch

describe('a starter site is live only when its address loads (VLS-04)', () => {
  it('is live on a 200', async () => {
    expect(await starterSiteState('alli', { fetchImpl: answer(200) })).toBe('live')
  })

  it('is finishing on anything else: not found, a redirect, a server error', async () => {
    for (const status of [404, 301, 502]) expect(await starterSiteState('alli', { fetchImpl: answer(status) }), String(status)).toBe('finishing')
  })

  it('is finishing when the address cannot be reached yet (certificate, DNS, timeout)', async () => {
    const down = (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    expect(await starterSiteState('alli', { fetchImpl: down })).toBe('finishing')
  })

  it('looks at the free subdomain, and never calls a slug with no address live', async () => {
    const seen: string[] = []
    const spy = (async (url: string) => { seen.push(url); return new Response(null, { status: 200 }) }) as unknown as typeof fetch
    await starterSiteState('alli', { fetchImpl: spy })
    expect(seen).toEqual(['https://alli.frequencylocal.com/'])
    expect(await starterSiteState('admin', { fetchImpl: spy })).toBe('finishing')
    expect(await siteAddressState(null, { fetchImpl: spy })).toBe('finishing')
    expect(seen).toHaveLength(1)
  })
})

describe('requesting the address', () => {
  it('passes the free host to the attach call', async () => {
    const hosts: string[] = []
    const got = await requestSiteAddress('alli', async (h) => { hosts.push(h); return { ok: true } })
    expect(got).toEqual({ host: 'alli.frequencylocal.com', requested: true })
    expect(hosts).toEqual(['alli.frequencylocal.com'])
  })

  it('reports a refusal and a throw instead of hiding them', async () => {
    expect(await requestSiteAddress('alli', async () => ({ ok: false, error: 'not-configured' }))).toMatchObject({ requested: false, error: 'not-configured' })
    expect(await requestSiteAddress('alli', async () => { throw new Error('boom') })).toMatchObject({ requested: false, error: 'boom' })
  })

  it('skips a slug that cannot be a subdomain without calling Vercel', async () => {
    let called = false
    const got = await requestSiteAddress('www', async () => { called = true; return { ok: true } })
    expect(called).toBe(false)
    expect(got).toMatchObject({ host: null, requested: false })
  })
})

// LIVE-3887: a guest's booking links may use the free subdomain only while it loads over https (BOOK-027's worry
// was a subdomain with no certificate, not the subdomain itself).
describe("a guest's links use the free address only once it loads (LIVE-3887)", () => {
  it('names the host on a 200, and nothing on a certificate error, a redirect or a slug with no address', async () => {
    forgetServedAddresses()
    expect(await servedFreeAddress('shearkarma', { fetchImpl: answer(200) })).toBe('shearkarma.frequencylocal.com')
    forgetServedAddresses()
    const down = (async () => { throw new TypeError('fetch failed: certificate') }) as unknown as typeof fetch
    expect(await servedFreeAddress('hq', { fetchImpl: down })).toBeNull()
    expect(await servedFreeAddress('moved', { fetchImpl: answer(308) })).toBeNull()
    expect(await servedFreeAddress('admin', { fetchImpl: answer(200) })).toBeNull()
  })

  it('remembers a yes for a while and a no for a minute, so one mail looks once', async () => {
    forgetServedAddresses()
    let looks = 0
    const count = (status: number) => (async () => { looks++; return new Response(null, { status }) }) as unknown as typeof fetch
    let t = 1_000_000
    const now = () => t
    await servedFreeAddress('alli', { fetchImpl: count(200), now })
    await servedFreeAddress('alli', { fetchImpl: count(200), now })
    expect(looks).toBe(1)
    t += 11 * 60 * 1000
    await servedFreeAddress('alli', { fetchImpl: count(502), now })
    expect(looks).toBe(2)
    expect(await servedFreeAddress('alli', { fetchImpl: count(200), now })).toBeNull()
    t += 61 * 1000
    expect(await servedFreeAddress('alli', { fetchImpl: count(200), now })).toBe('alli.frequencylocal.com')
    expect(looks).toBe(3)
  })
})
