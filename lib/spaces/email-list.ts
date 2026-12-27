// THE ONE EMAILS LIST (EMAIL-151, plan 3.3): one read for the list. Every source is an existing Space-scoped,
// gated, fail-safe loader (campaigns, sequences, linked replies) plus campaignClicks; the rows are built by the
// pure core. The page that renders it is already gated on managing the Space.

import { listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { listSpaceSequences } from '@/lib/spaces/automation'
import { campaignClicks } from '@/lib/spaces/email-analytics'
import { buildEmailRows, type EmailListRow } from '@/lib/spaces/email-list-core'

export async function loadEmailList(spaceId: string, slug: string, withReplies: boolean): Promise<EmailListRow[]> {
  const [campaigns, sequences] = await Promise.all([listSpaceCampaigns(spaceId), listSpaceSequences(spaceId)])
  const sentIds = campaigns.filter((c) => c.status === 'sent').map((c) => c.id)
  const [clicks, replies] = await Promise.all([
    campaignClicks(spaceId, sentIds),
    withReplies && sentIds.length
      ? import('@/lib/comms/campaign-responses').then((m) => m.campaignResponses(spaceId, sentIds.slice(0, 50))).catch(() => null)
      : Promise.resolve(null),
  ])
  return buildEmailRows(
    slug,
    campaigns,
    sequences.map((s) => ({ id: s.id, name: s.name, enabled: s.enabled, steps: s.steps.map((st) => ({ id: st.id, order: st.order, subject: st.subject, enabled: st.enabled })) })),
    clicks,
    replies,
  )
}
