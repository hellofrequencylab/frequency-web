import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
import { pickSourceImage } from './source-cover'

describe('pickSourceImage (LIVE-3521)', () => {
  it('unwraps an Eventbrite /_next/image og:image to the CDN picture', () => {
    const og =
      'https://www.eventbrite.com/_next/image?url=https%3A%2F%2Fimg.evbuc.com%2Fhttps%253A%252F%252Fcdn.evbuc.com%252Fimages%252F1%252Foriginal.jpg%3Fw%3D940&w=940&q=75'
    expect(pickSourceImage({}, og)).toBe('https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1%2Foriginal.jpg?w=940')
  })
  it('prefers a picture we already noted, and refuses anything not https', () => {
    expect(pickSourceImage({ source_image_url: 'https://a.example/p.png' }, 'https://b.example/q.png')).toBe('https://a.example/p.png')
    expect(pickSourceImage({}, 'http://b.example/q.png')).toBeNull()
    expect(pickSourceImage(null, null)).toBeNull()
  })
})
