import { describe, expect, it } from 'vitest'
import { PIXEL_SAFE_ATTRIBUTION_QUERY_BROWSER_SOURCE, pixelSafeAttributionQuery } from './sanitize'

// LIVE-3534: the pairs Frequency's own short links carry reach GA4, in both twins; labels still stay off.
describe('short-link traffic keeps its source in GA4 (LIVE-3534)', () => {
  const browser = new Function(`return (${PIXEL_SAFE_ATTRIBUTION_QUERY_BROWSER_SOURCE})`)() as (s: string) => string
  const kept = [
    ['local-groups', 'social'],
    ['share', 'social'],
    ['outreach', 'email'],
    ['outreach', 'whatsapp'],
    ['nextdoor', 'social'],
    ['flyer', 'print'],
    ['deal_email', 'founder_email'],
  ]
  it.each(kept)('keeps %s / %s and drops the label campaign and content', (source, medium) => {
    const search = `?utm_source=${source}&utm_medium=${medium}&utm_campaign=local-groups-dec&utm_content=felicia-manifest`
    expect(pixelSafeAttributionQuery(search)).toBe(`?utm_source=${source}&utm_medium=${medium}`)
    expect(browser(search)).toBe(pixelSafeAttributionQuery(search))
  })
  it('still drops an unknown pair', () => {
    expect(pixelSafeAttributionQuery('?utm_source=local-groups&utm_medium=email')).toBe('')
    expect(browser('?utm_source=outreach&utm_medium=sms')).toBe('')
  })
})
