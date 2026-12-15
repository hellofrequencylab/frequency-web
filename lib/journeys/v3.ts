// THE JOURNEY REBUILD SWITCH (2026-12-15 Claude Design handoff "Frequency Journeys").
// Focus, Course, Library and About are rebuilt view by view. Staff see each new view as soon as it
// merges; members see them once JOURNEY_V3 is on (owner 2026-12-15: before the January Run, Jan 7,
// once each view passes its checks). Activation gate: docs/RUNBOOKS.md "Journey rebuild (JOURNEY_V3)".
// Off, every Journey view renders exactly as it did, so the old bodies stay as the off branch.

import { envFlag } from '@/lib/env/string'
import { isStaff, type WebRole } from '@/lib/core/roles'

/** Whether this viewer gets the rebuilt Journey views: everyone once JOURNEY_V3 is on, staff always. */
export function journeyV3Enabled(webRole: WebRole | null | undefined): boolean {
  return envFlag('JOURNEY_V3') || isStaff(webRole)
}
