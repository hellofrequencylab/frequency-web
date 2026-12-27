// EMAIL RESULTS (EMAIL-153, plan 3.5): one read for the Results view. Existing gated, fail-safe loaders only
// (sent campaigns, outcomes, clicks, linked replies); rows are built by the pure core. The page that renders
// it is already gated on managing the Space.

import { listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { loadSpaceEmailOutcomes } from '@/lib/spaces/email-outcomes'
import { campaignClicks } from '@/lib/spaces/email-analytics'
import { buildResultsRows, type ResultsRow } from '@/lib/spaces/email-results-core'

export async function loadEmailResults(spaceId: string, slug: string, withReplies: boolean): Promise<ResultsRow[]> {
  const [campaigns, outcomes] = await Promise.all([listSpaceCampaigns(spaceId), loadSpaceEmailOutcomes(spaceId)])
  const sent = campaigns.filter((c) => c.status === 'sent')
  const ids = sent.map((c) => c.id)
  const [clicks, replies] = await Promise.all([
    campaignClicks(spaceId, ids),
    withReplies && ids.length
      ? import('@/lib/comms/campaign-responses').then((m) => m.campaignResponses(spaceId, ids.slice(0, 50))).catch(() => null)
      : Promise.resolve(null),
  ])
  return buildResultsRows(slug, sent, outcomes.rows, clicks, replies)
}
