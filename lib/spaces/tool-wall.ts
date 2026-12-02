// The door a Space management tool sits behind (LIVE-2901, R8). One answer for the label AND the link, so
// a tease can never name one plan and link to the page that sells another.
//
// With CREW_SPACE_TOOLS on, Crew is the lowest door to every Crew Space tool, but only through the Space
// OWNER's own membership: Crew bought by a co-admin gives this Space nothing. So the owner is pointed at
// the member Crew door (/upgrade), and everyone else keeps the Space plan that grants the key (Business),
// linked to the Space's billing page, which is what they can actually act on. PURE.

import { spacePlanTargetForEntitlementKey, targetForEntitlementKey } from '@/lib/pricing/beta-notice'
import { tierLabelOnAxis } from '@/lib/pricing/feature-tiers'
import { SPACE_PLAN_LABEL } from '@/lib/pricing/plans'

/** The member Crew door, the same route the pricing catalog's Crew card links to. */
export const CREW_DOOR_HREF = '/upgrade'

export interface SpaceToolWall {
  /** The naming-canon label of the door (Crew, Business, ...). */
  label: string
  /** Where that door is bought. */
  href: string
  /** True when the door is the owner's own Crew membership. */
  crewDoor: boolean
}

/** The door for one Space entitlement key, as seen by this viewer. PURE. */
export function spaceToolWall(key: string, slug: string, viewerIsOwner: boolean): SpaceToolWall {
  const target = targetForEntitlementKey(key)
  if (target && target.axis === 'tier' && target.tier === 'crew' && viewerIsOwner) {
    return { label: tierLabelOnAxis(target.axis, target.tier), href: CREW_DOOR_HREF, crewDoor: true }
  }
  const plan = target && target.axis === 'plan' ? target : spacePlanTargetForEntitlementKey(key)
  return {
    label: plan ? tierLabelOnAxis(plan.axis, plan.tier) : SPACE_PLAN_LABEL.business,
    href: `/spaces/${slug}/settings/billing`,
    crewDoor: false,
  }
}

/** The CRM tease copy, read off the same door. */
export function crmTeaseCopy(wall: SpaceToolWall): { body: string; cta: string } {
  return wall.crewDoor
    ? {
        body: `${wall.label} on your own account keeps the pipeline, the stages, and every contact your Space works.`,
        cta: `See what ${wall.label} adds`,
      }
    : {
        body: `${wall.label} keeps the pipeline, the stages, and every contact your Space works, with the allowance to match.`,
        cta: `See what ${wall.label} adds`,
      }
}
