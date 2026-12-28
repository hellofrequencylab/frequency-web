// PRINTED MEMBER CARDS, the facts reader (LIVE-4885). Reads what lib/member-cards/print-eligibility.ts
// rules on: Crew by the real effective tier, the member's recorded Crew dues, the Founder badge, the
// highest plan among the Spaces they own, and the cards already printed for them. Service role, server
// only. FAIL-SAFE: any read error answers "no card" (a free member with nothing printed), never a card.

import { createAdminClient } from '@/lib/supabase/admin'
import { foundingRecognized } from '@/lib/founding/lifecycle'
import { planRank } from '@/lib/pricing/plans'
import { recordedDuesCents } from '@/lib/finance/member-dues'
import { isCrewMember } from './store'
import type { PrintFacts } from './print-eligibility'

// member_card_prints is not in the generated types yet; the repo convention is an untyped handle.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any {
  return createAdminClient()
}

const NONE: PrintFacts = { crew: false, crewDuesCents: 0, founder: false, ownerPlan: null, printed: [] }

/** Everything the printed-card rules need about one member. */
export async function readPrintFacts(profileId: string): Promise<PrintFacts> {
  try {
    const [crew, dues, founding, spaces, prints] = await Promise.all([
      isCrewMember(profileId),
      recordedDuesCents(profileId),
      db().from('founding_members').select('status, meta').eq('profile_id', profileId),
      db().from('spaces').select('plan').eq('owner_profile_id', profileId),
      db().from('member_card_prints').select('design, reason, status').eq('profile_id', profileId),
    ])
    if (dues === null || founding.error || spaces.error || prints.error) return NONE
    const crewDuesCents = dues
    const founder = (founding.data ?? []).some((r: { status: unknown; meta: unknown }) => foundingRecognized(r))
    const top = Math.max(0, ...(spaces.data ?? []).map((r: { plan: string | null }) => planRank(r.plan)))
    const ownerPlan = top >= planRank('collective') ? 'collective' : top >= planRank('business') ? 'business' : null
    const printed = (prints.data ?? [])
      .filter((r: { reason: string; status: string }) => (r.reason === 'first' || r.reason === 'replacement') && r.status !== 'cancelled' && r.status !== 'failed')
      .map((r: { design: PrintFacts['printed'][number]['design']; reason: 'first' | 'replacement' }) => ({ design: r.design, reason: r.reason }))
    return { crew, crewDuesCents, founder, ownerPlan, printed }
  } catch {
    return NONE
  }
}
