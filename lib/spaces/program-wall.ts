// Program wall — LIVE-434. Running a Program is Business depth (LIVE-228 / ADR-1438).
// The settings tease and the catalog note name that wall through this seam, never
// Collective (retired as a plan label).

import { targetForEntitlementKey } from '@/lib/pricing/beta-notice'
import { tierLabelOnAxis } from '@/lib/pricing/feature-tiers'
import { SPACE_PLAN_LABEL } from '@/lib/pricing/plans'
import { spaceToolWall, type SpaceToolWall } from './tool-wall'

export const PROGRAM_ENTITLEMENT_KEY = 'program'

/** The published plan that grants `program`. Derived from the depth set, never typed. Crew while the
 *  Crew Space tools switch is on (LIVE-2901), since Crew is then the lowest door. */
export function programWallLabel(): string {
  const target = targetForEntitlementKey(PROGRAM_ENTITLEMENT_KEY)
  if (target) return tierLabelOnAxis(target.axis, target.tier)
  return SPACE_PLAN_LABEL.business
}

export function programCatalogNote(): string {
  return `Included with ${programWallLabel()}`
}

/** The Program door as this viewer sees it: Crew (linked to the member Crew door) for the Space owner
 *  with the Crew Space tools switch on, else the Space plan that grants it (linked to Space billing).
 *  Label and link come from one answer (lib/spaces/tool-wall.ts), so they cannot disagree. */
export function programWall(slug: string, viewerIsOwner = true): SpaceToolWall {
  return spaceToolWall(PROGRAM_ENTITLEMENT_KEY, slug, viewerIsOwner)
}

/** Where the Program tease links. /upgrade when the door is the owner's Crew, Space billing otherwise. */
export function programWallHref(slug: string, viewerIsOwner = true): string {
  return programWall(slug, viewerIsOwner).href
}

export function programTeaseBody(viewerIsOwner = true): string {
  const wall = programWall('', viewerIsOwner)
  const who = wall.crewDoor ? `${wall.label} on your own account` : wall.label
  return `${who} carries Programs, Chapters, and the Channel your Space owns, plus automation, team roles, and multiple pipelines.`
}

export function programTeaseCta(viewerIsOwner = true): string {
  return `See what ${programWall('', viewerIsOwner).label} adds`
}
