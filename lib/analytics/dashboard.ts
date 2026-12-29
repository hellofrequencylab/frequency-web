// Engagement dashboard read-models (ADR-070 Phase B). Aggregates the event ledger
// for the janitor dashboard via the engagement_* RPCs + the existing WAM read-model.
// Server-only. The funnel math is pure + unit-tested.

import { createAdminClient } from '@/lib/supabase/admin'
import { getPracticeMetrics, type PracticeMetrics } from './practice'
import { createSpaceFunnel, median, nameToSavedMs } from '@/lib/create-space/funnel'

export interface EventTypeCount {
  eventType: string
  events: number
  actors: number
}
interface PropCount {
  value: string
  n: number
}
export interface FunnelStep {
  step: string
  eventType: string
  actors: number
  /** % lost vs the previous step (null for the first step). */
  dropPct: number | null
}
interface EngagementDashboard {
  windowDays: number
  practice: PracticeMetrics
  byType: EventTypeCount[]
  topPages: PropCount[]
  topFeatures: PropCount[]
  funnel: FunnelStep[]
  /** The new-member journey: induction → Vera → first circle → first practice. */
  activationFunnel: FunnelStep[]
  /** The signed-out Create a Space builder: view → name → accent → offer → lead → photos → launch (LIVE-1970). */
  createSpaceFunnel: FunnelStep[]
  /** The median from the first letter of a name to the hand-over, over the window's handed-over drafts; null when none. */
  createSpaceMedianMs: number | null
}

const FUNNEL: ReadonlyArray<{ step: string; eventType: string }> = [
  { step: 'Viewed a page', eventType: 'nav.page_view' },
  { step: 'Used a feature', eventType: 'feature.used' },
  { step: 'Adopted a practice', eventType: 'practice.adopted' },
  { step: 'Verified a practice', eventType: 'practice.verified' },
]

// The new-member activation funnel (ADR-075): where a founder drops between
// finishing induction and the North-Star moment (a verified practice).
const ACTIVATION_FUNNEL: ReadonlyArray<{ step: string; eventType: string }> = [
  { step: 'Completed induction', eventType: 'onboarding.induction_completed' },
  { step: 'Met Vera', eventType: 'onboarding.vera_opened' },
  { step: 'Joined a circle', eventType: 'circle.joined' },
  { step: 'Adopted a practice', eventType: 'practice.adopted' },
  { step: 'Verified a practice', eventType: 'practice.verified' },
]

/** Independent activity totals are not an ordered cohort. Never call their ratio drop-off. */
export function computeFunnel(steps: ReadonlyArray<{ step: string; eventType: string; actors: number }>): FunnelStep[] {
  return steps.map((s) => ({ ...s, dropPct: null }))
}

function mapProps(data: unknown): PropCount[] {
  return ((data ?? []) as Array<{ value: string | null; n: number }>)
    .filter((r) => r.value !== null)
    .map((r) => ({ value: r.value as string, n: Number(r.n) }))
}

// A missing PostgREST function is distinct from a successful read with no activity.
// Keep access failures, query errors and unexpected exceptions on the error path.
function available(error: { code: string } | null, metric: string): boolean {
  if (!error) return true
  if (error.code !== 'PGRST202') throw new Error('Engagement reading unavailable', { cause: error })
  console.warn('[analytics] Engagement function unavailable', metric, error.code)
  return false
}

// The staff home needs just these tiles, not another practice read and a scan of Space drafts.
export async function getEngagementTraffic(windowDays: number, db = createAdminClient()) {
  const [byTypeRes, pagesRes, featuresRes] = await Promise.all([
    db.rpc('engagement_event_counts', { _days: windowDays }),
    db.rpc('engagement_prop_counts', { _event: 'nav.page_view', _prop: 'path', _days: windowDays, _limit: 10 }),
    db.rpc('engagement_prop_counts', { _event: 'feature.used', _prop: 'feature', _days: windowDays, _limit: 10 }),
  ])
  const byType = available(byTypeRes.error, 'events')
    ? (byTypeRes.data ?? []).map((r) => ({
        eventType: r.event_type,
        events: Number(r.events),
        actors: Number(r.actors),
      }))
    : null
  return {
    byType,
    topPages: available(pagesRes.error, 'pages') ? mapProps(pagesRes.data) : null,
    topFeatures: available(featuresRes.error, 'features') ? mapProps(featuresRes.data) : null,
  }
}

export async function getEngagementDashboard(windowDays = 30): Promise<EngagementDashboard> {
  const db = createAdminClient()
  const [practice, { byType, topPages, topFeatures }, draftsRes] = await Promise.all([
    getPracticeMetrics(),
    getEngagementTraffic(windowDays, db),
    // The handed-over drafts of the window: two timestamps, nothing a person typed (LIVE-1970).
    db.from('create_space_drafts').select('started_at, converted_at').not('converted_at', 'is', null).gte('converted_at', new Date(Date.now() - windowDays * 86_400_000).toISOString()).limit(5000),
  ])

  // Insights and recommendations still require a complete reading.
  if (!byType || !topPages || !topFeatures || draftsRes.error) {
    throw new Error('Engagement reading unavailable')
  }
  const actorsFor = (et: string) => byType.find((b) => b.eventType === et)?.actors ?? 0
  const funnel = computeFunnel(FUNNEL.map((s) => ({ ...s, actors: actorsFor(s.eventType) })))
  const activationFunnel = computeFunnel(ACTIVATION_FUNNEL.map((s) => ({ ...s, actors: actorsFor(s.eventType) })))

  return {
    windowDays,
    practice,
    byType,
    topPages,
    topFeatures,
    funnel,
    activationFunnel,
    createSpaceFunnel: createSpaceFunnel(byType),
    createSpaceMedianMs: median(nameToSavedMs(draftsRes.data ?? [])),
  }
}
