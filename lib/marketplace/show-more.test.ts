import { describe, expect, it } from 'vitest'
import { showCount, showMoreHref } from './show-more'

describe('show more', () => {
  it('loads whole steps, never fewer than one and never past the ceiling', () => {
    expect(['', undefined, '1', 'x', '-5'].map((v) => showCount(v, 40))).toEqual([40, 40, 40, 40, 40])
    expect(showCount('80', 40)).toBe(80)
    expect(showCount('99999', 60)).toBe(360)
  })

  it('keeps every filter on the link and drops the old count', () => {
    expect(showMoreHref('/housing', { type: 'room', amenity: ['ac', 'heat'], max: '', show: '40' }, 40, 40, true)).toBe(
      '/housing?type=room&amenity=ac&amenity=heat&show=80',
    )
  })

  it('offers nothing when everything is shown', () => {
    expect(showMoreHref('/housing', {}, 40, 40, false)).toBeNull()
    expect(showMoreHref('/housing', {}, 400, 40, true)).toBeNull()
  })
})
