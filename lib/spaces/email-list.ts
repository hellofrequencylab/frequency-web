// THE ONE EMAILS LIST (EMAIL-151, plan 3.3): one read for the list. Every source is an existing Space-scoped,
// gated, fail-safe loader (campaigns, sequences, linked replies) plus campaignClicks and, since LIVE-4975, the
// Space's one-to-one emails and sequence send counts (loadSentHistory); the rows are built by the
// pure core. The page that renders it is already gated on managing the Space.

import { listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { listSpaceSequences } from '@/lib/spaces/automation'
import { campaignClicks } from '@/lib/spaces/email-analytics'
import { loadSentHistory } from '@/lib/spaces/email-sent-history'
import { buildEmailRows, type EmailListRow } from '@/lib/spaces/email-list-core'

export async function loadEmailList(spaceId: string, slug: string, withReplies: boolean): Promise<EmailListRow[]> {
  const [campaigns, sequences] = await Promise.all([listSpaceCampaigns(spaceId), listSpaceSequences(spaceId)])
  const sentIds = campaigns.filter((c) => c.status === 'sent').map((c) => c.id)
  const [clicks, replies, history] = await Promise.all([
    campaignClicks(spaceId, sentIds),
    withReplies && sentIds.length
      ? import('@/lib/comms/campaign-responses').then((m) => m.campaignResponses(spaceId, sentIds.slice(0, 50))).catch(() => null)
      : Promise.resolve(null),
    // LIVE-4975: one-to-one emails and what each sequence email sent, so Sent shows every email that went out.
    loadSentHistory(spaceId, sequences),
  ])
  return buildEmailRows(
    slug,
    campaigns,
    sequences.map((s) => ({ id: s.id, name: s.name, enabled: s.enabled, steps: s.steps.map((st) => ({ id: st.id, order: st.order, subject: st.subject, enabled: st.enabled })) })),
    clicks,
    replies,
    history.direct,
    history.steps,
  )
}
