import { describe, expect, it } from 'vitest'
import { inLaunchMarket, pickHomeRegion } from './home-region'

const regions = [
  { id: 'enc', slug: 'encinitas' },
  { id: 'car', slug: 'carlsbad' },
]

describe('pickHomeRegion', () => {
  it('gives the launch region when no town was typed', () => {
    expect(pickHomeRegion('', regions)).toBe('enc')
    expect(pickHomeRegion('   ', regions)).toBe('enc')
  })
  it('gives the launch region for a town or zip in the market', () => {
    for (const place of ['Carlsbad, California, United States', 'Leucadia, California, United States', 'South Oceanside, California, United States', 'san marcos', '92024', '92107', 'SD County Water Authority Aqueduct Area, California, United States']) {
      expect(pickHomeRegion(place, regions)).toBe('enc')
    }
  })
  it('gives no region for a place outside the market', () => {
    for (const place of ['Memphis, Tennessee, United States', 'Red Bluff, California, United States', 'Melbourne, Victoria, Australia', '68506', 'Vistaville']) {
      expect(pickHomeRegion(place, regions)).toBeNull()
    }
  })
  it('answers null when the launch region is not seeded', () => {
    expect(pickHomeRegion('', [{ id: 'car', slug: 'carlsbad' }])).toBeNull()
  })
  it('reads whole words only', () => {
    expect(inLaunchMarket('Vista')).toBe(true)
    expect(inLaunchMarket('Vistaville')).toBe(false)
    expect(inLaunchMarket('Encinitas, CA')).toBe(true)
  })
  it('reads a picked place in another state as elsewhere, whatever the town is called', () => {
    expect(inLaunchMarket('Buena Vista Township, Michigan, United States')).toBe(false)
    expect(inLaunchMarket('Delmar, New York, United States')).toBe(false)
  })
})
