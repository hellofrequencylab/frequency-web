'use server'

// THE CLIENT-CALLABLE SERVER ACTIONS for per-Space automation (R5). A 'use server' module may export
// ONLY async functions, so the pure validation helpers + shared types live in lib/spaces/automation.ts
// (no directive). This thin file is the seam the CLIENT surfaces import (the automation editor), so the
// mutations cross the network boundary as proper Server Actions. The authorization + validation all live
// in the implementations; these wrappers just re-expose them and revalidate the automation surface so the
// list reflects the change.

import { revalidatePath } from 'next/cache'
import {
  createSpaceRule as createSpaceRuleImpl,
  setSpaceRuleEnabled as setSpaceRuleEnabledImpl,
  deleteSpaceRule as deleteSpaceRuleImpl,
  createSpaceSequence as createSpaceSequenceImpl,
  updateSpaceSequenceSettings as updateSpaceSequenceSettingsImpl,
  instantiateAutomationTemplate as instantiateAutomationTemplateImpl,
  createTriggeredSequence as createTriggeredSequenceImpl,
  addSequenceStep as addSequenceStepImpl,
  addSequenceCondition as addSequenceConditionImpl,
  setSequenceConditionSkip as setSequenceConditionSkipImpl,
  updateSequenceStep as updateSequenceStepImpl,
  deleteSequenceStep as deleteSequenceStepImpl,
  setSpaceSequenceEnabled as setSpaceSequenceEnabledImpl,
  deleteSpaceSequence as deleteSpaceSequenceImpl,
  previewSequenceAudience as previewSequenceAudienceImpl,
  startSequenceForAudience as startSequenceForAudienceImpl,
  dealEnrollQueue as dealEnrollQueueImpl,
  enrollDealsInSequence as enrollDealsInSequenceImpl,
  dealLineWithVera as dealLineWithVeraImpl,
  sendSequenceStepTest as sendSequenceStepTestImpl,
  loadFounderSequences as loadFounderSequencesImpl,
  fixHeldDripEmailAction as fixHeldDripEmailImpl,
  skipHeldDripEmailAction as skipHeldDripEmailImpl,
  answerDripApprovalAction as answerDripApprovalImpl,
  undoDripApprovalAction as undoDripApprovalImpl,
  setSpaceSequenceApproval as setSpaceSequenceApprovalImpl,
  setAutopilotRowAction as setAutopilotRowImpl,
  addAutopilotAction as addAutopilotImpl,
  setAutopilotModeAction as setAutopilotModeImpl,
} from '@/lib/spaces/automation'
import type { DealQueue, DealEnrollApproval } from '@/lib/crm/deal-enroll'
import { veraDealLine } from '@/lib/crm/deal-line'
import { type ActionResult } from '@/lib/action-result'

// The automation surface lives at /spaces/<slug>/settings/automation. Revalidate it so the rule +
// sequence lists reflect a create / toggle / delete.
function revalidateAutomation(slug: string) {
  revalidatePath(`/spaces/${slug}/settings/automation`)
  // EMAIL-194: the Email app's Sequences read the same rows.
  revalidatePath(`/spaces/${slug}/email`, 'layout')
}

// ── Rules ─────────────────────────────────────────────────────────────────────────────────────

/** Create a trigger -> action rule. Gated on canEditProfile (see the implementation). */
export async function createSpaceRule(
  spaceId: string,
  slug: string,
  input: { name: string; trigger: string; action: string; config: unknown },
): Promise<ActionResult<{ id: string }>> {
  const res = await createSpaceRuleImpl(spaceId, input)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Turn a rule on / off. Gated on canEditProfile (see the implementation). */
export async function setSpaceRuleEnabled(
  spaceId: string,
  slug: string,
  id: string,
  enabled: boolean,
): Promise<ActionResult> {
  const res = await setSpaceRuleEnabledImpl(spaceId, id, enabled)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Delete a rule. Gated on canEditProfile (see the implementation). */
export async function deleteSpaceRule(
  spaceId: string,
  slug: string,
  id: string,
): Promise<ActionResult> {
  const res = await deleteSpaceRuleImpl(spaceId, id)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

// ── Drip sequences ──────────────────────────────────────────────────────────────────────────────

/** Create an empty drip sequence. Gated on canEditProfile (see the implementation). */
export async function createSpaceSequence(
  spaceId: string,
  slug: string,
  input: { name: string; audience?: unknown; mode?: string; fromName?: string | null; dailyCap?: number | null },
): Promise<ActionResult<{ id: string }>> {
  const res = await createSpaceSequenceImpl(spaceId, input)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Change how a sequence sends: marketing or personal, From name, daily limit (LIVE-2930). Gated on
 *  canEditProfile (see the implementation). */
export async function updateSpaceSequenceSettings(
  spaceId: string,
  slug: string,
  id: string,
  input: { mode: string; fromName?: string | null; dailyCap?: number | null },
): Promise<ActionResult> {
  const res = await updateSpaceSequenceSettingsImpl(spaceId, id, input)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Add a pre-built template (welcome / onboarding / re-engage) as a new drip sequence, created OFF for
 *  review, plus its auto-enroll rule for a triggered template. Gated on canEditProfile (see the
 *  implementation). */
export async function instantiateAutomationTemplate(
  spaceId: string,
  slug: string,
  templateId: string,
): Promise<ActionResult<{ sequenceId: string }>> {
  const res = await instantiateAutomationTemplateImpl(spaceId, templateId)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** A new sequence started by one moment, off and empty (EMAIL-194, D6 "Draft it"). Gated (see the implementation). */
export async function createTriggeredSequence(spaceId: string, slug: string, trigger: string, name: string): Promise<ActionResult<{ sequenceId: string }>> {
  const res = await createTriggeredSequenceImpl(spaceId, trigger, name)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Append a step to a sequence. Gated on canEditProfile (see the implementation). */
export async function addSequenceStep(
  spaceId: string,
  slug: string,
  sequenceId: string,
  input: { subject: string; body: string; delayHours: number; replyInThread?: boolean },
): Promise<ActionResult<{ id: string }>> {
  const res = await addSequenceStepImpl(spaceId, sequenceId, input)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** EMAIL-167: add the "If they RSVP to anything" check at the end of a sequence. Gated on canEditProfile. */
export async function addSequenceCondition(
  spaceId: string,
  slug: string,
  sequenceId: string,
  skipTo: number | null,
): Promise<ActionResult<{ id: string }>> {
  const res = await addSequenceConditionImpl(spaceId, sequenceId, skipTo)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** EMAIL-167: where the check's yes jumps (a later email, or null for done). Gated on canEditProfile. */
export async function setSequenceConditionSkip(spaceId: string, slug: string, stepId: string, skipTo: number | null): Promise<ActionResult> {
  const res = await setSequenceConditionSkipImpl(spaceId, stepId, skipTo)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Edit a step's subject, body, wait and reply-in-thread (LIVE-2936). Gated on canEditProfile (see the
 *  implementation). */
export async function updateSequenceStep(
  spaceId: string,
  slug: string,
  stepId: string,
  input: { subject: string; body: string; delayHours: number; replyInThread?: boolean },
): Promise<ActionResult> {
  const res = await updateSequenceStepImpl(spaceId, stepId, input)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Send one personal step to the editor's own email, as a test (LIVE-2938). Gated on canEditProfile (see the
 *  implementation). Changes nothing, so nothing to revalidate. */
export async function sendSequenceStepTest(
  spaceId: string,
  stepId: string,
): Promise<ActionResult<{ to: string; emailOff: boolean }>> {
  return sendSequenceStepTestImpl(spaceId, stepId)
}

/** Load Daniel's founder sequences into the Frequency Space, paused (LIVE-2938). Gated on
 *  canEditProfile (see the implementation). */
export async function loadFounderSequences(spaceId: string, slug: string): Promise<ActionResult<{ added: number }>> {
  const res = await loadFounderSequencesImpl(spaceId)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Delete a step. Gated on canEditProfile (see the implementation). */
export async function deleteSequenceStep(
  spaceId: string,
  slug: string,
  stepId: string,
): Promise<ActionResult> {
  const res = await deleteSequenceStepImpl(spaceId, stepId)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Turn a sequence on / off. Gated on canEditProfile (see the implementation). */
export async function setSpaceSequenceEnabled(
  spaceId: string,
  slug: string,
  id: string,
  enabled: boolean,
): Promise<ActionResult> {
  const res = await setSpaceSequenceEnabledImpl(spaceId, id, enabled)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Delete a sequence (its steps cascade). Gated on canEditProfile (see the implementation). */
export async function deleteSpaceSequence(
  spaceId: string,
  slug: string,
  id: string,
): Promise<ActionResult> {
  const res = await deleteSpaceSequenceImpl(spaceId, id)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

export async function previewSequenceAudience(spaceId: string, sequenceId: string) {
  return previewSequenceAudienceImpl(spaceId, sequenceId)
}

/** START a sequence over its saved audience (the operator's manual RUNNER lever): enroll every matching
 *  contact at step one. Gated on canEditProfile AND the `crm.space.automation` entitlement (see the
 *  implementation, requireAutomationEditor). */
export async function startSequenceForAudience(
  spaceId: string,
  slug: string,
  sequenceId: string,
  revision: string,
): Promise<ActionResult<{ enrolled: number }>> {
  if (!revision || typeof revision !== 'string') return { error: 'Review this sequence before starting.' }
  const res = await startSequenceForAudienceImpl(spaceId, sequenceId, revision)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

// ── Enroll from Deals (LIVE-2937) ───────────────────────────────────────────────────────────────

/** The founder outreach review queue for a sequence. Reads only. Gated like Start (see the implementation). */
export async function loadDealEnrollQueue(
  spaceId: string,
  sequenceId: string,
  source: string | null,
): Promise<ActionResult<DealQueue>> {
  return dealEnrollQueueImpl(spaceId, sequenceId, source)
}

/** Enroll the approved Deals into a personal sequence. Nothing sends here. Gated like Start. */
export async function enrollDealsInSequence(
  spaceId: string,
  slug: string,
  sequenceId: string,
  approvals: DealEnrollApproval[],
): Promise<ActionResult<{ enrolled: number; leftOut: number }>> {
  const res = await enrollDealsInSequenceImpl(spaceId, sequenceId, approvals)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Vera's one line for a Deal, for the person to edit. Gated like Start. */
export async function writeDealLineWithVera(spaceId: string, dealId: string): Promise<ActionResult<{ line: string }>> {
  return dealLineWithVeraImpl(spaceId, dealId, veraDealLine)
}

// ── Held by the email check (LIVE-3052) ─────────────────────────────────────────────────────────

/** Save one person's fixed email for a held step; refused while it still fails the check. Gated like Start. */
export async function fixHeldDripEmail(
  spaceId: string,
  slug: string,
  enrollmentId: string,
  edit: { subject: string; body: string },
): Promise<ActionResult<{ fixed: true }>> {
  const res = await fixHeldDripEmailImpl(spaceId, enrollmentId, edit)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Stop one person's sequence instead of sending the held email. Gated like Start. */
export async function skipHeldDripEmail(spaceId: string, slug: string, enrollmentId: string): Promise<ActionResult<{ stopped: true }>> {
  const res = await skipHeldDripEmailImpl(spaceId, enrollmentId)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

// ── Ask me first (EMAIL-132) ────────────────────────────────────────────────────────────────────

/** Answer one email waiting for the owner's OK: send it, or let it pass by. Gated like Start. */
export async function answerDripApproval(
  spaceId: string,
  slug: string,
  enrollmentId: string,
  answer: 'send' | 'skip',
): Promise<ActionResult<{ answered: 'send' | 'skip' }>> {
  const res = await answerDripApprovalImpl(spaceId, enrollmentId, answer)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Take back a Send or Skip within its 10 seconds (EMAIL-142). Gated like the answer. */
export async function undoDripApproval(spaceId: string, slug: string, enrollmentId: string): Promise<ActionResult<{ undone: true }>> {
  const res = await undoDripApprovalImpl(spaceId, enrollmentId)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Turn Ask me first on or off for one sequence. Gated on canEditProfile. */
export async function setSpaceSequenceApproval(spaceId: string, slug: string, id: string, ask: boolean): Promise<ActionResult> {
  const res = await setSpaceSequenceApprovalImpl(spaceId, id, ask ? 'ask' : 'auto')
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** EMAIL-112: turn a paused outreach inbox back on from the Outreach inboxes panel. The inboxes are
 *  Frequency's own (the root Space has no owner), so only the house owner's seat may: a Janitor or Admin
 *  (isJanitor). Turning one on sends nothing by itself; the drip runner uses it on its next Gmail window. */
export async function resumeOutreachInbox(slug: string, mailboxId: string): Promise<ActionResult<{ resumed: true }>> {
  const [{ getCallerProfile }, { isJanitor }, { resumeOutreachMailbox }] = await Promise.all([
    import('@/lib/auth'),
    import('@/lib/core/roles'),
    import('@/lib/comms/outreach-mailboxes'),
  ])
  const caller = await getCallerProfile()
  if (!caller || !isJanitor(caller.webRole)) return { error: 'Only the owner can turn an outreach inbox back on.' }
  if (typeof mailboxId !== 'string' || !/^[0-9a-f-]{36}$/i.test(mailboxId)) return { error: 'That inbox was not found.' }
  const changed = await resumeOutreachMailbox(mailboxId)
  if (!changed) return { error: 'That inbox is already on, or could not be changed. Reload and try again.' }
  revalidateAutomation(slug)
  return { data: { resumed: true } }
}

// ── Autopilot (EMAIL-139) ─────────────────────────────────────────────────────────────────────────

/** Turn one Autopilot row on or off. Gated on canEditProfile (see the implementation). */
export async function setAutopilotRow(spaceId: string, slug: string, sequenceIds: string[], on: boolean): Promise<ActionResult> {
  const res = await setAutopilotRowImpl(spaceId, sequenceIds, on)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Add the Autopilot follow-ups this Space does not have yet. Gated on canEditProfile (see the implementation). */
export async function addAutopilot(spaceId: string, slug: string): Promise<ActionResult<{ added: number }>> {
  const res = await addAutopilotImpl(spaceId)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}

/** Let Autopilot send on its own, or go back to Ask me first. Gated on canEditProfile (see the implementation). */
export async function setAutopilotMode(spaceId: string, slug: string, mode: 'auto' | 'ask'): Promise<ActionResult> {
  const res = await setAutopilotModeImpl(spaceId, mode)
  if (!('error' in res)) revalidateAutomation(slug)
  return res
}
