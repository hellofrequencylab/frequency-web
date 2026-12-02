import { describe, expect, it } from 'vitest'
import { cardPhotoPath, originalFromCardUrl } from './card-photo'

const BASE = 'https://x.supabase.co/storage/v1/object/public'

describe('card photos (PERF-047)', () => {
  it('puts the card beside the original under _cards/', () => {
    expect(cardPhotoPath('abc/cover.jpg')).toBe('_cards/abc/cover.jpg')
    expect(cardPhotoPath('/abc/cover.jpg')).toBe('_cards/abc/cover.jpg')
  })

  it('recovers the original from a card URL', () => {
    expect(originalFromCardUrl(`${BASE}/event-media/_cards/abc/cover.jpg`)).toBe(`${BASE}/event-media/abc/cover.jpg`)
  })

  it('leaves anything that is not a card alone', () => {
    expect(originalFromCardUrl(`${BASE}/event-media/abc/cover.jpg`)).toBeNull()
    expect(originalFromCardUrl('https://example.com/a.jpg')).toBeNull()
  })
})
