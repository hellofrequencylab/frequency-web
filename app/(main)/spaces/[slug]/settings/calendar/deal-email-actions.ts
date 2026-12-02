'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveStageManagerAccess } from '@/lib/crm/stages'
import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import { dealEmailSenderName, readDealEmailStart, recordDealEmailSent, spaceContactIdByEmail } from '@/lib/crm/deal-email'
import { veraDealEmail } from '@/lib/ai/deal-email'
import { CREATOR_CALL_PATH } from '@/lib/events/creator-call'
import { DEAL_EMAIL_TEMPLATES, dealTemplateById, hasUnfilledTemplate, fillDealTemplate, outreachLinks, templateForDeal, type DealEmailTemplate } from '@/lib/crm/deal-email-templates'
import { outreachShortLink } from '@/lib/crm/outreach-short-link'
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
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

/** The outreach templates are Frequency's own Creator Beta invites, so only the root Space starts from them. */
async function fillFor(slug: string, me: string, t: DealEmailTemplate, name: string | null) {
  const space = await getVisibleSpaceBySlug(slug, me)
  if (!space || space.type !== 'root') return null
  const senderName = await dealEmailSenderName(me)
  // Owner 2026-12-02: "I want the shortlink Frequency system". The tags ride behind a /q short link, never in the words.
  const tagged = outreachLinks(APP_URL, CREATOR_CALL_PATH, t.id)
  const short = (url: string, kind: string) => outreachShortLink(url, { title: `Deal email: ${t.id} ${kind}`, sourceTag: 'creator-beta-dec', createdBy: me })
  const [callLink, startLink] = await Promise.all([short(tagged.callLink, 'walkthrough'), short(tagged.startLink, 'start')])
  const links = { callLink, startLink }
  return { space, senderName, links, filled: fillDealTemplate(t, { name, senderName, callLink, startLink }) }
}

async function gate(slug: string, planId: string) {
  if (typeof slug !== 'string' || typeof planId !== 'string' || !UUID_RE.test(planId)) return null
  const auth = await resolveStageManagerAccess(slug)
  if (!auth) return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  return { spaceId: auth.spaceId, me: caller.id }
}

/** Who the drawer's composer addresses, before anything is written. */
export async function loadDealEmail(
  slug: string,
  planId: string,
): Promise<ActionResult<{ email: string | null; name: string | null; templates: { id: string; label: string }[]; suggested: string | null }>> {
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
    suggested: root ? templateForDeal(start.facts.source, start.facts.stage).id : null,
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
  const f = await fillFor(slug, g.me, t, start.name)
  if (!f) return fail('Templates are only on Frequency\'s own deals.')
  return ok(f.filled)
}

/** Vera's first note for this deal. The words land in the composer; a person edits and sends them. */
export async function draftDealEmailWithVera(slug: string, planId: string, templateId?: string | null): Promise<ActionResult<{ subject: string; body: string }>> {
  const g = await gate(slug, planId)
  if (!g) return fail(DENIED)
  const start = await readDealEmailStart(g.spaceId, planId)
  if (!start) return fail(NO_DEAL)
  const space = await getVisibleSpaceBySlug(slug, g.me)
  if (!space) return fail(DENIED)
  // On Frequency's own deals Vera starts from the outreach template for how we found them (LIVE-2840) and
  // the tagged call link; another Space's deal has no template and asks for a time instead.
  const t = dealTemplateById(templateId) ?? templateForDeal(start.facts.source, start.facts.stage)
  const f = space.type === 'root' ? await fillFor(slug, g.me, t, start.name) : null
  const draft = await veraDealEmail(
    {
      ...start.facts,
      senderName: f?.senderName ?? (await dealEmailSenderName(g.me)),
      spaceName: space.brandName ?? space.name,
      callLink: f?.links.callLink ?? null,
      template: f?.filled ?? null,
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
  if (hasUnfilledTemplate(subject) || hasUnfilledTemplate(String(input?.body ?? ''))) {
    return fail('Swap the [Add one line about them] line for something true about them before sending.')
  }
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
