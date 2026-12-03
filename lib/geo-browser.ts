// Browser geolocation as a promise — used by "use my location" (listing create/edit, the beta join's town
// step) and "near me" sorting (marketplace browse). Resolves null if unavailable, denied, or unanswered, so
// callers degrade gracefully. Client-only (guards `navigator`).
//
// HARD DEADLINE (2026-12-03, a beta signup stalled on "Finding you…"): the browser's own `timeout` only starts
// once permission is granted, so a permission prompt that is dismissed or ignored (iPhone Safari does this)
// would leave the promise pending forever and the button spinning. A wall-clock deadline settles it to null,
// and every caller already falls back to typing a town.

/** The longest a caller ever waits, permission prompt included. */
const BROWSER_POSITION_DEADLINE_MS = 12_000

export function getBrowserPosition(deadlineMs = BROWSER_POSITION_DEADLINE_MS): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null)
    let settled = false
    const done = (v: { lat: number; lng: number } | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(v)
    }
    const timer = setTimeout(() => done(null), deadlineMs)
    try {
      navigator.geolocation.getCurrentPosition(
        (p) => done({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => done(null),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
      )
    } catch {
      done(null)
    }
  })
}
