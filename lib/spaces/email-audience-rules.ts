// NEW AUDIENCE RULES, PURE HALF (EMAIL-186, screen D7b). The rule rows a host builds a saved audience from,
// and the one AudienceFilter they turn into. Only rules a send can really resolve are offered: a Space's
// events, Circles and memberships share the filter's one member list (so an audience picks one of them), and
// a tag narrows on top. Lives near and Clicked or replied wait until the resolver can read them; offering
// them now would save a rule that quietly does nothing. No I/O.

import type { AudienceFilter } from '@/lib/spaces/audiences'

export type AudienceRuleKind = 'event' | 'circle' | 'membership' | 'tag'

export interface AudienceRuleRow {
  kind: AudienceRuleKind
  /** A member list key (event:<id>, circle:<id>, members, tier:<id>) or a tag name. Empty = not picked. */
  value: string
}

export interface AudienceRuleChoices {
  events: { key: string; label: string }[]
  circles: { key: string; label: string }[]
  memberships: { key: string; label: string }[]
  tags: string[]
}

/** The words each rule kind reads as, in the screen's order. */
export const RULE_KIND_LABEL: Record<AudienceRuleKind, string> = {
  event: 'Went to, or said yes to',
  circle: 'Is in a Circle',
  membership: 'Is on a membership',
  tag: 'Has a tag',
}

export const RULE_KINDS: readonly AudienceRuleKind[] = ['event', 'circle', 'membership', 'tag']

/** Split a Space's member lists into the three rule kinds. Pure. */
export function ruleChoices(memberSegments: readonly { key: string; label: string }[], tags: readonly string[]): AudienceRuleChoices {
  const events: AudienceRuleChoices['events'] = []
  const circles: AudienceRuleChoices['circles'] = []
  const memberships: AudienceRuleChoices['memberships'] = []
  for (const m of memberSegments) {
    if (m.key.startsWith('event:')) events.push(m)
    else if (m.key.startsWith('circle:')) circles.push(m)
    else if (m.key === 'members') memberships.push({ key: m.key, label: 'All members' })
    else if (m.key.startsWith('tier:')) memberships.push(m)
  }
  return { events, circles, memberships, tags: [...tags] }
}

/** The options one rule kind offers. Pure. */
export function optionsFor(kind: AudienceRuleKind, choices: AudienceRuleChoices): { value: string; label: string }[] {
  if (kind === 'tag') return choices.tags.map((t) => ({ value: t, label: t }))
  const list = kind === 'event' ? choices.events : kind === 'circle' ? choices.circles : choices.memberships
  return list.map((m) => ({ value: m.key, label: m.label }))
}

const isListKind = (k: AudienceRuleKind) => k !== 'tag'

/** Which kinds "Add a rule" can still offer: one list rule (event, Circle or membership) and one tag. Pure. */
export function kindsLeft(rows: readonly AudienceRuleRow[], choices: AudienceRuleChoices): AudienceRuleKind[] {
  const hasList = rows.some((r) => isListKind(r.kind))
  const hasTag = rows.some((r) => r.kind === 'tag')
  return RULE_KINDS.filter((k) => (isListKind(k) ? !hasList : !hasTag) && optionsFor(k, choices).length > 0)
}

/** The filter the rows resolve through. Unpicked rows are left out. Null when nothing is picked yet. Pure. */
export function rulesToFilter(rows: readonly AudienceRuleRow[]): AudienceFilter | null {
  const filter: AudienceFilter = { tag: null }
  let any = false
  for (const r of rows) {
    const v = r.value.trim()
    if (!v) continue
    if (r.kind === 'tag') {
      if (filter.tag) continue
      filter.tag = v
      any = true
    } else if (!filter.memberSegment) {
      filter.memberSegment = v
      any = true
    }
  }
  return any ? filter : null
}

/** The rows a saved audience opens with in the editor. Pure. */
export function filterToRules(filter: AudienceFilter): AudienceRuleRow[] {
  const rows: AudienceRuleRow[] = []
  const seg = filter.memberSegment?.trim()
  if (seg) rows.push({ kind: seg.startsWith('event:') ? 'event' : seg.startsWith('circle:') ? 'circle' : 'membership', value: seg })
  const tag = filter.tag?.trim()
  if (tag) rows.push({ kind: 'tag', value: tag })
  return rows
}

/** "People who" for the first row, "and who" after it. Pure. */
export function ruleLead(index: number): string {
  return index === 0 ? 'People who' : 'and who'
}

const RULE_VERB: Record<AudienceRuleKind, string> = {
  event: 'went to, or said yes to',
  circle: 'are in',
  membership: 'are on',
  tag: 'are tagged',
}

/** The words before a rule's chip on the Audiences screen (D7): "People who went to", then "and are in". Pure. */
export function ruleSentence(kind: AudienceRuleKind, index: number): string {
  return `${index === 0 ? 'People who' : 'and'} ${RULE_VERB[kind]}`
}
