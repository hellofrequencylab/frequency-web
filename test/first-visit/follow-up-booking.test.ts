import { describe, expect, it } from 'vitest'
import { checkFollowUpAgreement, followUpBooking, type BookingView, type FollowUpBooking } from './follow-up-booking'

// This tests the CHECK, against an in-memory stand-in. It says nothing about Path A's booking code.

const slot = { spaceId: 'sample-studio', startsAt: '2027-03-16T10:00:00.000Z', timeZone: 'UTC', referral: null }

function standIn(fault?: 'double' | 'books on open' | 'public entry' | 'no activity' | 'direct') {
  const rows: string[] = []
  const booking: FollowUpBooking = {
    async createBooking() {
      if (rows.length && fault !== 'double') return { error: 'That time was just taken.' }
      rows.push(`b${rows.length + 1}`)
      return { data: undefined }
    },
    cancelBooking: async () => ({ data: undefined }),
  }
  const view: BookingView = {
    openService: async () => { if (fault === 'books on open') rows.push('opened') },
    bookingIds: async () => [...rows],
    calendarLayers: async () => [fault === 'public entry' ? 'public' : 'private'],
    activities: async () => (fault === 'no activity' ? [] : rows.map((id) => ({ key: `booking:${id}`, referral: fault === 'direct' ? 'direct' : null }))),
  }
  return { booking, view }
}

describe('follow-up booking boundary', () => {
  it('passes a stand-in that keeps the agreement', async () => {
    const { booking, view } = standIn()
    expect(await checkFollowUpAgreement(booking, view, slot)).toBe('b1')
  })

  it.each([
    ['double', /two confirmations/], ['books on open', /opening a service/], ['public entry', /private Calendar/],
    ['no activity', /one timeline activity/], ['direct', /QR source/],
  ] as const)('catches a stand-in with the fault "%s"', async (fault, rule) => {
    const { booking, view } = standIn(fault)
    await expect(checkFollowUpAgreement(booking, view, slot)).rejects.toThrow(rule)
  })

  it('is still unconnected on this branch', () => {
    expect(followUpBooking).toBeNull()
  })
})
