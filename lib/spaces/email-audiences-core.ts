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

/** One rule of a saved audience in words (screen D7): "People tagged" + "Course leads". */
export interface AudienceRule {
  lead: string
  value: string
}

const BAND_WORDS: Record<string, string> = {
  high: 'often',
  medium: 'now and then',
  low: 'rarely',
  resonant: 'close to you',
  cooling: 'cooling off',
  at_risk: 'drifting away',
}

/** A saved audience's stored rules, in the order a person reads them, first "People", then "and". Pure.
 *  `labelFor` names a member segment key (a Circle, tier or event). Unknown facets are left out. */
export function audienceRuleLines(filter: AudienceFilter, labelFor: (key: string) => string | null): AudienceRule[] {
  const raw: AudienceRule[] = []
  const seg = filter.memberSegment?.trim()
  if (seg) raw.push({ lead: 'in', value: seg === 'members' ? 'All members' : labelFor(seg) ?? 'a list that is gone' })
  const tag = filter.tag?.trim()
  if (tag) raw.push({ lead: 'tagged', value: tag })
  if (filter.engagementDepth) raw.push({ lead: 'who show up', value: BAND_WORDS[filter.engagementDepth] ?? filter.engagementDepth })
  if (filter.resonanceTier) raw.push({ lead: 'who are', value: BAND_WORDS[filter.resonanceTier] ?? filter.resonanceTier })
  if (filter.churnRisk) raw.push({ lead: 'with a chance of going quiet that is', value: filter.churnRisk })
  if (filter.consent === 'subscribed') raw.push({ lead: 'who', value: 'said yes to email' })
  return raw.map((r, i) => ({ lead: `${i === 0 ? 'People' : 'and'} ${r.lead}`, value: r.value }))
}

/** Initials for a sample person: two letters from the name, else the address. Pure. */
export function personInitials(name: string | null, email: string): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return email.slice(0, 2).toUpperCase()
}

/** The Audiences screen in the Email app (EMAIL-195, D7 / P10) for one list, or the list of lists. Pure. */
export function audienceAppHref(slug: string, key?: string | null): string {
  const base = `/spaces/${encodeURIComponent(slug)}/email/audiences`
  return key ? `${base}?aud=${encodeURIComponent(key)}` : base
}

/** The rule rows a list opens with when it is duplicated into a new audience. Null for a list no rule can say
 *  (everyone in your contacts, or a saved audience with rules the editor does not draw). Pure. */
export function duplicateRulesFor(key: string): { kind: 'event' | 'circle' | 'membership' | 'tag'; value: string }[] | null {
  if (key.startsWith('tag:')) return [{ kind: 'tag', value: key.slice(4) }]
  if (key.startsWith('event:')) return [{ kind: 'event', value: key }]
  if (key.startsWith('circle:')) return [{ kind: 'circle', value: key }]
  if (key === 'members' || key.startsWith('tier:')) return [{ kind: 'membership', value: key }]
  return null
}

/** EMAIL-223 (D7d / P10d "A very large audience"): the note when one list is more than a day of sending. Everyone in
 *  your contacts gets its own first line. Null when the list fits in a day. Pure. */
export function bigAudienceNote(key: string, eligible: number | null, dailyLimit: number, phone = false): { lead: string; rest: string } | null {
  if (eligible === null || dailyLimit <= 0 || eligible <= dailyLimit) return null
  const days = Math.ceil(eligible / dailyLimit)
  const lead = key === ALL_CONTACTS_KEY ? 'This is everyone you have ever met.' : 'This is a very big list.'
  const pace = `Your plan sends up to ${dailyLimit.toLocaleString('en-US')} a day, so this would take ${days} days`
  return { lead, rest: phone ? `${pace}.` : `${pace}, people you know best first. A smaller group usually gets more replies.` }
}

/** EMAIL-223: up to three smaller lists to try instead, the biggest first, each with people in it. Pure. */
export function smallerAudiences<T extends { key: string; label: string; eligible: number | null }>(entries: readonly T[], key: string, eligible: number): T[] {
  return entries.filter((e) => e.key !== key && e.eligible !== null && e.eligible > 0 && e.eligible < eligible).sort((a, b) => (b.eligible ?? 0) - (a.eligible ?? 0)).slice(0, 3)
}
