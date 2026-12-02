// Space-creation limits (ADR-810) — the PURE rule for how many Spaces a member may create, kept
// framework-free (no Supabase/Next) so it is trivially unit-testable, like lib/pricing/plans.ts. The IO
// caller (lib/spaces/provision.ts createSpace) loads the caller's tier + owned-space facts and gates on
// billingLive() so the cap is INERT while billing is OFF (anyone can still create, today's behavior) and
// only bites at go-live.
//
// The rule (owner decision, ADR-810; FIRST SPACE OPENED to everyone, ADR-876):
//   • Any member             → exactly 1 space. A free Space is open to anyone, so the first one is
//                              never gated on a personal tier. This is what /pricing promises.
//   • Owns a paid space      → unlimited (a Business / Non Profit plan is the "run multiple" unlock).
// Owning even one paid Business/Non Profit space is what lifts the cap, so the second space (and beyond)
// is the Business upgrade, exactly as the funnel intends.
//
// A NEW SPACE NEEDS CREW AFTER THE BETA (LIVE-2902, R9, owner rulings 2026-12-02). Once the beta has
// ended and the CREW_SPACE_TOOLS switch is on (newSpaceNeedsCrew), a new self-serve Space needs the
// person to pay for Crew (isBilledCrew, lib/pricing/billed-crew.ts), unless they already own a paid
// Space. Only createSpace asks: a claimed or seeded Space never passes through here, and no Space that
// already exists is touched, so every Space open today stays free.

import { ENTITLEMENT_LABEL, type EntitlementTier } from '@/lib/core/entitlement'
import { SPACE_PLAN_LABEL, asSpacePlan } from './plans'

/** The facts the pure rule needs: how many active spaces the caller already owns, whether any of those
 *  is on a paid plan, and (after the beta) whether a new Space needs Crew and whether they pay for it. */
interface SpaceCreationContext {
  /** Accepted for older callers and never read: the personal tier does not decide the cap. */
  tier?: EntitlementTier | null | undefined
  ownedSpaceCount: number
  ownsPaidSpace: boolean
  /** Does a new Space need Crew right now (newSpaceNeedsCrew)? Absent reads false. */
  requireCrewForNew?: boolean
  /** Does the caller pay for Crew (isBilledCrew)? Only read when requireCrewForNew is set. */
  billedCrew?: boolean
  /** Is the one-Space cap live (featureGatesLive)? Absent reads true, the rule as it always was. */
  capLive?: boolean
  /** The plan hint the create came with (a /pricing card's ?plan=). Only words the refusal: it is not a
   *  grant, the Space is still born free and pays on its own billing page. */
  plan?: string | null
}

/** A refused create that names the door to open it (the create wizard links it). */
export type SpaceCreateRefusal = { error: string; href: string }

/** Where a member picks up Crew. */
export const SPACE_NEEDS_CREW_HREF = '/upgrade' as const

/** The line a refused new Space shows (wizard and /launch alike), and the line when the person came from
 *  a paid plan's card. Plan names read from the labels, no price. A paid plan is bought on the Space's own
 *  billing page, so a Space has to exist first: Crew opens it, and the plan they picked follows. PURE. */
export function newSpaceNeedsCrewLine(plan?: string | null): string {
  const crew = ENTITLEMENT_LABEL.crew
  const lead = `New spaces open with ${crew} now that the beta has ended.`
  const keep = 'Spaces that are already open stay free.'
  if (isPaidSpacePlan(plan)) {
    const chosen = SPACE_PLAN_LABEL[asSpacePlan(plan)]
    return `${lead} ${chosen} is set up on a space's billing page, so join ${crew} first, then come back to open your space and move it to ${chosen} from there. ${keep}`
  }
  return `${lead} Join ${crew}, then come back to finish this one. ${keep}`
}

/** Does a new self-serve Space need Crew right now? Only with the CREW_SPACE_TOOLS switch on AND after
 *  the beta's last instant (BETA_CREW_PAYS_UNTIL, the one beta end, passed in by the IO caller so this
 *  module stays pure). PURE. */
export function newSpaceNeedsCrew(opts: { flagOn: boolean; now: Date; betaEndsAt: Date }): boolean {
  return opts.flagOn && opts.now.getTime() > opts.betaEndsAt.getTime()
}

/** Is a space plan a PAID plan? `free` is the ONLY unpaid plan (ADR-552), so this asks the question in
 *  the one shape that cannot go stale: everything above the floor is paid.
 *
 *  🔴 It used to enumerate — `p === 'business' || p === 'nonprofit'` — and the enumeration had gone
 *  wrong: `collective` and `independent` were added to SPACE_PLANS afterwards and never added here, so
 *  every paying Space read as unpaid. That was not hypothetical. All four paid Spaces in production are
 *  `collective`, meaning every paying customer silently failed the multi-Space unlock this module
 *  exists to grant. It was masked only because the caller wraps the block in featureGatesLive(), which
 *  is false during the beta grace window and un-masks by itself when the window closes.
 *
 *  An allow-list of paid plans has to be edited every time a plan is added, and forgetting is invisible
 *  until someone pays. Asking "is it the free floor" needs no edit and fails in the safe direction:
 *  `asSpacePlan` narrows an unknown label to 'free' (default-deny), so a typo reads as unpaid rather
 *  than granting the unlock. PURE. */
export function isPaidSpacePlan(plan: string | null | undefined): boolean {
  return asSpacePlan(plan) !== 'free'
}

/** May the caller create ANOTHER space, given the facts? PURE + total (see the rule above). */
export function canCreateSpace(ctx: SpaceCreationContext): boolean {
  // Owning a paid space lifts the cap entirely — the Business plan is the multi-space unlock.
  if (ctx.ownsPaidSpace) return true
  // After the beta, with the switch on, a new Space needs Crew (LIVE-2902).
  if (ctx.requireCrewForNew && !ctx.billedCrew) return false
  if (ctx.capLive === false) return true
  // The FIRST space is open to every member, whatever their personal tier (ADR-876): a free Space
  // costs nothing and /pricing says so, so the tier check that used to sit here is gone.
  return ctx.ownedSpaceCount < 1
}

/** Why a create is blocked, and where to go about it, or null when allowed. Plain voice (CONTENT-VOICE
 *  §10: no em dash, no guilt), plan names read from the labels, no price. PURE. */
export function spaceCreationBlock(ctx: SpaceCreationContext): { reason: string; href: string | null } | null {
  if (canCreateSpace(ctx)) return null
  const business = SPACE_PLAN_LABEL.business
  // At the cap, Crew alone would not open a second Space, so the Business line stands.
  if (ctx.capLive !== false && ctx.ownedSpaceCount >= 1) {
    return { reason: `Your plan includes one space. Upgrade a space to ${business} to run more than one.`, href: null }
  }
  return { reason: newSpaceNeedsCrewLine(ctx.plan), href: SPACE_NEEDS_CREW_HREF }
}

/** The plain-voice reason a create is blocked, or null when allowed (spaceCreationBlock). PURE. */
export function spaceCreationBlockReason(ctx: SpaceCreationContext): string | null {
  return spaceCreationBlock(ctx)?.reason ?? null
}
