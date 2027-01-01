import 'server-only'
import { resolveSpacePayoutPrompt } from '@/lib/billing/payout-prompt-resolve'
import { spacePaymentsVerdict } from '@/lib/pricing/payments-gate'
import type { Space } from '@/lib/spaces/types'

// Only the workshop uses this inquiry fallback. The commerce checkout remains the authority for every charge.
// Return a state only. No payout account details or owner identifiers belong in a page or its editor document.
export async function workshopPayments(space: Pick<Space, 'id' | 'ownerProfileId' | 'plan'>) {
  const prompt = await resolveSpacePayoutPrompt({ space, viewerProfileId: null, channels: ['orders'], whenReady: 'status' })
  if (!prompt || !space.ownerProfileId) return 'needs_setup'
  if (prompt.state !== 'ready') return prompt.state
  const gate = await spacePaymentsVerdict(space.id, { plan: space.plan, also: 'space_storefront' })
  return gate.ok ? 'ready' : 'not_live'
}
