// The Sunday digest and the Thursday "This week in" email both list events near a member. Someone who got Thursday's
// email this ISO week already has that list, so Sunday leaves it out (EMAIL-097, owner gameplan 2026-12-01: fewer,
// non-repeating emails). PURE, so the cron and the tests share it.

type DigestParts = {
  dispatches: readonly unknown[]
  upcomingEvents: readonly unknown[]
  nearbyEvents: readonly unknown[]
  goAgain?: readonly unknown[]
}

/** The digest to send, or null when, without the nearby list, there is nothing of the member's own to show. */
export function withoutRepeatedNearby<T extends DigestParts>(payload: T, gotThisWeekEmail: boolean): T | null {
  if (!gotThisWeekEmail) return payload
  const trimmed = { ...payload, nearbyEvents: [] as T['nearbyEvents'] }
  const hasOwn = trimmed.dispatches.length > 0 || trimmed.upcomingEvents.length > 0 || (trimmed.goAgain?.length ?? 0) > 0
  return hasOwn ? trimmed : null
}
