// TEAM ONBOARDING PROGRESS, the pure half (owner 2026-12-14, LIVE-3788). No IO: ./progress.ts reads the rows
// and hands them here. One model feeds three places: the teammate's own page (/team/onboarding), the sign-in
// landing, and the Janitor's read of the whole team.
//
// A track is one private Journey (slug = TrackSlug, see ./contract.ts). Its progress is the engine's own:
// buildJourneyTree over journey_plan_items plus the person's journey_lesson_progress rows. Nothing here keeps
// a second record of "done".

import { buildJourneyTree, type BlockRow } from '@/lib/journeys/tree'
import { CORE_TRACKS, ONBOARDING_HOME, STUCK_DAYS, TRACKS, trackOpen, type TrackSlug } from './contract'

/** What the loader read for one assigned track. */
export interface TrackFacts {
  slug: TrackSlug
  /** The Journey's blocks, or null when the track's Journey does not exist yet. */
  blocks: readonly BlockRow[] | null
  /** The person's enrollment in it, or null when they have not been enrolled. */
  enrollment: { startedAt: string; completedAt: string | null } | null
  /** Their check-offs in it. */
  done: readonly { itemId: string; at: string }[]
}

/** done = every task ticked; open = work to do now; locked = waits on earlier tracks; unassigned = the
 *  Journey exists but the person is not enrolled; unloaded = the Journey has no tasks yet. */
type TrackState = 'done' | 'open' | 'locked' | 'unassigned' | 'unloaded'

export interface TrackProgress {
  slug: TrackSlug
  code: string
  title: string
  level: 1 | 2 | 3
  state: TrackState
  /** One plain line for a track that is not open or done. */
  reason: string | null
  done: number
  total: number
  percent: number
  /** The next task and its lesson URL, only on an open track. */
  current: { id: string; title: string; href: string } | null
}

/** none = on the Team, nothing enrolled yet; unloaded = no core track has tasks yet; core = a core track is
 *  open; layers = core done, something left; done = every assigned track finished. */
type OnboardingStage = 'none' | 'unloaded' | 'core' | 'layers' | 'done'

export interface PersonProgress {
  stage: OnboardingStage
  tracks: TrackProgress[]
  /** The first open track's next task. Null when nothing can be worked on right now. */
  current: { track: TrackProgress; task: { id: string; title: string; href: string } } | null
  done: number
  total: number
  percent: number
  lastCheckOffAt: string | null
  /** Whole days since the last check-off (or since they were enrolled). Null when there is nothing to be stuck on. */
  daysStuck: number | null
  coreDone: boolean
  allDone: boolean
}

const DAY_MS = 86_400_000

/** The lesson player URL for one task of a track. */
const lessonHref = (slug: TrackSlug, itemId: string) => `/journeys/${slug}/play?lesson=${encodeURIComponent(itemId)}`

const CORE_CODES = TRACKS.filter((t) => t.level === 1).map((t) => t.code)
const LOCK_REASON: Record<2 | 3, string> = {
  2: `Opens when you finish the core: ${CORE_CODES.slice(0, -1).join(', ')} and ${CORE_CODES.at(-1)}.`,
  3: 'Opens after the core and one role layer.',
}

/** One person's onboarding, from the tracks they are assigned (in TRACKS order) and what the loader read. */
export function personProgress(assigned: readonly TrackSlug[], facts: readonly TrackFacts[], now: Date): PersonProgress {
  const bySlug = new Map(facts.map((f) => [f.slug, f]))
  const defs = TRACKS.filter((t) => assigned.includes(t.slug))

  const trees = new Map(
    defs.map((t) => {
      const f = bySlug.get(t.slug)
      return [t.slug, f?.blocks ? buildJourneyTree(f.blocks, f.done.map((d) => d.itemId)) : null] as const
    }),
  )
  // Finished = enrolled, and either every required task is ticked or the engine stamped the enrollment complete.
  const finished = defs
    .filter((t) => {
      const f = bySlug.get(t.slug)
      if (!f?.enrollment) return false
      return !!f.enrollment.completedAt || trees.get(t.slug)?.complete === true
    })
    .map((t) => t.slug)

  const tracks: TrackProgress[] = defs.map((t) => {
    const f = bySlug.get(t.slug)
    const tree = trees.get(t.slug) ?? null
    const total = tree?.totalRequired ?? 0
    const isDone = finished.includes(t.slug)
    const done = isDone ? Math.max(total, tree?.doneRequired ?? 0) : (tree?.doneRequired ?? 0)
    let state: TrackState
    let reason: string | null = null
    if (isDone) state = 'done'
    else if (!trackOpen(t.slug, finished)) {
      state = 'locked'
      reason = LOCK_REASON[t.level === 3 ? 3 : 2]
    } else if (!tree || total === 0) {
      state = 'unloaded'
      reason = 'The tasks for this track are not loaded yet.'
    } else if (!f?.enrollment) {
      state = 'unassigned'
      reason = 'Not started for you yet. Your Janitor assigns it.'
    } else state = 'open'

    const lesson = state === 'open' && tree?.currentLessonId ? (f?.blocks?.find((b) => b.id === tree.currentLessonId) ?? null) : null
    const lessonTitle = lesson ? tree?.phases.flatMap((p) => p.modules.flatMap((m) => m.lessons)).find((l) => l.id === lesson.id)?.title : null
    return {
      slug: t.slug,
      code: t.code,
      title: t.title,
      level: t.level,
      state,
      reason,
      done,
      total,
      percent: isDone ? 100 : total ? Math.round((done / total) * 100) : 0,
      current: lesson ? { id: lesson.id, title: lessonTitle ?? 'Next task', href: lessonHref(t.slug, lesson.id) } : null,
    }
  })

  const openTrack = tracks.find((t) => t.state === 'open' && t.current) ?? null
  const done = tracks.reduce((n, t) => n + t.done, 0)
  const total = tracks.reduce((n, t) => n + t.total, 0)
  const coreDone = CORE_TRACKS.every((c) => finished.includes(c))
  const allDone = tracks.length > 0 && tracks.every((t) => t.state === 'done')
  const anyEnrolled = defs.some((t) => !!bySlug.get(t.slug)?.enrollment)
  const coreLoaded = tracks.some((t) => t.level === 1 && t.total > 0)

  let stage: OnboardingStage
  if (allDone) stage = 'done'
  else if (!coreLoaded && !coreDone) stage = 'unloaded'
  else if (!anyEnrolled) stage = 'none'
  else stage = coreDone ? 'layers' : 'core'

  const checkOffs = defs.flatMap((t) => (bySlug.get(t.slug)?.done ?? []).map((d) => d.at)).sort()
  const lastCheckOffAt = checkOffs.at(-1) ?? null
  const starts = defs.flatMap((t) => (bySlug.get(t.slug)?.enrollment ? [bySlug.get(t.slug)!.enrollment!.startedAt] : [])).sort()
  const since = lastCheckOffAt ?? starts[0] ?? null
  const sinceMs = since ? Date.parse(since) : NaN
  const daysStuck = openTrack && Number.isFinite(sinceMs) ? Math.max(0, Math.floor((now.getTime() - sinceMs) / DAY_MS)) : null

  return {
    stage,
    tracks,
    current: openTrack?.current ? { track: openTrack, task: openTrack.current } : null,
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    lastCheckOffAt,
    daysStuck,
    coreDone,
    allDone,
  }
}

/** One teammate in the Janitor's read. */
export interface TeamOnboardingRow {
  profileId: string
  name: string
  handle: string | null
  avatarUrl: string | null
  progress: PersonProgress
}

/** The Janitor's order: most days stuck first, then people with nothing to be stuck on, by name. */
export function stuckFirst(rows: readonly TeamOnboardingRow[]): TeamOnboardingRow[] {
  return [...rows].sort((a, b) => (b.progress.daysStuck ?? -1) - (a.progress.daysStuck ?? -1) || a.name.localeCompare(b.name))
}

/** Anyone with open work and no check-off for STUCK_DAYS or more, most stuck first. */
export function stuckPeople(rows: readonly TeamOnboardingRow[]): TeamOnboardingRow[] {
  return stuckFirst(rows).filter((r) => (r.progress.daysStuck ?? 0) >= STUCK_DAYS)
}

// ── The sign-in landing (owner ruling 2026-12-14 16:26Z) ──────────────────────────────────────────────────────
//
// "Sign-in lands on Your onboarding each sign-in while core is open; deep links still win." The two doors that
// decide a landing (app/auth/callback/route.ts and lib/auth/finish-sign-in.ts) both ask this one function.

interface SignInLandingFacts {
  /** A destination was asked for (?next or the stashed cookie). It always wins. */
  hasExplicitNext: boolean
  /** A claimed seat or a just-bought Journey named a landing. Those are recoveries of an ask, so they win too. */
  claimLanding: boolean
  /** The person's onboarding stage; null when they are not on the Team or the read failed. */
  stage: OnboardingStage | null
}

/** Where a plain sign-in lands instead of the default, or null to leave the destination unchanged. */
export function signInLanding(f: SignInLandingFacts): string | null {
  if (f.hasExplicitNext || f.claimLanding) return null
  return f.stage === 'core' ? ONBOARDING_HOME : null
}
