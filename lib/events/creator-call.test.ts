import { describe, expect, it } from 'vitest'
import { HOUSE_SPACE_SLUG } from '@/lib/courses/tracks'
import {
  CREATOR_CALL_BOOKING_SLUG,
  CREATOR_CALL_SERVICE_ID,
  ROOT_SPACE_SLUG,
  rootBookingRedirect,
} from './creator-call'

// LIVE-3015: the walkthrough was booked on the blank root Space, so guests saw a gray "F" and "Add a tagline"
// instead of the branded Frequency Space. These pin that it never points there again.
describe('creator call booking Space', () => {
  it('books on the branded Frequency Space, never the root Space', () => {
    expect(CREATOR_CALL_BOOKING_SLUG).not.toBe(ROOT_SPACE_SLUG)
    expect(CREATOR_CALL_BOOKING_SLUG).toBe(HOUSE_SPACE_SLUG)
    expect(rootBookingRedirect({ service: CREATOR_CALL_SERVICE_ID })).toBe(`/spaces/hq/book?service=${CREATOR_CALL_SERVICE_ID}`)
  })

  it('sends an old root booking link to the branded Space with its query intact', () => {
    expect(rootBookingRedirect({ service: 'e04a1d31', utm_source: 'deal_email', at: undefined })).toBe(
      '/spaces/hq/book?service=e04a1d31&utm_source=deal_email',
    )
    expect(rootBookingRedirect({})).toBe('/spaces/hq/book')
  })
})
