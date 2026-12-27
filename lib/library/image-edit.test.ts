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

describe('skipsEditing', () => {
  it('leaves SVGs and GIFs alone and edits photos', async () => {
    const { skipsEditing } = await import('./image-edit')
    expect(skipsEditing('image/svg+xml', 'logo.svg')).toBe(true)
    expect(skipsEditing('', 'party.GIF')).toBe(true)
    expect(skipsEditing('image/jpeg', 'me.jpg')).toBe(false)
    expect(skipsEditing('', 'IMG_0001.HEIC')).toBe(false)
  })
})
