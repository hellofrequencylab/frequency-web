import { describe, it, expect } from 'vitest'
import { buildFirstTouch, referrerSite } from './first-touch'

// EMAIL-087: the 90-day first-touch cookie keeps the referring site and a clean landing path, nothing more.
describe('first-touch keeps only what attribution needs', () => {
  it('reduces the referrer to its site name', () => {
    const touch = buildFirstTouch(new URLSearchParams(), '/start', 'https://www.Google.com/search?q=private+words&token=abc')
    expect(touch.ref).toBe('www.google.com')
    expect(JSON.stringify(touch)).not.toContain('private')
    expect(JSON.stringify(touch)).not.toContain('token')
  })

  it('drops a referrer that is not a URL', () => {
    expect(referrerSite('not a url')).toBeUndefined()
    expect(referrerSite(null)).toBeUndefined()
    expect(buildFirstTouch(new URLSearchParams(), '/', 'garbage').ref).toBeUndefined()
  })

  it('keeps the landing path without a query string', () => {
    expect(buildFirstTouch(new URLSearchParams(), '/join/abc?email=a@b.c#x', null).landing).toBe('/join/abc')
  })

  it('still keeps the campaign tags', () => {
    const touch = buildFirstTouch(new URLSearchParams('utm_source=ig&gclid=G1'), '/', null)
    expect(touch.utm?.source).toBe('ig')
    expect(touch.gclid).toBe('G1')
  })
})
