'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveStageManagerAccess } from '@/lib/crm/stages'
import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import { readDealEmailStart, readStoredDealDraft, recordDealEmailSent, spaceContactIdByEmail } from '@/lib/crm/deal-email'
import { dealFill, writeDealDraft } from '@/lib/crm/deal-drafts'
import { DEAL_EMAIL_TEMPLATES, dealTemplateById, hasUnfilledTemplate, templateForDeal } from '@/lib/crm/deal-email-templates'
import { midTan } from '@/lib/crm/first-touch-check'
import { checkOutgoingEmail, emailCheckSummary } from '@/lib/email-studio/send-check'
import { startSpaceConversationAction } from '../../crm/conversations-actions'

// EMAIL THE PERSON ON A DEAL, FROM THE PROJECT DRAWER (owner ask 2026-12-02). Three steps, each gated the
// way the deal's own page is (resolveStageManagerAccess: manage this Space and use its `crm` function), and
// each reads the project and deal with this Space's id:
//   1. loadDealEmail: who it goes to (the deal's contact, else an address in the project notes), and the
//      note Vera already left waiting on the deal (LIVE-2778), when there is one.
//   2. draftDealEmailWithVera: Vera writes a note from what the deal holds and keeps it on the deal. Words
//      only, nothing sent.
//   3. sendDealEmail: the person's own Send, through the Space's one conversation path, which runs the
//      consent, suppression and mute gates; then the deal and project log it and the deal moves to Contacted.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DENIED = 'You do not have access to this deal.'
const NO_DEAL = 'This project has no deal yet.'
async function gate(slug: string, planId: string) {
  if (typeof slug !== 'string' || typeof planId !== 'string' || !UUID_RE.test(planId)) return null
  const auth = await resolveStageManagerAccess(slug)
  if (!auth) return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  return { spaceId: auth.spaceId, me: caller.id }
}

/** Who the drawer's composer addresses, the notes it can start from, and Vera's waiting note when the deal has one. */
export async function loadDealEmail(
  slug: string,
  planId: string,
): Promise<
  ActionResult<{
    email: string | null
    name: string | null
    templates: { id: string; label: string }[]
    suggested: string | null
    draft: { subject: string; body: string } | null
  }>
> {
  const g = await gate(slug, planId)
  if (!g) return fail(DENIED)
  const start = await readDealEmailStart(g.spaceId, planId)
  if (!start) return fail(NO_DEAL)
  const space = await getVisibleSpaceBySlug(slug, g.me)
  const root = space?.type === 'root'
  return ok({
    email: start.email,
    name: start.name,
    templates: root ? DEAL_EMAIL_TEMPLATES.map((t) => ({ id: t.id, label: t.label })) : [],
    suggested: root ? templateForDeal(start.facts.source, start.facts.stage, start.facts).id : null,
    draft: await readStoredDealDraft(g.spaceId, start.dealId),
  })
}

/** One outreach template, filled with this deal's name, the sender and the tagged links (LIVE-2840). Words only. */
export async function startDealEmailFromTemplate(slug: string, planId: string, templateId: string): Promise<ActionResult<{ subject: string; body: string }>> {
  const g = await gate(slug, planId)
  if (!g) return fail(DENIED)
  const start = await readDealEmailStart(g.spaceId, planId)
  if (!start) return fail(NO_DEAL)
  const t = dealTemplateById(templateId)
  if (!t) return fail('That template is gone. Pick another.')
  const space = await getVisibleSpaceBySlug(slug, g.me)
  const f = space ? await dealFill(space, g.me, t, start.name, start.facts.notes) : null
  if (!f) return fail('Templates are only on Frequency\'s own deals.')
  return ok(f.filled)
}

/** Vera's note for this deal, kept on the deal (LIVE-2778). The words land in the composer; a person edits and sends them. */
export async function draftDealEmailWithVera(slug: string, planId: string, templateId?: string | null): Promise<ActionResult<{ subject: string; body: string }>> {
  const g = await gate(slug, planId)
  if (!g) return fail(DENIED)
  const space = await getVisibleSpaceBySlug(slug, g.me)
  if (!space) return fail(DENIED)
  // On Frequency's own deals Vera starts from the founder note for what kind of lead this is (LIVE-2980); another
  // Space's deal has no base note. Either way her draft passes the checks before anyone sees it, or it is held.
  const result = await writeDealDraft({ spaceId: g.spaceId, planId, senderId: g.me, space, templateId })
  if (!result) return fail('Vera could not write this one right now. Write it yourself, or try again in a minute.')
  if ('held' in result) return fail(`Vera held this draft: ${result.held} Write it yourself, or add a true line to the notes and try again.`)
  return ok({ subject: result.draft.subject, body: result.draft.body })
}

/** Send the email the person wrote or approved, then log it on the deal and the project. */
export async function sendDealEmail(
  slug: string,
  planId: string,
  input: { email: string; subject: string; body: string },
): Promise<ActionResult<{ ref: string }>> {
  const g = await gate(slug, planId)
  if (!g) return fail(DENIED)
  const start = await readDealEmailStart(g.spaceId, planId)
  if (!start) return fail(NO_DEAL)
  const to = String(input?.email ?? '').trim().toLowerCase()
  const subject = String(input?.subject ?? '').trim()
  if (hasUnfilledTemplate(subject) || hasUnfilledTemplate(String(input?.body ?? ''))) {
    return fail('Swap the [Add one line about them] line for something true about them before sending.')
  }
  // LIVE-3052: THE EMAIL CHECK on the email as written. A greeting that is not their name, a merge field left in, a
  // label from the notes, or (on Frequency's own deals) a break from Daniel's voice refuses the send with the reasons;
  // the composer is where the person fixes it.
  const space = await getVisibleSpaceBySlug(slug, g.me)
  const body = midTan(String(input?.body ?? ''))
  const check = checkOutgoingEmail({ kind: 'outreach', oneToOne: true, subject, body, to, fullName: start.name, frequencyVoice: space?.type === 'root' })
  if (check.blocks.length > 0) return fail(`Fix this before it sends: ${emailCheckSummary(check)}`)
  const sent = await startSpaceConversationAction(slug, { email: to, subject, body })
  if (isError(sent)) return sent
  // The send found or made this Space's contact for the address; the deal links to it when it had none.
  await recordDealEmailSent({
    spaceId: g.spaceId,
    planId,
    dealId: start.dealId,
    actorProfileId: g.me,
    contactId: start.contactId ?? (await spaceContactIdByEmail(g.spaceId, to)),
    to,
    subject: subject.slice(0, 200),
  })
  revalidatePath(`/spaces/${slug}/settings/plans`)
  revalidatePath(`/spaces/${slug}/crm`)
  return ok(sent.data)
}
