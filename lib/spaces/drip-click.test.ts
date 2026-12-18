import { describe, expect, it } from 'vitest'
import { MAIL_SCANNER_WINDOW_MS, isDripLinkSourceTag, isLikelyMailScannerClick, parseDripLinkTitle } from './drip-click'
import { dripLinkSourceTag, dripLinkTitle } from './drip-merge'

const ENR = '3f1c2b4a-1111-4222-8333-944445555666'

describe('reading a drip click back (EMAIL-127)', () => {
  it('knows a drip link by the tag and title the sender writes', () => {
    expect(isDripLinkSourceTag(dripLinkSourceTag('ABCD1234-ffff-0000'))).toBe(true)
    expect(isDripLinkSourceTag('creator-beta-dec')).toBe(false)
    expect(isDripLinkSourceTag('outreach-whatsapp-group')).toBe(false)
    expect(isDripLinkSourceTag(null)).toBe(false)
    expect(parseDripLinkTitle(dripLinkTitle({ enrollmentId: ENR, stepOrder: 2, field: 'claim_link' }))).toEqual({ enrollmentId: ENR, stepOrder: 2, link: 'claim' })
    expect(parseDripLinkTitle(dripLinkTitle({ enrollmentId: ENR, stepOrder: 1, field: 'call_link' }))?.link).toBe('call')
    expect(parseDripLinkTitle('Deal email: abc claim')).toBeNull()
  })

  it('counts a click inside two minutes of the send as a mail scanner, and a later one as a person', () => {
    const sent = '2026-12-10T17:00:00.000Z'
    const at = (ms: number) => Date.parse(sent) + ms
    expect(MAIL_SCANNER_WINDOW_MS).toBe(120_000)
    expect(isLikelyMailScannerClick(sent, at(0))).toBe(true)
    expect(isLikelyMailScannerClick(sent, at(119_000))).toBe(true)
    expect(isLikelyMailScannerClick(sent, at(-2_000))).toBe(true) // clock skew
    expect(isLikelyMailScannerClick(sent, at(120_000))).toBe(false)
    expect(isLikelyMailScannerClick(sent, '2026-12-11T09:30:00Z')).toBe(false)
    expect(isLikelyMailScannerClick(null, at(5_000))).toBe(false)
    expect(isLikelyMailScannerClick('not a date', at(5_000))).toBe(false)
  })
})
