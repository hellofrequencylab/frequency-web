'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveStageManagerAccess } from '@/lib/crm/stages'
import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import { dealEmailSenderName, readDealEmailStart, recordDealEmailSent, spaceContactIdByEmail } from '@/lib/crm/deal-email'
import { veraDealEmail } from '@/lib/ai/deal-email'
import { CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { startSpaceConversationAction } from '../../crm/conversations-actions'

// EMAIL THE PERSON ON A DEAL, FROM THE PROJECT DRAWER (owner ask 2026-12-02). Three steps, each gated the
// way the deal's own page is (resolveStageManagerAccess: manage this Space and use its `crm` function), and
// each reads the project and deal with this Space's id:
//   1. loadDealEmail: who it goes to (the deal's contact, else an address in the project notes).
//   2. draftDealEmailWithVera: Vera writes a first note from what the deal holds. Words only, nothing sent.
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

/** Who the drawer's composer addresses, before anything is written. */
export async function loadDealEmail(slug: string, planId: string): Promise<ActionResult<{ email: string | null; name: string | null }>> {
  const g = await gate(slug, planId)
  if (!g) return fail(DENIED)
  const start = await readDealEmailStart(g.spaceId, planId)
  if (!start) return fail(NO_DEAL)
  return ok({ email: start.email, name: start.name })
}

/** Vera's first note for this deal. The words land in the composer; a person edits and sends them. */
export async function draftDealEmailWithVera(slug: string, planId: string): Promise<ActionResult<{ subject: string; body: string }>> {
  const g = await gate(slug, planId)
  if (!g) return fail(DENIED)
  const start = await readDealEmailStart(g.spaceId, planId)
  if (!start) return fail(NO_DEAL)
  const space = await getVisibleSpaceBySlug(slug, g.me)
  if (!space) return fail(DENIED)
  const draft = await veraDealEmail(
    {
      ...start.facts,
      senderName: await dealEmailSenderName(g.me),
      spaceName: space.brandName ?? space.name,
      // The 15-minute call link is Frequency's own (the root Space); another Space asks for a time instead.
      callLink: space.type === 'root' ? CREATOR_CALL_URL : null,
    },
    { profileId: g.me, spaceId: g.spaceId },
  )
  if (!draft) return fail('Vera could not write this one right now. Write it yourself, or try again in a minute.')
  return ok(draft)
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
  const sent = await startSpaceConversationAction(slug, { email: to, subject, body: String(input?.body ?? '') })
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
