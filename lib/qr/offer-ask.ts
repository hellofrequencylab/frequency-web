import 'server-only'
import { isCodeLive } from '@/lib/qr/codes'
import { readLeadCode, type LeadCodeRow } from '@/lib/qr/scan-ask'
import { listSpaceEventCreatorIds } from '@/lib/events/placement'
import { keepInTouchAsk } from '@/lib/crm/lead-capture'
import { loadSpaceName } from '@/lib/crm/capture-context'

// ASK BEFORE AN OFFER JOINS ANYONE TO A MAILING LIST (owner, 2026-12-22). Scanning a code that opens an offer
// used to count as a yes to a Space's marketing email. It no longer does: the scan stops here once, asks with an
// empty box, and opens the offer whatever the answer.

/** What the question needs to know about a code, read by its own row so nothing comes from the browser. */
export interface OfferAsk {
  codeId: string
  spaceId: string
  ownerProfileId: string | null
  spaceName: string
  /** A signed-in member answers with the email on their account. */
  signedIn: boolean
}

export const isOfferCode = (code: Pick<LeadCodeRow, 'purpose' | 'source_tag' | 'space_id'>): boolean =>
  !!code.space_id && code.purpose === 'lead' && code.source_tag === 'offer'

/** The question for one code and one person, or null when there is nothing to ask: not a live offer code, its
 *  maker no longer holds the Space, or this member runs the Space or has already answered it. */
export async function readOfferAsk(slug: string, profileId: string | null): Promise<OfferAsk | null> {
  const code = await readLeadCode(slug)
  if (!code || !isCodeLive(code) || !isOfferCode(code) || !code.space_id) return null
  if (profileId && profileId === code.owner_profile_id) return null
  if (code.owner_profile_id && !(await listSpaceEventCreatorIds(code.space_id)).includes(code.owner_profile_id)) return null
  const spaceName = profileId ? await keepInTouchAsk(code.space_id, profileId) : await loadSpaceName(code.space_id)
  if (!spaceName) return null
  return { codeId: code.id, spaceId: code.space_id, ownerProfileId: code.owner_profile_id, spaceName, signedIn: !!profileId }
}
