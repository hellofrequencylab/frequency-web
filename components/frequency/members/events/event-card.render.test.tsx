// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { EventRow } from '@/app/(main)/events/index-data'
import { FqEventCard } from './event-card'
import { CardPhotoFallback } from './card-photo-fallback'

vi.mock('@/app/(main)/events/index-data', () => ({ formatWhen: () => 'Sunday at 10am' }))
vi.mock('@/components/frequency/members/go-button', () => ({ GoButton: () => null }))

const sample: EventRow = {
  id: 'sample',
  slug: 'sound-bath',
  title: 'Sunset sound bath',
  location: null,
  starts_at: '2027-01-03T10:00:00Z',
  ends_at: null,
  is_cancelled: false,
  scope_type: 'public',
  scope_id: 'public',
  category: null,
  energy_tag: null,
  capacity: null,
  attendance_mode: 'online',
  price_cents: null,
  cover_image_path: null,
  host: null,
  host_space: { status: 'active', name: 'Example', brand_name: null, brand_logo_url: '/brand/mark.png' },
}
const data = {
  coverUrls: {},
  coverFocus: {},
  rsvpCounts: {},
  myRsvps: new Set<string>(),
  priceLabels: {},
  circleNames: {},
  nowDate: new Date('2026-12-20T15:00:00Z'),
  myProfileId: null,
}

describe('Event thumbnail and Space mark', () => {
  it('keeps the host crop and loads the first row immediately', () => {
    const html = renderToStaticMarkup(
      <FqEventCard
        e={sample}
        first
        data={{ ...data, coverUrls: { sample: '/cover.jpg' }, coverFocus: { sample: '32% 24%' } }}
      />,
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const photo = doc.querySelector<HTMLImageElement>('.ev-ph')!
    expect(photo.style.objectPosition).toBe('32% 24%')
    expect(photo.getAttribute('src')).toBe('/cover.jpg')
    expect(photo.getAttribute('loading')).toBe('eager')
    expect(doc.querySelector('.ev-host-mark')?.getAttribute('src')).toBe('/brand/mark.png')
    expect(doc.querySelector('.ev-t')?.getAttribute('href')).toBe('/events/sound-bath')
    expect(doc.querySelector('.ev-price')).toBeNull()
  })
  it('uses the builder photo without exposing archived or invalid logos', () => {
    for (const space of [
      null,
      { ...sample.host_space!, status: 'archived' },
      { ...sample.host_space!, brand_logo_url: 'bad:logo' },
    ]) {
      const html = renderToStaticMarkup(<FqEventCard e={{ ...sample, host_space: space }} data={data} />)
      const doc = new DOMParser().parseFromString(html, 'text/html')
      expect(doc.querySelector('.ev-host-mark')).toBeNull()
      expect(doc.querySelector('.ev-ph')?.getAttribute('src')).toBe('/images/starter-circles/sound.jpg')
      expect(doc.querySelector('.ev-ph')?.getAttribute('loading')).toBe('lazy')
    }
  })
  it('recovers a missing thumbnail, then a failed original, without an error loop', () => {
    const root = createRoot(document.createElement('div'))
    flushSync(() => root.render(<CardPhotoFallback />))
    const photo = document.createElement('img')
    photo.className = 'ev-ph'
    photo.src = '/event-media/_cards/p.jpg'
    photo.dataset.fallback = '/images/starter-circles/still.jpg'
    document.body.appendChild(photo)
    try {
      photo.dispatchEvent(new Event('error'))
      expect(photo.getAttribute('src')).toMatch(/event-media\/p.jpg$/)
      photo.dispatchEvent(new Event('error'))
      expect(photo.getAttribute('src')).toBe('/images/starter-circles/still.jpg')
      photo.dispatchEvent(new Event('error'))
      expect(photo.hidden).toBe(true)
    } finally {
      root.unmount()
      photo.remove()
    }
  })
})
