// LICENSED PER-SEAT BILLING + SEAT-LIMIT ENFORCEMENT (Pricing ladder Phase D, ADR-465,
// docs/PRICING-LADDER-PLAN.md §5 + §2). A Space buys operator seats licensed (the owner sets a count
// the Team add-on / the Nonprofit seat item bills, `spaces.seat_quantity`); this module is the seat
// arithmetic + the server-side enforcement that the picker, the billing surface, and the invite/role
// actions all read.
//
// TWO HALVES, like the rest of lib/spaces/*:
//   1. PURE (no Supabase/Next imports) — the seat arithmetic, fully unit-testable:
//        - operatorRoleConsumesSeat(role) — WHICH roles count against the seat allowance.
//        - licensedSeats(seatQuantity)    — the base 1 + the licensed count.
//        - seatLimitReached(used, licensed) / seatsRemaining(...) — the gate primitive.
//   2. IO (admin client; service-role) — read a Space's licensed count + used (active operator)
//        seats in ONE query each, set the licensed count (owner action, double-gated on space-admin
//        role server-side), and the billing_live-GATED enforcement the invite/role actions call.
//
// THE SEAT-COUNTING RULE (decided for ADR-465 — documented in the PR body):
//   * An OPERATOR seat is consumed by an ACTIVE member whose role is admin / moderator / editor.
//     These are the roles that DO things on a Space (manage, moderate, edit), so they are the seats
//     a Team / Nonprofit plan pays for.
//   * A VIEWER ("Member") never consumes an operator seat — free/audience members are unlimited.
//   * The OWNER is covered by the BASE allowance (every Space gets 1 seat free, the owner's), so the
//     licensed total is base 1 + spaces.seat_quantity. The owner holds no space_members row, so they
//     are never counted in `usedSeats` (which counts members only); the base 1 accounts for them.
//   * A SUSPENDED / INVITED member confers no authority (only an ACTIVE row does, see
//     getSpaceCapabilities), so neither consumes a seat. An outstanding INVITE is not yet a seat; the
//     seat is consumed when the invitee ACCEPTS (acceptInvite), where enforcement re-checks.
//
// THE BILLING-LIVE GATE (the P1 invariant — nothing blocks while billing is OFF): every enforcement
// path is GATED on featureGatesLive(). While not live the grant-all behavior is preserved (an invite never hits
// a seat wall), so Phase D ships dark exactly like A/B/C. The limit activates the moment billing flips
// live, with no further code change.

import { createAdminClient } from '@/lib/supabase/admin'
import { featureGatesLive } from '@/lib/pricing/settings'
import { allowanceAt } from '@/lib/pricing/feature-meters'
import { purchasedAllowance } from '@/lib/pricing/allocations'
import { inheritedSpacePlan } from '@/lib/collective/member-spaces-store'
import { asSpacePlan } from '@/lib/pricing/plans'
import { spaceLimitsWaived } from '@/lib/pricing/space-allowance'
import { atLeastSpaceRole, type SpaceRole } from './membership'

// ── PURE: the seat arithmetic (no IO, fully testable) ───────────────────────────────────────────

// ── THE BASE SEAT ALLOWANCE, read from the meter (ADR-917) ──────────────────────────────────────
//
// 🔴 `BASE_SEAT_ALLOWANCE = 1` used to be a hardcoded constant here, and the `space_team` meter in
// lib/pricing/feature-meters.ts carried its own per-plan seat ladder (free 1, Collective 3 included).
// Two ladders, one dimension: the pricing page advertised three included seats on Collective while the
// code granted every plan exactly one, so a Collective Space that bought the tier for its team got the
// free Space's base. The meter is now the source, and this module reads it.
//
// The direction of the change is deliberately the generous one: no plan loses a seat, and Collective /
// Non Profit / Independent gain the two the ladder always promised them.

/** The base operator seats a plan includes before any licensed add-on seats (the owner's seat, plus
 *  whatever the plan includes). Read from the `space_team` meter, so the number a Space is sold and
 *  the number it gets are one number. FAIL-SAFE to 1 (the historical base) for an unlimited or absent
 *  rung, so this can never resolve to 0 and lock a Space out of its own owner seat. PURE. */
export function baseSeatAllowance(plan: string | null | undefined): number {
  const allowance = allowanceAt('space_team', asSpacePlan(plan ?? null))
  return typeof allowance === 'number' && allowance > 0 ? Math.floor(allowance) : 1
}

/** The base operator allowance a FREE Space gets before any licensed seats: the owner's seat. Derived
 *  from the meter's free rung rather than typed, and kept as a named export because the seat editor
 *  and the downgrade floor both anchor on the free base. Prefer `baseSeatAllowance(plan)` in any new
 *  code that knows the plan. */
export const BASE_SEAT_ALLOWANCE: number = baseSeatAllowance('free')

/** The active-member roles that consume an operator seat (admin / moderator / editor). The single
 *  source the `usedSeats` query filters on; kept in lock-step with operatorRoleConsumesSeat. */
export const SEAT_CONSUMING_ROLES: readonly SpaceRole[] = ['editor', 'moderator', 'admin'] as const

/** Whether a space role CONSUMES an operator seat. PURE, fail-closed. An operator seat is a role that
 *  DOES things on a Space (admin / moderator / editor); a viewer ("Member") is free audience and never
 *  consumes one. An unknown / null role consumes nothing (fail-closed). The threshold is "at least
 *  editor" on the existing ladder (viewer < editor < moderator < admin). */
export function operatorRoleConsumesSeat(role: SpaceRole | string | null | undefined): boolean {
  return atLeastSpaceRole(role, 'editor')
}

/** The total LICENSED operator seats for a Space: the plan's base allowance plus the licensed count
 *  the owner is billed for (spaces.seat_quantity). PURE. A null/garbage/negative count floors to 0
 *  added seats, so the minimum is the plan's base allowance. `plan` is optional and defaults to the
 *  free base, which is exactly the pre-ADR-917 behavior for any caller that does not know the plan. */
export function licensedSeats(seatQuantity: number | null | undefined, plan?: string | null): number {
  const n = typeof seatQuantity === 'number' && Number.isFinite(seatQuantity) ? Math.floor(seatQuantity) : 0
  return baseSeatAllowance(plan ?? 'free') + Math.max(0, n)
}

/** How many operator seats remain, given the used count + the licensed total. PURE, never negative. */
export function seatsRemaining(used: number, licensed: number): number {
  return Math.max(0, licensed - Math.max(0, used))
}

/** Whether ADDING one more operator seat would EXCEED the licensed allowance. PURE. True when the
 *  Space is already at (or somehow over) its licensed total, so the next operator invite/promotion has
 *  no seat. The one seat-limit gate primitive. */
export function seatLimitReached(used: number, licensed: number): boolean {
  return Math.max(0, used) >= licensed
}

// ── IO: licensed count + used (active operator) seats, the setter, + the enforcement ────────────
// `spaces.seat_quantity` and `space_members` are reached through the admin client. seat_quantity is in
// the generated types; space_members is not (ADR-246), so it is reached untyped like lib/spaces/
// membership.ts. Reads FAIL-SAFE (a hiccup never wrongly blocks an invite while OFF, and never wrongly
// grants a seat while live — see each helper).

/** Read a Space's LICENSED seat count + its plan in ONE query (spaces.seat_quantity is the owner-set
 *  figure the Team / Nonprofit item bills; the plan decides the BASE allowance those seats sit on top
 *  of, ADR-917). FAIL-SAFE to `{ seatQuantity: 0, plan: null }`, which resolves to the free base, the
 *  smallest and therefore never an over-grant. */
export async function getSpaceSeatRow(spaceId: string): Promise<{ seatQuantity: number; plan: string | null }> {
  try {
    const db = createAdminClient()
    const { data } = (await db
      .from('spaces')
      .select('seat_quantity, plan')
      .eq('id', spaceId)
      .maybeSingle()) as { data: { seat_quantity?: number | null; plan?: string | null } | null }
    const n = data?.seat_quantity
    return {
      seatQuantity: typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0,
      plan: await inheritedSpacePlan(spaceId, data?.plan ?? null),
    }
  } catch {
    return { seatQuantity: 0, plan: null }
  }
}

// 2026-09-05 (scan2 L9-13): the getSpaceSeatQuantity wrapper was removed; readers take seatQuantity off
// getSpaceSeatRow (lib/billing/operator-seats.ts does).

/** Count the USED operator seats of a Space in ONE query: the ACTIVE members whose role consumes a
 *  seat (admin / moderator / editor). Viewers, suspended, and invited rows are excluded server-side.
 *  FAIL-SAFE to 0. No N+1 — a single filtered count.
 *
 *  🔴 THE OWNER IS IN THIS COUNT, and the header above used to say they were not. Re-measured in
 *  production on 2026-08-19, the day the gates went live (ADR-1087): ALL 19 non-root Spaces hold an
 *  ACTIVE `space_members` row for their own `owner_profile_id`, at role 'admin'. So the owner
 *  consumes the base seat rather than sitting outside it. Free (allowance 1) is spent by the owner
 *  alone. Business includes 2 seats after LIVE-228. The count still includes the owner's admin row.
 *
 *  ✅ COLLECTIVE IS SETTLED, by the owner, 2026-08-19 (OWN-033): "Owner + 2, total of 3." The
 *  allowance of 3 means three operator humans INCLUDING the owner, which is exactly what counting the
 *  owner's own admin row produces. So this count is correct as written and the number in
 *  PLACEHOLDER_METER_LIMITS.space_team is the whole truth: nothing here needs an owner carve-out. */
export async function usedSeats(spaceId: string): Promise<number> {
  return (await readUsedSeats(spaceId)) ?? 0
}

// Enforcement and the manager view must distinguish a failed read from an empty team.
async function readUsedSeats(spaceId: string): Promise<number | null> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (cols: string, opts: { count: 'exact'; head: true }) => {
          eq: (c: string, v: string) => {
            eq: (c2: string, v2: string) => {
              in: (c3: string, vals: string[]) => Promise<{ count: number | null; error: unknown }>
            }
          }
        }
      }
    }
    const { count, error } = await db
      .from('space_members')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
      .eq('status', 'active')
      .in('role', SEAT_CONSUMING_ROLES as unknown as string[])
    if (error || count === null || !Number.isSafeInteger(count) || count < 0) return null
    return count
  } catch {
    return null
  }
}

/** A Space's seat picture: licensed total (base + seat_quantity), used (active operator) seats, and
 *  the remaining headroom. The shape the surfaces render ("3 of 5 seats used"). */
export interface SeatUsage {
  /** A failed head count is unknown, never spare capacity. */
  unavailable?: true
  /** The owner-set licensed seat count (spaces.seat_quantity). */
  seatQuantity: number
  /** The seats the PLAN itself includes, before any licensed add-on seats (ADR-917). */
  base: number
  /** Seats bought in the plan mix (the `space_team` allocation); absent when none is in force. A
   *  whole-team figure, not an extra: it is compared with base + seatQuantity, never added to it. */
  purchased?: number
  /** The total licensed operator seats: the HIGHER of base + seatQuantity and `purchased`. */
  licensed: number
  /** Active members consuming an operator seat (admin / moderator / editor). */
  used: number
  /** Seats left before the licensed allowance is reached (never negative). */
  remaining: number
  /** Whether the Space is at/over its licensed allowance. */
  full: boolean
}

/** Resolve a Space's full seat usage in parallel reads (the licensed count, the used count, and any
 *  purchased seats). An unreadable purchase reads as none, so it can never lower the plan's own seats.
 *  If the head count fails, report no headroom and label the measurement unavailable. Server-only. */
export async function getSeatUsage(spaceId: string): Promise<SeatUsage> {
  const [row, count, purchased] = await Promise.all([
    getSpaceSeatRow(spaceId),
    readUsedSeats(spaceId),
    purchasedAllowance(spaceId, 'space_team'),
  ])
  const used = count ?? 0
  const { seatQuantity, plan } = row
  const base = baseSeatAllowance(plan)
  const licensed = Math.max(licensedSeats(seatQuantity, plan), purchased ?? 0)
  return {
    seatQuantity,
    base,
    ...(purchased === null ? {} : { purchased }),
    licensed,
    used,
    remaining: count === null ? 0 : seatsRemaining(used, licensed),
    full: count === null || seatLimitReached(used, licensed),
    ...(count === null ? { unavailable: true as const } : {}),
  }
}

/** Set a Space's LICENSED seat count (spaces.seat_quantity). Service-role write, server-mediated.
 *  authz-delegated: the CALLER (the owner action / the billing webhook) authorizes; this is the raw
 *  setter. Clamps to >= 0 (the base allowance is added on read). Returns true on success. */
export async function setSpaceSeatQuantity(spaceId: string, seatQuantity: number): Promise<boolean> {
  const clean =
    typeof seatQuantity === 'number' && Number.isFinite(seatQuantity) ? Math.max(0, Math.floor(seatQuantity)) : 0
  try {
    const db = createAdminClient()
    const { error } = await db
      .from('spaces')
      .update({ seat_quantity: clean } as never)
      .eq('id', spaceId)
    return !error
  } catch {
    return false
  }
}

/** The outcome of a seat check: `allowed` true means the operator seat may be taken; false carries a
 *  clean, member-facing reason + the seat usage so the surface can say "X of Y seats used". */
interface SeatCheck {
  /** Present only when the live seat cap applies. Recount under the Space lock at acceptance. */
  enforcedLimit?: number
  allowed: boolean
  /** A clean failure message when not allowed (voice rules, no em dashes). */
  reason?: string
  usage: SeatUsage
}

/** Whether adding ONE more operator member at `role` is allowed, ENFORCING the licensed seat limit.
 *  GATED on featureGatesLive(): while the gates are not live this ALWAYS allows (grant-all preserved,
 *  the P1 invariant) so the seat wall never blocks an invite during the beta; it activates when the
 *  beta grace window ends (ADR-874). A non-seat role (viewer) always passes (it consumes no seat). Server-only.
 *
 *  Re-check server-side in the action (never trust the client): the invite/role actions call this
 *  after their own authorization, so the limit is enforced where the write happens, not on the page. */
export async function checkSeatForOperatorInvite(
  spaceId: string,
  role: SpaceRole | string | null | undefined,
): Promise<SeatCheck> {
  const usage = await getSeatUsage(spaceId)
  // A viewer / non-operator role never consumes a seat, so it always passes (even while live).
  if (!operatorRoleConsumesSeat(role)) return { allowed: true, usage }
  // GATE: while the feature gates are not live, grant-all is preserved (no seat wall). This rides
  // featureGatesLive(), NOT billingLive() (ADR-874): opening checkout must not instantly cap a team
  // that grew during the beta. The wall arrives when the beta grace window ends.
  if (!(await featureGatesLive())) return { allowed: true, usage }
  if (usage.unavailable) {
    return { allowed: false, usage, reason: 'Could not verify available seats. Try again.' }
  }
  if (seatLimitReached(usage.used, usage.licensed)) {
    // LIVE-822: a staff comp Space has no seat cap.
    if (await spaceLimitsWaived(spaceId)) return { allowed: true, usage }
    return {
      allowed: false,
      usage,
      reason: `This space is using all ${usage.licensed} of its operator seats. Add a seat on the plan and billing page to invite another teammate.`,
    }
  }
  return { allowed: true, usage, enforcedLimit: usage.licensed }
}
