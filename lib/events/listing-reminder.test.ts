import { describe, expect, it } from 'vitest'
import { listingReminderDedupeKey, listingReminderSendAt } from './listing-reminder'

const H = 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 11, 19, 0, 0)

describe('listingReminderSendAt (LIVE-3546)', () => {
  it('sends a day before an event that is days away', () => {
    expect(listingReminderSendAt(NOW + 72 * H, NOW)?.getTime()).toBe(NOW + 48 * H)
  })
  it('sends right away when the event is less than a day out', () => {
    expect(listingReminderSendAt(NOW + 10 * H, NOW)?.getTime()).toBe(NOW)
  })
  it('refuses an event starting within three hours, or already past', () => {
    expect(listingReminderSendAt(NOW + 2 * H, NOW)).toBeNull()
    expect(listingReminderSendAt(NOW - H, NOW)).toBeNull()
    expect(listingReminderSendAt(Number.NaN, NOW)).toBeNull()
  })
})

describe('listingReminderDedupeKey (LIVE-3546)', () => {
  it('is one key per address and event, whatever the casing', () => {
    expect(listingReminderDedupeKey('e1', ' A@B.co ')).toBe(listingReminderDedupeKey('e1', 'a@b.co'))
    expect(listingReminderDedupeKey('e1', 'a@b.co')).not.toBe(listingReminderDedupeKey('e2', 'a@b.co'))
  })
})
