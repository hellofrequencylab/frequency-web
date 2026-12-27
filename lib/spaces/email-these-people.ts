// EMAIL THESE PEOPLE (EMAIL-146, smart email plan 2.2). Pure and client-safe. A list a Space team is looking at
// (its members, a membership tier, a circle, an event's guests) opens the Space's email composer with that
// list already picked as the audience. The key is one of the broadcast segment keys (lib/spaces/broadcast-
// audience.ts): `members`, `tier:<id>`, `circle:<id>`, `event:<id>`. The composer only accepts a key the Space
// itself lists, and a member-segment audience always sends under the marketing consent bar, so a link can
// never widen who is emailed or soften the consent check.

const SEGMENT_KEY_RE = /^(members|(tier|circle|event):[A-Za-z0-9_-]{1,64})$/

/** The composer link for one list of this Space. Null for a key that is not a segment key. Pure. */
export function emailThesePeopleHref(slug: string, key: string): string | null {
  if (!SEGMENT_KEY_RE.test(key)) return null
  return `/spaces/${encodeURIComponent(slug)}/settings/email?to=${encodeURIComponent(key)}`
}

/** The `?to=` key to preset, only when the Space lists it (so a stale or forged key presets nothing). Pure. */
export function presetSegmentKey(to: unknown, listed: readonly string[]): string | null {
  if (typeof to !== 'string' || !SEGMENT_KEY_RE.test(to)) return null
  return listed.includes(to) ? to : null
}
