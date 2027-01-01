import { describe, it, expect } from 'vitest'
import { bocLadder } from './boc-ladder'
import { BOC_PRICE, bocBonusLabel, bocBonusStage, bocPriceLine } from './boc-offer'

// The course page's ladder (owner 2026-12-16): Year first against an honest anchor, course alone second, and the
// course buyer's thank-you offers the Year for the difference.
describe('bocLadder', () => {
  it('reads the anchor, the saving and the add-the-Year price from the catalog in December', () => {
    expect(bocLadder(Date.parse('2026-12-20T18:00:00Z'))).toEqual({
      yearPrice: '$441',
      anchor: '$888',
      saving: '$447',
      addYear: '$43',
    })
  })

  it('changes both course descriptions before the first session and keeps the credit', () => {
    const switchAt = Date.parse('2027-02-04T08:00:00Z')
    expect(bocBonusStage(switchAt - 1)).toBe('live')
    expect(bocBonusLabel(switchAt - 1)).toContain('live from February 4')
    expect(bocPriceLine(switchAt - 1)).toContain('paid by February 3 Pacific')
    expect(bocBonusStage(switchAt)).toBe('recordings')
    for (const line of [bocBonusLabel(switchAt), bocPriceLine(switchAt)]) {
      expect(line).toContain('recordings and a seat in the next live run')
      expect(line).toContain('March 31')
    }
    expect(bocLadder(switchAt)?.addYear).toBe('$43')
  })

  it('still shows in March, while the Year carries the recordings and the next run', () => {
    expect(bocLadder(Date.parse('2027-03-20T18:00:00Z'))?.addYear).toBe('$43')
  })

  it('is gone once the Founding Year stops selling', () => {
    const launch = Date.parse('2027-04-01T07:00:00Z')
    expect(bocLadder(launch - 1)?.addYear).toBe('$43')
    expect(bocBonusStage(launch - 1)).toBe('recordings')
    expect(bocLadder(launch)).toBeNull()
    expect(bocBonusLabel(launch)).toBeNull()
    expect(bocPriceLine(launch)).toBe(`${BOC_PRICE}.`)
  })
})
