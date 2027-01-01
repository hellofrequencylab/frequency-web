import { describe, it, expect } from 'vitest'
import { bocLadder } from './boc-ladder'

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

  it('still shows in January, while the Year carries the recordings and the next run', () => {
    expect(bocLadder(Date.parse('2027-01-20T18:00:00Z'))?.addYear).toBe('$43')
  })

  it('is gone once the Founding Year stops selling', () => {
    expect(bocLadder(Date.parse('2027-02-02T18:00:00Z'))).toBeNull()
  })
})
