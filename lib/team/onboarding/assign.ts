// TEAM ONBOARDING, ASSIGNMENT: the pure half (owner 2026-12-14: "send a new employee like Emily a link or
// assign it to that employee on the website"). No IO, safe on client and server. The reads and writes are
// ./assign-store.ts; the page is /admin/team/onboarding.
//
// WHAT "ASSIGNED" MEANS: the person's team tag context (or, with no account yet, their pending contact's
// meta.team) carries an `onboarding` block: the Janitor's picks (contract.ts readPicks) plus who assigned and
// when. A teammate with an account also gets one journey_enrollments row per track. Nothing here, and nothing
// that reads these rows, sends an email.

import { CORE_TRACKS, TRACKS, tracksForPerson, type OnboardingPerson, type OnboardingPicks, type TrackSlug } from './contract'

/** The key the picks sit under, on the team tag context and on a pending contact's meta.team. */
export const ONBOARDING_KEY = 'onboarding'

const NO_PICKS: OnboardingPicks = { add: [], remove: [], buddy: null }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** One non-core track as the Janitor's page draws it: whether the role rules open it, and whether it is on now. */
export interface LayerRow {
  slug: TrackSlug
  code: string
  title: string
  level: number
  byRule: boolean
  on: boolean
}

/** Every layer (never the core, which is always on) for one person, in track order. */
export function layerRows(person: OnboardingPerson, picks: OnboardingPicks = NO_PICKS): LayerRow[] {
  const byRule = new Set(tracksForPerson(person))
  const now = new Set(tracksForPerson(person, picks))
  return TRACKS.filter((t) => t.level !== 1).map((t) => ({ slug: t.slug, code: t.code, title: t.title, level: t.level, byRule: byRule.has(t.slug), on: now.has(t.slug) }))
}

/**
 * The picks that turn the role rules into the layers the Janitor ticked. Only the difference is stored, so a
 * later role change still opens its layer by itself: a ticked layer the rules do not give is an add, an
 * unticked layer the rules do give is a remove. Unknown slugs and core tracks are ignored.
 */
export function picksFromChoice(person: OnboardingPerson, ticked: readonly string[], buddy: string | null): OnboardingPicks {
  const want = new Set(ticked)
  const byRule = new Set(tracksForPerson(person))
  const layers = TRACKS.filter((t) => t.level !== 1).map((t) => t.slug)
  return {
    add: layers.filter((s) => want.has(s) && !byRule.has(s)),
    remove: layers.filter((s) => !want.has(s) && byRule.has(s)),
    buddy,
  }
}

/** A buddy must be another teammate who has an account. Anything else is "the Janitor who assigned" (null). */
export function cleanBuddy(buddy: string | null | undefined, personId: string, accountIds: ReadonlySet<string>): string | null {
  return buddy && buddy !== personId && accountIds.has(buddy) ? buddy : null
}

/** Whether a tag context (or a pending contact's team block) has been assigned onboarding yet. */
export function isAssigned(ctx: unknown): boolean {
  return obj(obj(ctx)[ONBOARDING_KEY]).assignedAt != null
}

/**
 * The context with the picks written in. Every other key on the context (group, position, birth) and every
 * other key in the onboarding block is kept, so a later writer of either never loses the other's work.
 */
export function withPicks(ctx: unknown, picks: OnboardingPicks, stamp: { by: string; at: string }): Record<string, unknown> {
  const base = obj(ctx)
  return {
    ...base,
    [ONBOARDING_KEY]: { ...obj(base[ONBOARDING_KEY]), add: picks.add, remove: picks.remove, buddy: picks.buddy, assignedBy: stamp.by, assignedAt: stamp.at },
  }
}

/** The onboarding block of one context, to carry across when the context is rewritten. Null when there is none. */
export function carriedOnboarding(ctx: unknown): Record<string, unknown> | null {
  const block = obj(ctx)[ONBOARDING_KEY]
  return block && typeof block === 'object' && !Array.isArray(block) ? (block as Record<string, unknown>) : null
}

type SeatState = 'done' | 'enrolled' | 'ready' | 'waiting'

/**
 * What a person's seats need. `plans` are the track Journeys that exist and are live; `seats` are the person's
 * solo enrollments on them. `enroll`: a track they have with no seat yet (a track whose Journey is not built is
 * skipped quietly, `waiting`, and picked up on the next run). `drop`: the unfinished seat of a layer they no
 * longer have, which only a Save by the Janitor acts on; a finished track is history and stays, and a core
 * track is never dropped.
 */
export function seatPlan(
  tracks: readonly TrackSlug[],
  plans: readonly { slug: string; id: string }[],
  seats: readonly { planId: string; done: boolean }[],
): { enroll: string[]; drop: string[]; state: Partial<Record<TrackSlug, SeatState>> } {
  const planOf = new Map(plans.map((p) => [p.slug, p.id]))
  const seatOf = new Map(seats.map((s) => [s.planId, s]))
  const enroll: string[] = []
  const state: Partial<Record<TrackSlug, SeatState>> = {}
  for (const slug of tracks) {
    const planId = planOf.get(slug)
    const seat = planId ? seatOf.get(planId) : undefined
    if (!planId) state[slug] = 'waiting'
    else if (seat) state[slug] = seat.done ? 'done' : 'enrolled'
    else {
      state[slug] = 'ready'
      enroll.push(planId)
    }
  }
  const drop: string[] = []
  for (const t of TRACKS) {
    if (CORE_TRACKS.includes(t.slug) || tracks.includes(t.slug)) continue
    const planId = planOf.get(t.slug)
    const seat = planId ? seatOf.get(planId) : undefined
    if (planId && seat && !seat.done) drop.push(planId)
  }
  return { enroll, drop, state }
}

/** "Enrolled in 3 of 5 tracks, 2 not built yet", as the page says it. */
export function seatLine(state: Partial<Record<TrackSlug, SeatState>>): string {
  const all = Object.values(state)
  if (all.length === 0) return 'No tracks yet.'
  const seated = all.filter((s) => s === 'done' || s === 'enrolled').length
  const done = all.filter((s) => s === 'done').length
  const waiting = all.filter((s) => s === 'waiting').length
  const parts = [`Enrolled in ${seated} of ${all.length} tracks`]
  if (done > 0) parts.push(`${done} finished`)
  if (waiting > 0) parts.push(`${waiting} not built yet`)
  return `${parts.join(', ')}.`
}
