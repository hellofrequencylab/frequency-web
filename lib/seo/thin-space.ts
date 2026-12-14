// When a Space profile has too little on it to be worth a search result (SCAN-1617).
//
// The 2026-12-14 production crawl found ten Space profiles in the sitemap whose page is only the
// shared chrome: a name, "More from this Space", "Reviews" and the sign-in card, 41 to 57 words in
// all (/spaces/coastal-hub, /spaces/encinitas-nexus, /spaces/awesome-possum ...). A site with many of
// those reads as thin, and they crowd the crawl budget the real listings need.
//
// A Space is thin when it has NOT arranged its page (no saved profileLayout, so the visitor gets the
// bare fallback), says fewer than SPOTLIGHT_MIN_WORDS words about itself across its About and tagline,
// and has no upcoming events. Any one of those three is enough to be indexed. The page still opens for
// everyone with the link; it says noindex, follow and stays out of the sitemap until the owner adds
// something. PURE: the sitemap reader and the page metadata share this one rule.

import { SPOTLIGHT_MIN_WORDS, wordCount } from './thin-spotlight'

interface ThinSpaceInput {
  /** The Space's `preferences` jsonb, as stored. */
  preferences: unknown
  /** `spaces.about`, the long About text. */
  about?: string | null
  /** `spaces.tagline`, the one-line positioning. */
  tagline?: string | null
  /** Upcoming published events, or null when the count could not be read (null never makes a Space thin). */
  upcomingEvents: number | null
}

function prefs(preferences: unknown): Record<string, unknown> {
  return preferences && typeof preferences === 'object' && !Array.isArray(preferences)
    ? (preferences as Record<string, unknown>)
    : {}
}

/** True when the owner has saved an arrangement for the profile page (any non-empty layout node). */
function hasArrangedPage(preferences: unknown): boolean {
  const layout = prefs(preferences).profileLayout
  if (!layout || typeof layout !== 'object') return false
  return Object.keys(layout as object).length > 0
}

function profileAbout(preferences: unknown): string {
  const data = prefs(preferences).profileData
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ''
  const about = (data as Record<string, unknown>).about
  return typeof about === 'string' ? about : ''
}

/** True when a Space profile is too empty for the page to be indexed. */
export function isThinSpace(input: ThinSpaceInput): boolean {
  if (input.upcomingEvents === null || input.upcomingEvents > 0) return false
  if (hasArrangedPage(input.preferences)) return false
  const words = wordCount(input.about) + wordCount(profileAbout(input.preferences)) + wordCount(input.tagline)
  return words < SPOTLIGHT_MIN_WORDS
}
