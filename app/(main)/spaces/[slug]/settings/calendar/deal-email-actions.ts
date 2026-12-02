'use server'

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveStageManagerAccess } from '@/lib/crm/stages'
import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import { dealEmailSenderName, readDealEmailStart, recordDealEmailSent, spaceContactIdByEmail } from '@/lib/crm/deal-email'
import { veraDealEmail } from '@/lib/ai/deal-email'
import { CREATOR_CALL_PATH } from '@/lib/events/creator-call'
import { DEAL_EMAIL_TEMPLATES, claimLinkInNotes, dealTemplateById, hasUnfilledTemplate, fillDealTemplate, templateForDeal, type DealEmailTemplate } from '@/lib/crm/deal-email-templates'
import { midTan, notesHaveSomethingTrue } from '@/lib/crm/first-touch-check'
import { readLeadPage } from '@/lib/crm/lead-page'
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
/** The 12-minute launch, where a first note sends them to start hosting (LIVE-2980). */
const LAUNCH_PATH = '/launch-your-business'

/** The outreach notes are Frequency's own founder notes, so only the root Space starts from them. A first note has no
 *  booking link and no tracking (LIVE-2980); only the follow-up offers a time, and the listed event its claim link. */
async function fillFor(slug: string, me: string, t: DealEmailTemplate, name: string | null, notes: string | null) {
  const space = await getVisibleSpaceBySlug(slug, me)
  if (!space || space.type !== 'root') return null
  const senderName = await dealEmailSenderName(me)
  // Owner 2026-12-02: "I want the shortlink Frequency system". Every link is a /q short link; the tags that say it came
  // from a Deal email ride behind it, never in the words (LIVE-3014).
  const tag = `utm_source=deal_email&utm_medium=founder_email&utm_campaign=creator-beta-dec&utm_content=${encodeURIComponent(t.id)}`
  const short = (url: string | null, kind: string) =>
    url ? outreachShortLink(`${url}${url.includes('?') ? '&' : '?'}${tag}`, { title: `Deal email: ${t.id} ${kind}`, sourceTag: 'creator-beta-dec', createdBy: me }) : Promise.resolve(null)
  const [callLink, claimLink, startLink] = await Promise.all([
    short(t.firstTouch ? null : `${APP_URL}${CREATOR_CALL_PATH}`, 'walkthrough'),
    short(t.id === 'found_event' ? claimLinkInNotes(notes) : null, 'claim'),
    short(t.firstTouch && t.id !== 'found_event' ? `${APP_URL}${LAUNCH_PATH}` : null, 'start'),
  ])
  return { space, senderName, callLink, claimLink, startLink, filled: fillDealTemplate(t, { name, senderName, callLink, claimLink, startLink }) }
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
    suggested: root ? templateForDeal(start.facts.source, start.facts.stage, start.facts).id : null,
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
  const f = await fillFor(slug, g.me, t, start.name, start.facts.notes)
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
  // On Frequency's own deals Vera starts from the founder note for what kind of lead this is (LIVE-2980); another
  // Space's deal has no base note. Either way her draft passes the checks before anyone sees it, or it is held.
  const t = dealTemplateById(templateId) ?? templateForDeal(start.facts.source, start.facts.stage, start.facts)
  const f = space.type === 'root' ? await fillFor(slug, g.me, t, start.name, start.facts.notes) : null
  const website = await readLeadPage(start.facts.notes)
  if (t.firstTouch && !website && !notesHaveSomethingTrue(start.facts.notes)) {
    return fail('Nothing true to say about them yet. Add a line to the notes (what they run, where you met) and Vera will write it.')
  }
  const result = await veraDealEmail(
    {
      ...start.facts,
      senderName: f?.senderName ?? (await dealEmailSenderName(g.me)),
      spaceName: space.brandName ?? space.name,
      callLink: f?.callLink ?? null,
      template: f ? { ...f.filled, who: t.who, firstTouch: t.firstTouch } : null,
      website,
    },
    { profileId: g.me, spaceId: g.spaceId },
    {
      firstTouch: t.firstTouch,
      allowedLinks: [f?.claimLink, f?.callLink, f?.startLink].filter((l): l is string => !!l),
      knownText: `${start.facts.title}\n${start.facts.notes ?? ''}\n${website?.title ?? ''}\n${website?.text ?? ''}`,
      venue: t.id === 'venue',
    },
  )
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
  const sent = await startSpaceConversationAction(slug, { email: to, subject, body: midTan(String(input?.body ?? '')) })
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
