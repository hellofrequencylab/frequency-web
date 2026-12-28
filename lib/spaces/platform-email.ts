import 'server-only'
// EMAIL-200: Frequency's own emails live on the root Space. In the Email app they keep the platform rules: the
// audience is the stored `segment`, Send now and Schedule go through the Email Studio send actions (approver gate,
// the approval spine and its fingerprint lock, the email check, the personal-list rule, the audit log, the
// scheduled-send cron's global path). The Space seam is never used for them, because it reads audience_filter and
// would reach a different set of people.
import { cache } from 'react'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { listEmailApprovers, readCampaignApproval, readCampaignSegment, setDraftCampaignSegment } from '@/lib/spaces/campaigns'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { listSegmentOptions } from '@/lib/studio/campaigns'
import { countAudience } from '@/lib/email-studio/send'
import { approverGate, writerGate } from '@/lib/outbound/guard'
import { getMyProfileId } from '@/lib/auth'
import { unavailableAudienceEligibility, type AudienceEligibilitySummary } from '@/lib/spaces/audience-eligibility'
import { approverPhrase, platformListLabel, platformReviewLists, type PlatformList } from '@/lib/spaces/platform-email-core'

/** True for the root Space, whose emails are Frequency's own. */
export const isPlatformSpace = cache(async (spaceId: string): Promise<boolean> => {
  const root = await loadRootSpaceId().catch(() => null)
  return Boolean(root && root === spaceId)
})

/** Who a segment reaches today, in Review's shape. The count is the send's own (consent and suppression applied);
 *  the platform read gives no breakdown of who is left out. */
export async function platformReach(segment: string | null): Promise<AudienceEligibilitySummary> {
  if (!segment) return unavailableAudienceEligibility()
  const res = await countAudience(segment)
  if ('error' in res) return unavailableAudienceEligibility()
  return { ...unavailableAudienceEligibility(), state: 'available', matched: res.data.count, eligible: res.data.count }
}

export async function platformLists(): Promise<{ offered: PlatformList[]; all: PlatformList[] }> {
  const all = await listSegmentOptions().catch(() => [] as PlatformList[])
  return { offered: platformReviewLists(all), all }
}

export interface PlatformReview {
  lists: PlatformList[]
  key: string | null
  label: string
  summary: AudienceEligibilitySummary
}

export async function loadPlatformReview(spaceId: string, id: string): Promise<PlatformReview> {
  const [segment, { offered, all }] = await Promise.all([readCampaignSegment(spaceId, id), platformLists()])
  const hit = offered.find((l) => l.key === segment)
  return { lists: offered, key: hit?.key ?? null, label: platformListLabel(segment, all), summary: await platformReach(segment) }
}

/** Change a platform email's list (writer gate, like Email Studio's picker). Only an offered segment. */
export async function pickPlatformList(spaceId: string, id: string, key: string): Promise<ActionResult<{ summary: AudienceEligibilitySummary }>> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)
  const { offered } = await platformLists()
  if (!offered.some((l) => l.key === key)) return fail('That list is not one Frequency sends to.')
  const set = await setDraftCampaignSegment(spaceId, id, key)
  if ('error' in set) return set
  return ok({ summary: await platformReach(key) })
}

/** EMAIL-218 (D5d / P6d): when the writer of a Frequency email cannot approve it, who they ask and whether they
 *  already did. Null when the writer can approve (Review sends as before) or nobody else can. */
export async function platformApproval(spaceId: string, id: string): Promise<{ approvers: string; asked: boolean } | null> {
  const gate = await approverGate()
  if (gate.ok) return null
  const [people, me, status] = await Promise.all([listEmailApprovers(), getMyProfileId(), readCampaignApproval(spaceId, id)])
  const approvers = approverPhrase(people, me)
  return approvers ? { approvers, asked: status === 'ready' } : null
}
