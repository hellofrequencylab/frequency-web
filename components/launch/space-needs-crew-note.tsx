import Link from 'next/link'
import { ENTITLEMENT_LABEL } from '@/lib/core/entitlement'
import { SPACE_NEEDS_CREW_HREF, newSpaceNeedsCrewLine } from '@/lib/pricing/space-limits'

// A new Space refused because it needs Crew after the beta (LIVE-2902), on the /launch steps that make one. The line
// and the door come from lib/pricing/space-limits.ts, the same refusal the create wizard shows, so a member never sees
// a bare "try again" for a Space that cannot be made until they join Crew. Server-friendly, no hooks.
export function SpaceNeedsCrewNote() {
  return (
    <p className="mu-err" role="alert">
      {newSpaceNeedsCrewLine()}{' '}
      <Link href={SPACE_NEEDS_CREW_HREF} className="font-semibold text-text underline underline-offset-2">
        See {ENTITLEMENT_LABEL.crew}
      </Link>
    </p>
  )
}
