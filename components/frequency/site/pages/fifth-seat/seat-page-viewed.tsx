'use client'

// One count each time the Fifth Seat page is opened in a browser (LIVE-4600): the first step of the path the
// Console reads, ahead of "pressed Reserve" and "got a seat". It renders nothing.
//
// IT SENDS THE EVENT'S NAME AND NOTHING ELSE, on purpose. This is the one Fifth Seat event a browser may send
// and the one an ad pixel may be handed (lib/analytics/sanitize.ts), and the browser helper passes an event's
// props on to that pixel. Whether this person holds a seat, or arrived on someone's link, is ours alone, so
// neither is put in the event at all. trackClient already stays silent for a browser that has not allowed
// analytics.

import { useEffect } from 'react'
import { trackClient } from '@/components/analytics/track-provider'

export function SeatPageViewed() {
  useEffect(() => {
    trackClient('fifthseat.viewed')
  }, [])
  return null
}
