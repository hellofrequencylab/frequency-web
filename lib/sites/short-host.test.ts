import { describe, expect, it } from 'vitest'
import { isAppHost, isShortLinkHost, routeSiteHost, shortLinkAppPath, shortLinkHostRoute } from './host'
import { shortLinkUrl, isSiteLink } from '@/lib/qr/links'
import { shortLinkFor } from '@/lib/share/short-link'
import { resolveScannedText } from '@/lib/scan/resolve'

// LIVE-1961: frequ.co is the short-link domain. Every request hops to the same code on Frequency.
describe('frequ.co short-link host', () => {
  it('recognises the host and its www, and no Space can claim it', () => {
    expect(isShortLinkHost('frequ.co')).toBe(true)
    expect(isShortLinkHost('FREQU.CO:443')).toBe(true)
    expect(isShortLinkHost('www.frequ.co')).toBe(true)
    expect(isShortLinkHost('frequencylocal.com')).toBe(false)
    expect(isShortLinkHost('evilfrequ.co')).toBe(false)
    expect(isAppHost('frequ.co')).toBe(true)
  })
  it('sends /<slug> to the /q resolver on Frequency, keeping the query', () => {
    expect(routeSiteHost('frequ.co', '/x7k2mab', '?m=nfc', new Set())).toEqual({
      kind: 'redirect',
      location: 'https://frequencylocal.com/q/x7k2mab?m=nfc',
      permanent: false,
    })
  })
  it('sends /s/<code> to the share-link resolver', () => {
    expect(shortLinkHostRoute('frequ.co', '/s/x7k2mab', '')).toEqual({
      kind: 'redirect',
      location: 'https://frequencylocal.com/s/x7k2mab',
      permanent: false,
    })
  })
  it('sends the bare host to Frequency and 404s everything else', () => {
    expect(shortLinkHostRoute('frequ.co', '/', '')).toEqual({ kind: 'redirect', location: 'https://frequencylocal.com', permanent: false })
    expect(shortLinkHostRoute('frequ.co', '/ab', '').kind).toBe('not-found')
    expect(shortLinkHostRoute('frequ.co', '/robots.txt', '').kind).toBe('not-found')
    expect(shortLinkHostRoute('frequ.co', '/events/x', '').kind).toBe('not-found')
    expect(shortLinkHostRoute('frequ.co', '/q/x7k2mab', '').kind).toBe('not-found')
  })
  it('www goes to the bare host', () => {
    expect(shortLinkHostRoute('www.frequ.co', '/x7k2mab', '?a=1')).toEqual({
      kind: 'redirect',
      location: 'https://frequ.co/x7k2mab?a=1',
      permanent: true,
    })
  })
  it('maps short paths to Frequency paths', () => {
    expect(shortLinkAppPath('/abc123')).toBe('/q/abc123')
    expect(shortLinkAppPath('/s/abc123')).toBe('/s/abc123')
    expect(shortLinkAppPath('/a/b/c')).toBeNull()
  })
  it('makes new links on frequ.co in production', () => {
    expect(shortLinkUrl('x7k2mab')).toBe('https://frequ.co/x7k2mab')
    expect(shortLinkFor('https://frequencylocal.com', 'x7k2mab')).toBe('https://frequ.co/s/x7k2mab')
    expect(shortLinkFor('http://localhost:3000', 'x7k2mab')).toBe('http://localhost:3000/s/x7k2mab')
    expect(isSiteLink('https://frequ.co/x7k2mab')).toBe(true)
    expect(isSiteLink('https://frequ.co.evil.com/x')).toBe(false)
  })
  it('the in-app scanner opens a frequ.co code in place', () => {
    expect(resolveScannedText('https://frequ.co/x7k2mab?m=nfc', 'frequencylocal.com')).toEqual({ ok: true, path: '/q/x7k2mab?m=nfc' })
    expect(resolveScannedText('https://frequ.co/s/x7k2mab', 'frequencylocal.com')).toEqual({ ok: true, path: '/s/x7k2mab' })
  })
})
