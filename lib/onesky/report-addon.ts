import 'server-only'
import { planMixSellable } from '@/lib/pricing/settings'
import { spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { getSpaceBySlug } from '@/lib/spaces/store'

// THE ADD-ON CHECK for OneSky client reports.
//
// OneSky asks ONE question here, on every request, and never keeps the answer: does this Space hold
// the client reports add-on right now? It is for authorized report operators only; a person's own
// chart never comes here.
//
// THE RULE, in order:
//   held      the Space's entitlements carry the key (a staff grant)            -> allowed
//   unsold    the add-on cannot be bought yet (planMixSellable is off)          -> allowed, as today
//   metered   the meter seam's answer: allowed before the paid gates are live, for a waived Space and
//             for a Space holding the add-on in the purchased-allowance ledger  -> allowed
//   otherwise                                                                   -> refused
//
// WHY "UNSOLD" IS ALLOWED. Free Spaces prepare client reports today. Refusing them before anyone can
// buy the add-on would take a working feature away with no way to get it back.
//
// The one caller is reportGate in lib/onesky/report-gate.ts, which asks only after the person has
// passed the role check, so nobody else learns whether a Space holds the add-on. The request names
// the Space and nothing about the client.

/** The allowance key for this add-on: the purchase writes it, this reads it. */
const CLIENT_REPORTS_ADDON_KEY = 'onesky_client_reports'

interface ClientReportsAddOnRequest {
  /** The Space whose owner or admin is preparing a report. Already checked by reportSpace. */
  spaceSlug: string
}

interface ClientReportsAddOnDecision {
  /** Exactly `true` opens client reports. Anything else, or a thrown error, is a refusal. */
  allowed: boolean
}

export async function clientReportsAddOnDecision({ spaceSlug }: ClientReportsAddOnRequest): Promise<ClientReportsAddOnDecision> {
  if (!(await planMixSellable())) return { allowed: true }
  const space = await getSpaceBySlug(spaceSlug)
  if (!space) return { allowed: false }
  if (spaceHasEntitlement(space, CLIENT_REPORTS_ADDON_KEY)) return { allowed: true }
  return { allowed: (await spaceAllowanceVerdict(space.id, CLIENT_REPORTS_ADDON_KEY, 0)).allowed }
}
