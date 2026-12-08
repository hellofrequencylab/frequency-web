// FlowWeb site-health read (LIVE-3220). FlowWeb's daily site-improvement flow asks Frequency where people get
// stuck: the first-party growth snapshot for a short window and a longer baseline, the ordered /create-a-space
// builder steps, and the user-flow investigations the admin Growth page already shows. FlowWeb ranks them,
// diagnoses the top ones and proposes fixes as draft PRs that the owner approves.
//
// Counts, closed keys and code-authored sentences only. Campaign labels are operator-typed text and member
// data never leaves, the same rule growthAiEvidence keeps for the model. PURE (no Supabase / Next imports);
// the route reads the snapshots.
import { growthAiEvidence, type GrowthSnapshot } from '@/lib/analytics/growth'
import { buildUserFlow } from '@/lib/analytics/user-flow'

const DEFAULT_DAYS = 7
const BASELINE_DAYS = 28
const MAX_DAYS = 30

/** Reads the posted body. `days` is the short window; the baseline is always 28 days. Total. */
export function parseSiteHealthRequest(raw: unknown): { days: number; baselineDays: number } | { error: string } {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'the body must be an object' }
  const d = (raw as Record<string, unknown>).days
  if (d === undefined) return { days: DEFAULT_DAYS, baselineDays: BASELINE_DAYS }
  if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > MAX_DAYS) return { error: `days must be a whole number from 1 to ${MAX_DAYS}` }
  return { days: d, baselineDays: BASELINE_DAYS }
}

function windowOf(s: GrowthSnapshot) {
  const flow = buildUserFlow(s)
  return {
    window_days: s.windowDays,
    computed_at: s.computedAt,
    evidence: growthAiEvidence(s),
    rsvp: { eligible: s.rsvpEligible, attended: s.rsvpAttended },
    repeat: { eligible: s.repeatEligible, returned: s.repeatReturned },
    builder: s.builder.map((b) => ({ step: b.i, event: b.event_type, label: b.label, visits: b.visits, mature_visits: b.matureVisits })),
    stages: flow.stages.map((st) => ({ key: st.key, label: st.label, count: st.count, unit: st.unit, state: st.state })),
    investigations: flow.investigations.map((i) => ({ id: i.id, kind: i.kind, title: i.title, evidence: i.evidence, guidance: i.guidance, affected: i.affected })),
    recent_events: s.recentEvents.map((e) => ({ event: e.event_type, count: e.events })),
    limitations: flow.limitations,
  }
}

/** The answer FlowWeb stores. `current` is the short window, `baseline` the 28-day one it is compared with. */
export function siteHealthOf(current: GrowthSnapshot, baseline: GrowthSnapshot, now: Date) {
  return { as_of: now.toISOString(), current: windowOf(current), baseline: windowOf(baseline) }
}
