import { describe, expect, it } from 'vitest'
import { adjustFilter, NO_ADJUST } from './image-edit'

describe('image edit helpers', () => {
  it('leaves an untouched picture unfiltered', () => {
    expect(adjustFilter(NO_ADJUST)).toBe('none')
  })
  it('writes only the adjustments that changed', () => {
    expect(adjustFilter({ brightness: 120, contrast: 100, saturation: 0 })).toBe('brightness(120%) saturate(0%)')
  })
})
