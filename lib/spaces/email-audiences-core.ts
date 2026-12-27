// EMAIL AUDIENCES, PURE HALF (EMAIL-154, plan 3.4, screens D7 / P10). Every list a Space can email, in one
// place: the built-in lists (everyone in your contacts, all members, each paid tier, each Circle, each
// upcoming event's guests), the Space's saved audiences, and its tags. One key per list, so the Audiences
// view, the count and the "Email these people" link all speak about the same people. No I/O.
//
// Keys:  all · members · tier:<id> · circle:<id> · event:<id>   (built in)
//        seg:<id>                                                (saved)
//        tag:<name>                                              (tag)
// A key maps to exactly one AudienceFilter, the same shape the composer and both send paths resolve, so a
// count here can never describe a different list than the one a send reaches.

import type { AudienceFilter } from '@/lib/spaces/audiences'

export type AudienceKind = 'built_in' | 'circle' | 'event' | 'saved' | 'tag'

export interface AudienceEntry {
  key: string
  label: string
  kind: AudienceKind
  /** One plain line under the title on the detail side. */
  about: string
}

export const ALL_CONTACTS_KEY = 'all'
const MEMBER_KEY_RE = /^(members|(tier|circle|event):[A-Za-z0-9_-]{1,64})$/
const SAVED_KEY_RE = /^seg:[A-Za-z0-9_-]{1,64}$/
const TAG_MAX = 80

/** The kind word shown beside each list (the screens' "Built in" / "Saved" / "Circle" / "Tag"). */
export const AUDIENCE_KIND_LABEL: Record<AudienceKind, string> = {
  built_in: 'Built in',
  circle: 'Circle',
  event: 'Event',
  saved: 'Saved',
  tag: 'Tag',
}

/** The one note every audience carries: who is never emailed, whatever the list says. */
export const ALWAYS_LEFT_OUT =
  'anyone who unsubscribed, bounced, marked you as spam, or is on the do not contact list.'

/** Every list of this Space in screen order: built in, then saved, then Circles and events, then tags. */
export function buildAudienceEntries(input: {
  memberSegments: readonly { key: string; label: string }[]
  saved: readonly { id: string; name: string }[]
  tags: readonly string[]
}): AudienceEntry[] {
  const builtIn: AudienceEntry[] = [
    { key: ALL_CONTACTS_KEY, label: 'Everyone in your contacts', kind: 'built_in', about: 'Every contact in this Space with an email address. It keeps itself up to date.' },
  ]
  const places: AudienceEntry[] = []
  for (const m of input.memberSegments) {
    if (!MEMBER_KEY_RE.test(m.key)) continue
    if (m.key === 'members') builtIn.push({ key: m.key, label: 'All members', kind: 'built_in', about: 'Every member of this Space. It keeps itself up to date, so there is nothing to set.' })
    else if (m.key.startsWith('tier:')) builtIn.push({ key: m.key, label: m.label, kind: 'built_in', about: 'Everyone on this membership tier right now.' })
    else if (m.key.startsWith('circle:')) places.push({ key: m.key, label: m.label, kind: 'circle', about: 'Everyone in this Circle, hosts included.' })
    else places.push({ key: m.key, label: m.label, kind: 'event', about: 'Everyone going or maybe going to this event.' })
  }
  const saved: AudienceEntry[] = input.saved.map((s) => ({ key: `seg:${s.id}`, label: s.name, kind: 'saved', about: 'An audience you saved. It updates itself as people match its rules.' }))
  const seen = new Set<string>()
  const tags: AudienceEntry[] = []
  for (const raw of input.tags) {
    const t = raw.trim()
    if (!t || t.length > TAG_MAX || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase())
    tags.push({ key: `tag:${t}`, label: t, kind: 'tag', about: `Every contact tagged ${t}.` })
  }
  return [...builtIn, ...saved, ...places, ...tags]
}

/** The filter one key resolves through. Null for a key that is not a list. Pure. */
export function audienceFilterForKey(key: string): AudienceFilter | null {
  if (key === ALL_CONTACTS_KEY) return { tag: null }
  if (MEMBER_KEY_RE.test(key)) return { tag: null, memberSegment: key }
  if (SAVED_KEY_RE.test(key)) return { tag: null, segmentId: key.slice(4) }
  if (key.startsWith('tag:')) {
    const t = key.slice(4).trim()
    return t && t.length <= TAG_MAX ? { tag: t } : null
  }
  return null
}

/** The picked list: the `?aud=` key when this Space lists it, else the first list. Pure. */
export function pickAudience(entries: readonly AudienceEntry[], aud: unknown): AudienceEntry | null {
  if (typeof aud === 'string') {
    const hit = entries.find((e) => e.key === aud)
    if (hit) return hit
  }
  return entries[0] ?? null
}

/** The Audiences view address for one list. Pure. */
export function audienceViewHref(slug: string, key: string): string {
  return `/spaces/${encodeURIComponent(slug)}/settings/email?view=audiences&aud=${encodeURIComponent(key)}`
}

/** "Email these people": the writer with this list already picked. Pure. */
export function emailAudienceHref(slug: string, key: string): string {
  return `/spaces/${encodeURIComponent(slug)}/settings/email?to=${encodeURIComponent(key)}`
}

/** A `?to=` key for a saved audience or a tag, only when the Space lists it (a forged key presets
 *  nothing). Member lists keep their own preset (EMAIL-146). Pure. */
export function presetSavedAudience(
  to: unknown,
  saved: readonly { id: string }[],
  tags: readonly string[],
): AudienceFilter | null {
  if (typeof to !== 'string') return null
  if (SAVED_KEY_RE.test(to)) return saved.some((s) => `seg:${s.id}` === to) ? { tag: null, segmentId: to.slice(4) } : null
  if (to.startsWith('tag:')) {
    const t = to.slice(4)
    return tags.includes(t) ? { tag: t } : null
  }
  if (to === ALL_CONTACTS_KEY) return { tag: null }
  return null
}

/** "214 people get it today" / "1 person gets it today" / "Nobody gets it today". Pure. */
export function audienceCountLine(eligible: number): string {
  if (eligible <= 0) return 'Nobody gets it today'
  return eligible === 1 ? '1 person gets it today' : `${eligible.toLocaleString('en-US')} people get it today`
}
