// THE BUILDER CARRY (LIVE-3122, owner 2026-12-04): what a person already told us rides into the next builder, so no
// builder asks again for a name, a line or a link that a Spotlight or a Space already holds. One set of known facts
// (from the profile and the newest Space for a member, from the other builders' saved drafts for a visitor) and one
// map from those facts to each builder's fields. A carried value only fills a field that is still empty; what the
// person types always wins. PURE and client-safe.

import type { FeatureId } from './catalog'
import type { FeatureDraft } from './draft'

/** What we already know about the person and what they run. Every field optional; blanks carry nothing. */
export interface KnownFacts {
  /** Their name as the Spotlight shows it (the profile display name). */
  name?: string
  /** Their Spotlight line (the profile bio). */
  line?: string
  /** Their Spotlight link (the profile website). */
  link?: string
  /** Their profile handle, a good first guess for a Space address. */
  handle?: string
  /** The town they gave us. */
  place?: string
  email?: string
  phone?: string
  /** The newest Space they run, when they run one. */
  spaceName?: string
  spaceLine?: string
  spaceAbout?: string
}

const clean = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, ' ').trim()

/** The text cut to fit `max`: the whole of it when it fits, else its first sentence when that fits, else cut on the last
 *  word that fits. Never mid-word, never an empty answer from a non-empty text. */
export function firstLine(text: string | null | undefined, max: number): string {
  const t = clean(text)
  if (t.length <= max) return t
  const sentence = t.split(/(?<=[.!?])\s+/)[0] ?? ''
  if (sentence && sentence.length <= max) return sentence
  const cut = t.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return (space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:-]+$/g, '')
}

/** The fields a builder starts with, from what is known. Empty fields are left out, so a seed never blanks anything. */
export function seedFor(feature: FeatureId, known: KnownFacts): Partial<FeatureDraft> {
  const name = clean(known.name)
  const spaceName = clean(known.spaceName) || name
  const raw: Record<string, string> = (() => {
    switch (feature) {
      case 'spotlight':
        return { name, line: firstLine(known.line, 300), link: clean(known.link) }
      case 'space':
        // A new Space: the person's own name and line are the best first answer (a Spotlight upgrading to a Space).
        return { name, handle: clean(known.handle), tagline: firstLine(known.line, 160) }
      case 'website':
        return { name: spaceName, headline: firstLine(known.spaceLine || known.line, 120), about: firstLine(known.spaceAbout || known.line, 600) }
      case 'email':
        return { from: spaceName }
      default:
        return {}
    }
  })()
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => v))
}

/** A visitor's known facts, read from the drafts the other builders saved in this browser. `read` answers a feature's
 *  saved draft or null. The Spotlight's answers are the person; the Space's are what they run. */
export function knownFromDrafts(read: (feature: FeatureId) => FeatureDraft | null): KnownFacts {
  const spot = read('spotlight') ?? {}
  const space = read('space') ?? {}
  const site = read('website') ?? {}
  return {
    name: spot.name || space.name || undefined,
    line: spot.line || space.tagline || undefined,
    link: spot.link || undefined,
    handle: space.handle || undefined,
    spaceName: space.name || site.name || undefined,
    spaceLine: space.tagline || site.headline || undefined,
    spaceAbout: site.about || undefined,
  }
}

/** The draft with its empty fields filled from `seed`. A field the person already has (typed or restored) stays. */
export function fillEmpty(draft: FeatureDraft, seed: Partial<FeatureDraft>): FeatureDraft {
  const out = { ...draft }
  for (const [k, v] of Object.entries(seed)) if (v && !(out[k] ?? '').trim()) out[k] = v
  return out
}
