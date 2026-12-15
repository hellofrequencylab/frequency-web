'use server'

// Email Studio (2026) — Phase 4 SEND server actions. Thin, gated entrypoints over the
// send pipeline (lib/email-studio/send.ts). Each self-gates through the outbound guard
// (lib/outbound/guard.ts): scheduling / sending / pausing / cancelling are WRITES, so they
// run the approver gate; the read-only audience preview runs the lighter writer gate.
// The real send additionally re-checks the approval spine inside sendCampaignNow (a
// spine-tracked campaign passes assertApproved before a single email is enqueued).
//
// Each action returns an ActionResult the client discriminates with isError. Voice canon:
// no em dashes in any operator-facing copy.

import { revalidatePath } from 'next/cache'
import { type ActionResult, fail, isError } from '@/lib/action-result'
import { approverGate, writerGate } from '@/lib/outbound/guard'
import { logAdminAction } from '@/lib/admin/audit'
import type { SegmentKey } from '@/lib/studio/campaigns'
import {
  scheduleCampaign,
  sendCampaignNow,
  pauseCampaign,
  cancelCampaign,
  countAudience,
  lintCampaignVoice,
  EMAIL_CHECK_REFUSAL,
  type CampaignStatus,
  type AudienceResult,
} from '@/lib/email-studio/send'

import { deadlineAfter } from '@/lib/email-studio/fan-out'

const STUDIO_PATH = '/admin/email-studio'
/** How long the Send button waits on the fan-out before handing the rest to the cron. */
const SEND_NOW_BUDGET_MS = 90_000

/** Preview an audience size for a segment (read-only). Writer-gated: a marketer may preview. */
export async function audiencePreviewAction(
  _campaignId: string,
  segment: SegmentKey,
): Promise<ActionResult<AudienceResult>> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)
  return countAudience(segment)
}

/** The voice preflight (voice-lint, LIVE-066): lint the campaign's authored copy before the operator
 *  commits to a send or schedule. Read-only, so writer-gated like the audience preview. The hard
 *  em-dash flag is what the send itself will refuse on; the warnings are advisory only. */
export async function voicePreflightAction(
  campaignId: string,
): Promise<ActionResult<{ hasEmDash: boolean; warnings: string[] }>> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)
  return lintCampaignVoice(campaignId)
}

/** Schedule a campaign for a future send. Approver-gated (scheduling arms a send). */
export async function scheduleCampaignAction(
  campaignId: string,
  input: { segment: SegmentKey; scheduledAt: string },
): Promise<ActionResult<{ scheduledFor: string; count: number }>> {
  const gate = await approverGate()
  if (!gate.ok) return fail(gate.error)
  const result = await scheduleCampaign(campaignId, input)
  // The email check refusing a schedule writes nothing else, so record who it stopped (onboarding task L4.7).
  if (isError(result) && result.error.startsWith(EMAIL_CHECK_REFUSAL)) {
    await logAdminAction({ actorId: gate.profileId, action: 'email.check.refused', targetType: 'campaign', targetId: campaignId })
  }
  revalidatePath(STUDIO_PATH)
  return result
}

/** Send a campaign now. Approver-gated here; the spine re-checks approval inside the send. */
export async function sendNowAction(campaignId: string): Promise<ActionResult<{ recipientCount: number; complete?: false }>> {
  const gate = await approverGate()
  if (!gate.ok) return fail(gate.error)
  // A page-sized wait, not the whole audience: past ~90 s the send stops at a chunk boundary and the
  // scheduled-send cron carries on with the rest (nobody twice), so a 10,000 person send needs no second click.
  const result = await sendCampaignNow(campaignId, { exhausted: deadlineAfter(SEND_NOW_BUDGET_MS) })
  // Audit trail: a Studio campaign carries no phase, so the approver role gate here is its sole
  // authorization. Record every real send (who sent which campaign, and to how many) so a standalone
  // Studio send is as traceable as a spine-armed one. Best-effort, on success only, never blocks the send.
  if (!isError(result)) {
    await logAdminAction({
      actorId: gate.profileId,
      action: 'email.campaign.sent',
      targetType: 'campaign',
      targetId: campaignId,
      detail: { recipientCount: result.data.recipientCount },
    })
  }
  revalidatePath(STUDIO_PATH)
  return result
}

/** Pause a scheduled or in-flight campaign. Approver-gated. */
export async function pauseAction(campaignId: string): Promise<ActionResult<{ status: CampaignStatus }>> {
  const gate = await approverGate()
  if (!gate.ok) return fail(gate.error)
  const result = await pauseCampaign(campaignId)
  revalidatePath(STUDIO_PATH)
  return result
}

/** Cancel a scheduled or paused campaign (terminal). Approver-gated. */
export async function cancelAction(campaignId: string): Promise<ActionResult<{ status: CampaignStatus }>> {
  const gate = await approverGate()
  if (!gate.ok) return fail(gate.error)
  const result = await cancelCampaign(campaignId)
  revalidatePath(STUDIO_PATH)
  return result
}
