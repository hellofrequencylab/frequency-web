// THE SIGNED-OUT EVENTS INDEX (PERF-045; owner card 2026-12-02, "Light shell for signed-out /events").
//
// A signed-out /events used to render under app/(main), whose layout ships the member shell's eager
// script to every route beneath it, whatever that route draws (measured: ~1 MB of script before the
// first card photo on a throttled phone, LCP 6.4 s). The visitor only ever got the public chrome
// there. So proxy.ts now rewrites that request to app/(public)/events-public: the same body in the
// light public frame, and the address stays /events. Members, and every /events/* path, are untouched.
//
// PURE, so anon-events.test.ts drives it without a NextRequest.

export const EVENTS_PUBLIC_PATH = '/events-public'

/** The internal path a request for the events index renders, or null when it stays put. */
export function anonEventsRewrite(pathname: string, signedIn: boolean): string | null {
  if (signedIn) return null
  return pathname === '/events' || pathname === '/events/' ? EVENTS_PUBLIC_PATH : null
}
