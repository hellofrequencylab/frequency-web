// LIVE-3533: an organizer who opens their claim link signed out, then signs up by any door (the header Join, Google,
// a typed /join), used to come back to their event without the ?claim= link and saw no Claim at all. The listing they
// arrived on now remembers the link in this browser for a week, so the signed-in return still offers the one-tap
// claim. It only re-offers what the link already proved; it never claims by itself.

export const CLAIM_LINK_COOKIE = 'fq_claim_link'
export const CLAIM_LINK_MAX_AGE = 7 * 24 * 60 * 60

/** The cookie value for a claim link: `<slug>:<token>`. */
export function claimLinkCookieValue(slug: string, token: string): string {
  return `${slug}:${token}`
}

/** The remembered token for this event, or undefined when the cookie names another event or is malformed. */
export function rememberedClaimToken(slug: string, raw: string | undefined | null): string | undefined {
  if (!raw) return undefined
  const at = raw.lastIndexOf(':')
  if (at <= 0) return undefined
  const token = raw.slice(at + 1)
  return raw.slice(0, at) === slug && token ? token : undefined
}
