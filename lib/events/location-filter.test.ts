import { describe, expect, it } from 'vitest'
import { eventLocationFilter } from './location-filter'

describe('shared event discovery links', () => {
  it('drops another member’s distance and nearest sort together for a visitor without a home', () => {
    expect(eventLocationFilter({ near: '10', sort: 'distance' }, false))
      .toEqual({ near: undefined, sort: undefined, needsHome: true })
  })
  it('keeps the selected non-location sort and warns only if proximity was requested', () => {
    expect(eventLocationFilter({ sort: 'popularity' }, false)).toMatchObject({ sort: 'popularity', needsHome: false })
    expect(eventLocationFilter({ near: '25', sort: 'popularity' }, false)).toMatchObject({ sort: 'popularity', needsHome: true })
    expect(eventLocationFilter({ sort: 'distance' }, false).needsHome).toBe(true)
  })
  it.each(['10', '25', '50'])('keeps %s km and nearest for a viewer with a home', (near) => {
    expect(eventLocationFilter({ near, sort: 'distance' }, true)).toEqual({ near, sort: 'distance', needsHome: false })
  })
  it.each(['', '0', '-10', 'NaN', '500', '1e1'])('never labels an unsupported radius %s', (near) => {
    expect(eventLocationFilter({ near }, true).near).toBeUndefined()
  })
})
