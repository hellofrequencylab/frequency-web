// THE LEADERSHIP KEY (LIVE-862). PURE. The Executive Overview and the Yearly Calendar it once served were
// retired (owner 2026-12-15, LIVE-3874: "remove executive overview and yearly cal ... from the site as
// well"): no console page, no website admin page, no menu link reads or writes the overview any more.
//
// 🔴 WHAT STAYS: an overview written before the retirement may still sit on `space_private_state` or, from
// before SCAN-827, as a leftover `programOverview` key on `spaces.preferences`, which is anon-readable.
// `withoutLeadershipPreferences` keeps stripping that key from every public projection, and
// lib/spaces/preferences-patch.ts keeps it reserved, so nothing written there can resurface.

/** The preferences key that held the executive overview Markdown. */
export const PROGRAM_OVERVIEW_KEY = 'programOverview'

function asRecord(preferences: unknown): Record<string, unknown> | null {
  return preferences && typeof preferences === 'object' && !Array.isArray(preferences)
    ? (preferences as Record<string, unknown>)
    : null
}

/** Preferences with every leadership-only key removed: what a public projection of a Space may carry.
 *  Returns the input untouched when it holds none, so the common case allocates nothing. */
export function withoutLeadershipPreferences<T>(preferences: T): T {
  const rec = asRecord(preferences)
  if (!rec || !(PROGRAM_OVERVIEW_KEY in rec)) return preferences
  const rest = { ...rec }
  delete rest[PROGRAM_OVERVIEW_KEY]
  return rest as T
}

/** The small line under a pencilled-in gathering: the description's one-word opener (the seasonal feast
 *  it falls on) and where it sits in its sign, as "Imbolc · mid-Aquarius". Null when the description does
 *  not open with one word. */
export function gatheringNote(description: string | null | undefined, signName: string): string | null {
  const first = /^\s*([A-Z][\w'-]*)\./.exec(description ?? '')
  return first ? `${first[1]} · mid-${signName}` : null
}
