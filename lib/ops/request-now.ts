// ONE CLOCK AND ONE READ PER REQUEST (LIVE-3747).
//
// A role dashboard renders several cards at once, and the year-one scoreboard, the Money card, the budget
// and the weekly check-in all stand on the same money read (which calls Stripe). Each loader in lib/ops
// defaults its `now` to requestNow(), so every card in one request holds the SAME instant, and a loader
// wrapped in perRequest() runs once per instant and hands every caller the same answer.
//
// React's cache() keeps its memory for one server request only, so nothing is ever shared between two
// people or two page loads. Outside a request (a test, a script) it does not remember anything and every
// call runs. A caller that passes its own `now` (a test, a save that must read fresh) gets its own run.

import { cache } from 'react'

/** The instant this request started reading. The same Date for every caller in one request. */
export const requestNow = cache((): Date => new Date())

/** Wrap a loader so one instant is computed once per request, however many cards ask. */
export function perRequest<T>(compute: (now: Date) => Promise<T>): (now: Date) => Promise<T> {
  const byInstant = cache((ms: number) => compute(new Date(ms)))
  return (now) => byInstant(now.getTime())
}
