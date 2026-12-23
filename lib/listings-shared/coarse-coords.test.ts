import { describe, expect, it, vi } from 'vitest'
import { AREA_RADIUS_M, coarseCoords } from './coarse-coords'
import type { MarketListingWithAuthor } from '@/lib/marketplace'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
const { listingDetailFromMarket } = await import('./detail-view')

const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180, x = (a.lng - b.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (a.lat - b.lat) * r
  return Math.hypot(x, y) * 6371008
}
const listing = (pickup_precision: 'area' | 'exact') =>
  ({
    id: 'l', title: 'Bike', kind: 'offer', status: 'active', images: [], details: [], city: 'Encinitas', neighborhood: null,
    latitude: 33.036987, longitude: -117.291982, pickup_address: '1 Hidden Way', pickup_precision, author: null,
  }) as unknown as MarketListingWithAuthor

describe('coarseCoords', () => {
  it('stays inside the circle that is drawn, wherever the spot is', () => {
    for (let i = 0; i < 500; i++) {
      const spot = { lat: -80 + (i * 0.3207) % 160, lng: -179 + (i * 7.1093) % 358 }
      expect(metres(spot, coarseCoords(spot.lat, spot.lng)!)).toBeLessThan(AREA_RADIUS_M)
    }
  })
  it('rounds a city-only place further, and passes nothing through as nothing', () => {
    expect(coarseCoords(33.036987, -117.291982, 'city')).toEqual({ lat: 33, lng: -117.3 })
    expect(coarseCoords(null, 1)).toBeNull()
  })
})

describe('what a classified page carries', () => {
  it('an approximate listing carries neither the address nor the exact spot anywhere in its view', () => {
    const view = JSON.stringify(listingDetailFromMarket(listing('area'), { isOwner: false }))
    for (const secret of ['Hidden Way', '33.036987', '117.291982']) expect(view).not.toContain(secret)
    expect(view).toContain('33.04')
  })
  it('a lister who chose to show the exact spot gets it shown', () => {
    expect(listingDetailFromMarket(listing('exact'), { isOwner: false }).pickup).toMatchObject({ lat: 33.036987, exactAddress: '1 Hidden Way' })
  })
})
