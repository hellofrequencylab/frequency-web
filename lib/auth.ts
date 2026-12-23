// Caller-identity helpers for server actions and server components.
//
// They resolve the *profile* (profiles.id + community_role) for the currently
// authenticated auth user. The profile lookup runs through the session client
// (RLS-respecting): a user reading their own row is covered by the
// "profiles: read own or crew+ reads in-region" policy via its
// `auth_user_id = auth.uid()` clause, so no service-role bypass is needed for
// the single most-trafficked read in the app. This is the anchor of the RLS
// convergence effort (BACKLOG section A) — see ADR-042.
//
// The auth-user fetch and the profile lookup are each wrapped in React `cache()`,
// so when a single render composes several of these helpers (e.g. a page calls
// getMyProfileId() and getViewerGamStats(), plus the layout calls
// getCallerProfile()) they share one `auth.getUser()` round-trip and one profiles
// query instead of repeating them.
//
// ONE VIEWER READ PER REQUEST (ADR-1244, LIVE-178). `cache()` only dedupes what goes
// THROUGH these two functions. Until 2026-09-07 the (main) layout and the feed page each
// built their own client and made their own `auth.getUser()` and `profiles` read, so a
// signed-in feed load paid three verified-user round trips and three reads of the same
// row inside one render. Every server-side identity read in a render now goes through
// getCachedUser() and getCachedViewerProfile(); the proxy keeps its own getUser() because
// it runs before the render, in a different runtime, and is what refreshes the session
// cookie. A render never trusts an inbound identity header (hazard 3 of the row): the
// user here is always the one Supabase verified against the cookie for THIS request.
//
// `auth.getUser()` is NOT a local JWT decode: @supabase/auth-js issues GET /auth/v1/user
// whenever a session exists. That is why the count matters.
//
// ONE VIEWER READ PER ACTION SCOPE (LIVE-734). `cache()` is a pass-through inside a Server Action
// (see lib/core/action-scope.ts), so the three memos below are also `actionScoped`: an action that
// opens a scope around several gated reads (the entity rail bundle) resolves the viewer once for
// all of them. Outside a scope the wrapper is a plain call and `cache()` does the work, as before.

import { cache } from 'react'
import { actionScoped } from '@/lib/core/action-scope'
import type { User } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/lib/database.types'
import { applyViewAs } from '@/lib/view-as'
import { isAnonymousRender } from '@/lib/core/anonymous-render'
import { bearerIdentity } from '@/lib/supabase/request-identity'
import type { EntitlementTier } from '@/lib/core/entitlement'
import { BETA_OPEN_ACCESS, BETA_GRANTED_TIER } from '@/lib/core/beta'
import { asWebRole, isStaff, type WebRole } from '@/lib/core/roles'
import { communityRoleToLevel, levelRank, type CommunityLevel } from '@/lib/core/stewardship'

export type CommunityRole = 'member' | 'crew' | 'host' | 'guide' | 'mentor' | 'admin' | 'janitor'

/** The authenticated auth user (or null), memoized per request. Server-verified
 *  (GET /auth/v1/user), never a cookie-trusted session; the ONE such call a render makes.
 *
 *  THE ANONYMOUS-RENDER SHORT CIRCUIT is the first thing it does, and it is load-bearing for every
 *  `app/(public)/` share URL. Those pages are ISR: one document built once and served to everyone,
 *  so a viewer read inside them both voids the cache (a dynamic API makes Next render per-request
 *  — the exact cost ADR-1452 / ADR-1465 removed) and, if it did not, would bake one visitor's
 *  identity into every other visitor's copy. A page states "I have no viewer" by calling
 *  `markAnonymousRender()`; returning here BEFORE `createClient()` is what keeps that true, because
 *  `createClient` is where `cookies()` is read.
 *
 *  It is honoured HERE rather than at each call site deliberately. Every server-side identity read
 *  in the app funnels through this function (ADR-1244, LIVE-178), so one check covers
 *  getCallerProfile / getMyProfileId / isPlatformStaff / isPaidViewer and — the reason it matters —
 *  every block, reader and module added later that nobody thought to audit. See
 *  lib/core/anonymous-render.ts for why the per-call-site alternative does not survive contact. */
export const getCachedUser = cache(actionScoped(async (): Promise<User | null> => {
  // A verified /api/v1 bearer caller (LIVE-717): Supabase Auth already accepted the token in
  // lib/contract/caller.ts, so the user is known and no second round trip is made.
  const bearer = bearerIdentity()
  if (bearer) return bearer.user
  if (isAnonymousRender()) return null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
}))

/**
 * The columns the viewer's own profile row is read with, ONCE per request. This is the
 * union of what every consumer of the row needs: the caller resolver below (roles,
 * level, tier), the (main) layout shell (identity, game stats, onboarding meta) and the
 * feed page (streak, avatar, geo). A consumer that needs another column adds it HERE
 * rather than reading the row again; the select is single-quoted on purpose so a
 * source-shape test can read it.
 */
export const VIEWER_PROFILE_COLUMNS =
  'id, display_name, handle, avatar_url, community_role, community_level, web_role, membership_tier, current_season_zaps, lifetime_gems, current_streak, meta, home_lat, home_lng, home_label, feed_radius_m'

export type ViewerProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  | 'id'
  | 'display_name'
  | 'handle'
  | 'avatar_url'
  | 'community_role'
  | 'community_level'
  | 'web_role'
  | 'membership_tier'
  | 'current_season_zaps'
  | 'lifetime_gems'
  | 'current_streak'
  | 'meta'
  | 'home_lat'
  | 'home_lng'
  | 'home_label'
  | 'feed_radius_m'
>

/**
 * The viewer's own `profiles` row (or null when signed out / no row yet), memoized per
 * request. This is the ONE profiles read a render makes for the viewer; resolveCaller,
 * the (main) layout and the feed page all read it from here.
 *
 * RAW DB values: `community_role` here is the true role, untouched by "view as". Use
 * getCallerProfile() for the effective (preview-aware) role and getRealCallerRole() for
 * the true one; never derive an authz decision from this row directly.
 *
 * Own-row read: RLS lets a signed-in user read their own profile ("profiles: read own or
 * crew+ reads in-region", `auth_user_id = auth.uid()`), so the session client suffices
 * and no service-role bypass is needed for the most-trafficked read in the app.
 */
export const getCachedViewerProfile = cache(actionScoped(async (): Promise<ViewerProfileRow | null> => (await readViewerProfile()).row))

/**
 * True when the viewer's row could not be READ, which is not the same as having none. The shell sends a
 * member with no row to /onboarding, so a brief database error used to march an existing member into
 * sign-up (LIVE-4811).
 */
export const viewerProfileUnreadable = async (): Promise<boolean> => (await readViewerProfile()).failed

const readViewerProfile = cache(actionScoped(async (): Promise<{ row: ViewerProfileRow | null; failed: boolean }> => {
  const user = await getCachedUser()
  if (!user) return { row: null, failed: false }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('profiles')
    .select(VIEWER_PROFILE_COLUMNS)
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (error) console.error('[auth] viewer profile unreadable:', error.message)
  return { row: (data as ViewerProfileRow | null) ?? null, failed: !!error }
}))

/**
 * The caller's profile core fields (or null), memoized per request.
 *
 * `community_role` is the *effective* role: for a janitor using "view as" it is
 * the impersonated (downgraded) role, so the capability resolver and server
 * enforcement preview faithfully. `realRole` is always the true DB role — use it
 * to gate the view-as control itself. See lib/view-as.ts.
 *
 * `webRole` is the operational STAFF axis (profiles.web_role, ADR-208) —
 * INDEPENDENT of community_role. It is `realWebRole` normally, but is stripped to
 * 'none' while previewing a downgraded role via "view as", so a janitor previewing
 * as a member faithfully loses the staff surfaces too. `realWebRole` is the true
 * DB value (use it to gate staff-only affordances irrespective of preview).
 *
 */
/** The resolved caller: the effective (preview-aware) fields plus the true ones. */
export interface ResolvedCaller {
  id: string
  community_role: CommunityRole
  realRole: CommunityRole
  communityLevel: CommunityLevel
  webRole: WebRole
  realWebRole: WebRole
  membershipTier: EntitlementTier
  realMembershipTier: EntitlementTier
}

/**
 * The ONE mapping from a viewer's own `profiles` row to the resolved caller, given the effective
 * role. Pure, so the two ways a caller arrives share it: the web's cookie session (resolveCaller
 * below, which passes the view-as role) and the versioned API's bearer token
 * (lib/contract/caller.ts, LIVE-715, which passes the real role because view-as is a web cookie).
 * A second copy of this mapping is how a native caller would drift from a web one.
 */
export function callerFromViewerRow(data: ViewerProfileRow, effectiveRole: CommunityRole): ResolvedCaller {
  // The `as` narrowings below tighten DB strings to their unions; asWebRole/
  // asCommunityLevel stay as runtime validation regardless of what the types promise.
  const realRole = (data.community_role ?? 'member') as CommunityRole
  const realWebRole = asWebRole(data.web_role)
  // View-as is a DOWNGRADE preview of the trust ladder; when it's active the staff
  // axis is stripped too, so the preview faithfully hides staff surfaces.
  const previewing = effectiveRole !== realRole
  // The derived global Community level (ADR-218, floored by community_role so a
  // global role never regresses; live in prod). Under a view-as DOWNGRADE we floor
  // it to the impersonated role's level so a janitor-viewing-as-member faithfully
  // loses elevated standing — mirrors the webRole strip above. (ADR-221.)
  const realLevel = asCommunityLevel(data.community_level, realRole)
  const previewLevel = communityRoleToLevel(effectiveRole)
  return {
    id: data.id,
    community_role: effectiveRole,
    realRole,
    communityLevel: previewing
      ? COMMUNITY_LEVEL_FLOOR(realLevel, previewLevel)
      : realLevel,
    webRole: previewing ? 'none' : realWebRole,
    realWebRole,
    // Billing entitlement (orthogonal to role). The check constraint guarantees the union.
    // BETA: while open access is on, every signed-in member is granted the paid Crew tier so
    // all premium features unlock (lib/core/beta.ts). The DB value is untouched — flip the flag
    // off to restore real tiers. Staff (web_role) is unaffected; admin surfaces stay locked.
    membershipTier: BETA_OPEN_ACCESS
      ? BETA_GRANTED_TIER
      : ((data.membership_tier ?? 'free') as EntitlementTier),
    // The TRUE DB tier, never beta-overridden. The creation gates read this so the
    // free-beta upgrade popup still fires for a genuinely free member (ADR-414).
    realMembershipTier: (data.membership_tier ?? 'free') as EntitlementTier,
  }
}

const resolveCaller = cache(actionScoped(async (): Promise<ResolvedCaller | null> => {
  // The shared per-request row (one getUser, one select, see getCachedViewerProfile).
  const data = await getCachedViewerProfile()
  if (!data) return null
  const realRole = (data.community_role ?? 'member') as CommunityRole
  return callerFromViewerRow(data, await applyViewAs(realRole))
}))

/** Narrow the `profiles.community_level` string to a CommunityLevel, never
 *  below the floor the legacy `community_role` contributes (additive — ADR-218/221). */
function asCommunityLevel(
  raw: unknown,
  floorRole: CommunityRole | null | undefined,
): CommunityLevel {
  const floor = communityRoleToLevel(floorRole)
  const known: readonly CommunityLevel[] = ['member', 'crew', 'host', 'guide', 'mentor']
  const v = known.includes(raw as CommunityLevel) ? (raw as CommunityLevel) : 'member'
  return COMMUNITY_LEVEL_FLOOR(v, floor)
}

/** The HIGHER of two levels — used to floor (never downgrade) the standing. */
function COMMUNITY_LEVEL_FLOOR(a: CommunityLevel, b: CommunityLevel): CommunityLevel {
  return levelRank(a) >= levelRank(b) ? a : b
}

/** What getCallerProfile returns, and what the versioned API resolves a bearer caller to. */
export interface CallerProfile {
  id: string
  community_role: CommunityRole
  /** The derived global Community level (ADR-218): the highest stewardship edge a
   *  person holds anywhere, floored by `community_role` so a global role never
   *  regresses, and floored to the impersonated role under a view-as downgrade. The
   *  surface matrix sources its community standing from this (ADR-221). */
  communityLevel: CommunityLevel
  webRole: WebRole
  membershipTier: EntitlementTier
  /** The TRUE DB tier, never beta-overridden (ADR-414) — the creation gates read this. */
  realMembershipTier: EntitlementTier
}

/** The public projection of a resolved caller: what getCallerProfile returns. */
export function toCallerProfile(c: ResolvedCaller): CallerProfile {
  return {
    id: c.id,
    community_role: c.community_role,
    communityLevel: c.communityLevel,
    webRole: c.webRole,
    membershipTier: c.membershipTier,
    realMembershipTier: c.realMembershipTier,
  }
}

/**
 * The caller's profile id + effective community role + STAFF web_role, or null if
 * not signed in / no profile row. Use when an action needs to make a role-based
 * authz decision. `webRole` is the effective staff axis (preview-aware, ADR-208).
 */
export async function getCallerProfile(): Promise<CallerProfile | null> {
  const c = await resolveCaller()
  return c ? toCallerProfile(c) : null
}

/**
 * The caller's REAL community role (ignoring any active "view as" override), or
 * null. Use to decide whether to show the janitor-only view-as control, and to
 * gate the action that sets it.
 */
export async function getRealCallerRole(): Promise<CommunityRole | null> {
  return (await resolveCaller())?.realRole ?? null
}

/** The caller's REAL staff web_role (admin/janitor/none), ignoring any view-as
 *  preview. Use to distinguish admin from janitor for affordances like "Act as". */
export async function getRealCallerWebRole(): Promise<WebRole> {
  return (await resolveCaller())?.realWebRole ?? 'none'
}

/** The caller's profile id, or null if not signed in / no profile row. */
export async function getMyProfileId(): Promise<string | null> {
  return (await resolveCaller())?.id ?? null
}

/**
 * True when the caller is platform staff — admin or janitor on the STAFF axis
 * (web_role, ADR-208), INDEPENDENT of the community ladder. Drives the site-wide
 * staff affordances (e.g. the "Edit" button on any entity), which let staff manage
 * content they don't personally own. Preview-aware (a janitor viewing as a member
 * reads false). Cheap (shares the cached profile lookup).
 */
export async function isPlatformStaff(): Promise<boolean> {
  return isStaff((await resolveCaller())?.webRole)
}

/**
 * The caller's profile id, or redirect. Use in actions/pages that must not
 * proceed for anonymous or un-onboarded users.
 * - no session  -> /sign-in
 * - no profile  -> /onboarding
 */
export async function requireProfileId(): Promise<string> {
  const user = await getCachedUser()
  if (!user) redirect('/sign-in')

  const caller = await resolveCaller()
  if (!caller) redirect('/onboarding')
  return caller.id
}
