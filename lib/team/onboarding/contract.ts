// TEAM ONBOARDING, the shared contract (owner 2026-12-14: "create a team onboarding for anybody coming into the
// Frequency team network ... make this a journey. Each task, they have to go tour one of these features, set a
// demo version up, play with it, and check it off"). Plan: https://claude.ai/artifact/VSWptyvKZg7fSW97bRdNh8.
//
// EXPORTS: lib sits exactly at the SCAN-502 ceiling (150 exports named by nothing outside their own file), so a
// shape here is exported only once a module outside this file names it. Need one? Add `export` on its line in
// the same change as the code that imports it. Never raise the ceiling.
//
// Pure, no IO, safe on client and server. Every onboarding module reads its shapes from here so the parts can be
// built side by side: the tracks and who gets them, a task's facts, the settings a task writes onto its Journey
// lesson, and the Janitor's per-person picks.
//
// HOW IT FITS THE ENGINE: each track is one private, sequential Journey on the hq Space (journey_plans, category
// TEAM_ONBOARDING_CATEGORY, slug = its TrackSlug). Each task is one lesson block (journey_plan_items) whose `settings.onboarding` holds
// a TaskSettings. Progress is the engine's own: journey_lesson_progress per task, journey_enrollments per track.
// Owner rulings 2026-12-14: sign-in lands on onboarding while core is open; one private sandbox Space each; role
// rules plus Janitor picks; check-off is an auto proof or a tick, never a quiz (owner 2026-12-16); nothing in onboarding ever sends email.
// SANDBOX: each teammate practices in one private Space of their own, spaces.is_sandbox = true, owned by them,
// slug `sandbox-<their handle>`. Never public, never counted, never emails anyone but its owner, never takes money.

import type { StaffRole } from '@/lib/core/staff-roles'
import { atLeastRole, type CommunityRole } from '@/lib/core/roles'
import type { TeamGroup } from '@/lib/team/team-core'

export const TEAM_ONBOARDING_CATEGORY = 'Team Onboarding'
/** Journeys for the tracks live on this Space (the real Frequency Space, never the blank platform root). */
export const TEAM_ONBOARDING_SPACE_SLUG = 'hq'
/** The page a teammate lands on after sign-in while a core track is open. */
export const ONBOARDING_HOME = '/team/onboarding'

export type TrackSlug =
  | 'team-a-welcome' | 'team-b-member' | 'team-c-space'
  | 'team-l1-hosting' | 'team-l2-programs' | 'team-l3-sales' | 'team-l4-email' | 'team-l5-growth'
  | 'team-l6-money' | 'team-l7-support' | 'team-l8-platform' | 'team-l9-janitor'

/** Level 1 = core for everyone; 2 = role layers, open once the core is done; 3 = after one level-2 layer. */
type TrackLevel = 1 | 2 | 3

interface TrackAudience {
  /** Everyone on the Team gets it. */
  all?: true
  groups?: TeamGroup[]
  staffRoles?: StaffRole[]
  /** /build library role slugs (build_roles.slug), e.g. 'founder', 'collab'. */
  buildRoles?: string[]
  /** Anyone at or above this community-ladder rung. */
  communityAtLeast?: CommunityRole
}

interface TrackDef {
  slug: TrackSlug
  code: string
  title: string
  level: TrackLevel
  audience: TrackAudience
}

export const TRACKS: readonly TrackDef[] = [
  { slug: 'team-a-welcome', code: 'A', title: 'Welcome and how we work', level: 1, audience: { all: true } },
  { slug: 'team-b-member', code: 'B', title: 'Frequency as a member', level: 1, audience: { all: true } },
  { slug: 'team-c-space', code: 'C', title: 'Running a Space', level: 1, audience: { all: true } },
  { slug: 'team-l1-hosting', code: 'L1', title: 'Hosting and community', level: 2, audience: { groups: ['volunteer'], staffRoles: ['operations', 'support'], communityAtLeast: 'host' } },
  { slug: 'team-l2-programs', code: 'L2', title: 'Programs and teaching', level: 2, audience: { staffRoles: ['operations'] } },
  { slug: 'team-l3-sales', code: 'L3', title: 'Sales and CRM', level: 2, audience: { staffRoles: ['marketer', 'operations'] } },
  { slug: 'team-l4-email', code: 'L4', title: 'Email and automation', level: 2, audience: { staffRoles: ['marketer'] } },
  { slug: 'team-l5-growth', code: 'L5', title: 'Growth, codes and numbers', level: 2, audience: { staffRoles: ['marketer', 'analyst'] } },
  { slug: 'team-l6-money', code: 'L6', title: 'Money and commerce', level: 2, audience: { staffRoles: ['accounting'] } },
  { slug: 'team-l7-support', code: 'L7', title: 'Support and trust', level: 2, audience: { staffRoles: ['support', 'operations'] } },
  { slug: 'team-l8-platform', code: 'L8', title: 'Platform admin', level: 3, audience: { staffRoles: ['admin'] } },
  { slug: 'team-l9-janitor', code: 'L9', title: 'Janitor and governance', level: 3, audience: { staffRoles: ['owner'], buildRoles: ['founder'] } },
] as const

export const CORE_TRACKS: readonly TrackSlug[] = TRACKS.filter((t) => t.level === 1).map((t) => t.slug)

/** Admin and owner reach every domain, so every layer opens for them (they can be skipped by a Janitor pick). */
const EVERY_LAYER: readonly StaffRole[] = ['owner', 'admin']

type CheckKind = 'auto' | 'self'

/** One task, as the repo task list holds it (lib/team/onboarding/tasks.ts). Words are edited in the Journey. */
export interface TaskDef {
  /** Stable key, e.g. 'C5'. Never reused; the sync script matches lessons by it. */
  key: string
  track: TrackSlug
  title: string
  /** The feature it teaches: an admin nav leaf ('admin:<leaf>'), a member route ('route:/events'), a Space
   *  settings screen ('space:<folder>'), or 'primer:<topic>' for a rule with no screen. Coverage check reads it. */
  feature: string
  /** The real screen. May hold {handle} or {sandbox} (the person's sandbox Space slug). */
  tourHref: string
  /** Same screen inside the sandbox, when there is one. */
  sandboxHref?: string
  build: string
  play?: string
  check: CheckKind
  /** For check 'auto': the proof key in lib/team/onboarding/proofs.ts. */
  proof?: string
  /** Bumped when the feature's screen changes; finishers get a short "What changed" item. */
  version: number
  /** ISO date someone last walked the task against the live screen. */
  verifiedOn: string
}

// A task's lesson carries its facts on journey_plan_items.settings.onboarding: { key, feature, tourHref,
// sandboxHref?, play?, check, proof?, version }. The sync script that writes it owns that type.

/** The Janitor's per-person picks, kept on the team tag context (or a pending contact's meta.team) as `onboarding`. */
export interface OnboardingPicks {
  add: TrackSlug[]
  remove: TrackSlug[]
  /** Profile id of the buddy; null = the Janitor who assigned. */
  buddy: string | null
}

export function readPicks(raw: unknown): OnboardingPicks {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const known = new Set<string>(TRACKS.map((t) => t.slug))
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is TrackSlug => typeof s === 'string' && known.has(s)) : [])
  return { add: list(r.add), remove: list(r.remove), buddy: typeof r.buddy === 'string' ? r.buddy : null }
}

export interface OnboardingPerson {
  group: TeamGroup
  staffRole: StaffRole | null
  buildRoles: string[]
  communityRole: CommunityRole | null
}

function matches(a: TrackAudience, p: OnboardingPerson): boolean {
  if (a.all) return true
  if (a.groups?.includes(p.group)) return true
  if (p.staffRole && a.staffRoles?.includes(p.staffRole)) return true
  if (a.buildRoles?.some((r) => p.buildRoles.includes(r))) return true
  if (a.communityAtLeast && atLeastRole(p.communityRole, a.communityAtLeast)) return true
  return false
}

/** The tracks a person gets: core always, layers by role rules, then the Janitor's adds and removes. Core can't be removed. */
export function tracksForPerson(p: OnboardingPerson, picks: OnboardingPicks = { add: [], remove: [], buddy: null }): TrackSlug[] {
  const out = new Set<TrackSlug>()
  for (const t of TRACKS) {
    if (t.level === 1 || matches(t.audience, p) || (p.staffRole && EVERY_LAYER.includes(p.staffRole))) out.add(t.slug)
  }
  for (const s of picks.add) out.add(s)
  for (const s of picks.remove) if (!CORE_TRACKS.includes(s)) out.delete(s)
  return TRACKS.map((t) => t.slug).filter((s) => out.has(s))
}

/** Whether a track is open yet: level 2 waits on the whole core, level 3 on the core plus one level-2 layer. */
export function trackOpen(slug: TrackSlug, finished: readonly TrackSlug[]): boolean {
  const t = TRACKS.find((x) => x.slug === slug)
  if (!t) return false
  const coreDone = CORE_TRACKS.every((c) => finished.includes(c))
  if (t.level === 1) return true
  if (t.level === 2) return coreDone
  return coreDone && TRACKS.some((x) => x.level === 2 && finished.includes(x.slug))
}

/** Days with no check-off before the Janitor's Today card lists someone as stuck; the buddy is nudged at 7. */
export const STUCK_DAYS = 3
export const BUDDY_NUDGE_DAYS = 7
/** A sandbox Space is archived this many days after its owner's onboarding is finished. */
export const SANDBOX_ARCHIVE_DAYS = 90
