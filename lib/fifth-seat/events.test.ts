import { describe, expect, it } from 'vitest'
import { ANALYTICS_EVENTS, isClientEvent, isTrackedEvent } from '@/lib/analytics/events'
import { pixelAllowsEvent } from '@/lib/analytics/sanitize'

const fifthSeat = ANALYTICS_EVENTS.filter((event) => event.name.startsWith('fifthseat.'))

describe('Fifth Seat events', () => {
  it('registers the page view, the link open and the three seat events', () => {
    expect(fifthSeat.map((event) => event.name).sort()).toEqual([
      'fifthseat.invite_opened',
      'fifthseat.released',
      'fifthseat.reserve_started',
      'fifthseat.reserved',
      'fifthseat.viewed',
    ])
    for (const event of fifthSeat) expect(isTrackedEvent(event.name)).toBe(true)
  })

  it('lets the browser send the page view and nothing else, so a reservation cannot be faked from a page', () => {
    expect(fifthSeat.filter((event) => isClientEvent(event.name)).map((event) => event.name)).toEqual(['fifthseat.viewed'])
  })

  it('keeps who reserved, invited or let go off every ad pixel: only the page view may leave', () => {
    for (const event of fifthSeat) expect(pixelAllowsEvent(event.name)).toBe(event.name === 'fifthseat.viewed')
  })

  it('carries no person in a description: props are closed values only', () => {
    for (const event of fifthSeat) expect(event.description).not.toMatch(/email|name\b|handle|profileId/i)
  })
})
