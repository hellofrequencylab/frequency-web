import 'server-only'
import { DAILY_SEND_CAP } from '@/lib/spaces/email'
// EMAIL AUDIENCES (EMAIL-154, plan 3.4): one read for the Audiences view. The lists come from the same
// fail-safe loaders the composer's picker uses, and every count is the composer's own eligibility read
// (readAudienceEligibility), so "people get it today" already leaves out unsubscribed, bounced, spam-marked
// and do-not-contact people, exactly as a send would. The page that renders it is gated on managing the Space.

import { listAudienceTags, sampleAudiencePeople, type AudienceFilter } from '@/lib/spaces/audiences'
import { listSpaceSegments } from '@/lib/spaces/segments'
import { loadSpaceBroadcastSegments } from '@/lib/spaces/broadcast-audience'
import { readAudienceEligibility } from '@/lib/spaces/audience-readiness'
import type { AudienceEligibilitySummary } from '@/lib/spaces/audience-eligibility'
import { filterToRules, ruleChoices, type AudienceRuleChoices, type AudienceRuleRow } from '@/lib/spaces/email-audience-rules'
import { audienceFilterForKey, audienceRuleLines, buildAudienceEntries, pickAudience, type AudienceEntry, type AudienceRule } from '@/lib/spaces/email-audiences-core'

/** Lists counted on one visit. Past this a list still shows, with its count on its own page. */
const COUNTED = 20

export interface EmailAudiencesView {
  entries: (AudienceEntry & { eligible: number | null })[]
  picked: (AudienceEntry & { summary: AudienceEligibilitySummary; rules: AudienceRule[]; people: { contactId: string; name: string | null; email: string }[]; edit: { id: string; rows: AudienceRuleRow[] } | null }) | null
  /** EMAIL-186 (D7b): what the New audience rules can pick from. */
  choices: AudienceRuleChoices
  /** EMAIL-223 (D7d / P10d): how many emails this Space may send in a day, for the very large audience note. */
  dailyLimit: number
}

export async function loadEmailAudiences(spaceId: string, aud: unknown): Promise<EmailAudiencesView> {
  const [memberSegments, saved, tags] = await Promise.all([
    loadSpaceBroadcastSegments(spaceId),
    listSpaceSegments(spaceId),
    listAudienceTags(spaceId),
  ])
  const entries = buildAudienceEntries({
    memberSegments: memberSegments.map((m) => ({ key: m.key, label: m.label })),
    saved: saved.map((s) => ({ id: s.id, name: s.name })),
    tags,
  })
  const picked = pickAudience(entries, aud)
  const counted = new Set(entries.slice(0, COUNTED).map((e) => e.key))
  if (picked) counted.add(picked.key)
  const summaries = new Map<string, AudienceEligibilitySummary>()
  await Promise.all(
    entries.filter((e) => counted.has(e.key)).map(async (e) => {
      const filter = audienceFilterForKey(e.key)
      if (filter) summaries.set(e.key, await readAudienceEligibility(spaceId, filter, 'marketing'))
    }),
  )
  const countOf = (key: string): number | null => {
    const s = summaries.get(key)
    return s && (s.state === 'available' || s.state === 'capped') ? s.eligible : null
  }
  const pickedSummary = picked ? summaries.get(picked.key) : undefined
  // EMAIL-179 (D7): a saved audience shows its rules in words; every list shows a few of its people.
  const segLabel = new Map(memberSegments.map((m) => [m.key, m.label]))
  const savedRow = picked?.kind === 'saved' ? saved.find((s) => `seg:${s.id}` === picked.key) : undefined
  const savedDef = savedRow?.definition
  const rules = savedDef ? audienceRuleLines(savedDef as AudienceFilter, (k) => segLabel.get(k) ?? null) : []
  const pickedFilter = picked ? audienceFilterForKey(picked.key) : null
  const people = pickedFilter && pickedSummary && pickedSummary.matched > 0 ? await sampleAudiencePeople(spaceId, pickedFilter, 4) : []
  return {
    entries: entries.map((e) => ({ ...e, eligible: countOf(e.key) })),
    picked: picked && pickedSummary
      ? { ...picked, summary: pickedSummary, rules, people, edit: savedRow ? { id: savedRow.id, rows: filterToRules(savedRow.definition as AudienceFilter) } : null }
      : null,
    choices: ruleChoices(memberSegments.map((m) => ({ key: m.key, label: m.label })), tags),
    dailyLimit: DAILY_SEND_CAP,
  }
}
