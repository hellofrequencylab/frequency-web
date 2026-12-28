'use server'

// THE EMAIL EDITOR'S OWN ACTIONS (EMAIL-192, canvas D3 / D4 / P3 / P4). Starting an email and listing the events a
// live Event block can show. Words are saved through the one draft save (saveSpaceEmailDraft), tests through the
// one test send and checks through checkSpaceEmailDraft, so every server gate stays where it was. Nothing sends.
// EMAIL-193 adds Review's reads: which lists the Space can email, who the picked one reaches, and changing it.

import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { createSpaceEmailDraft, saveSpaceEmailDraft } from '@/lib/spaces/email-drafts'
import { asEmailStart, emailStartDraft } from '@/lib/spaces/email-starts'
import { listSpaceEventSnapshots, type EventCardSnapshot } from '@/lib/email-studio/data-blocks'
import { blocksFromText, editorDoc } from '@/lib/spaces/email-editor-core'
import { sendSpaceEmailDraft, sendSpaceEmailDraftAsConversations, setSpaceEmailAudience } from '@/lib/spaces/email-drafts'
import { cancelScheduledSpaceCampaign, scheduleSpaceCampaign } from '@/lib/spaces/campaigns-actions'
import { revalidatePath } from 'next/cache'
import { followUpSpaceCampaign, loadEditableSpaceCampaign } from '@/lib/spaces/campaigns'
import { listAudienceTags, resolveAudience } from '@/lib/spaces/audiences'
import { listSpaceSegments } from '@/lib/spaces/segments'
import { loadSpaceBroadcastSegments } from '@/lib/spaces/broadcast-audience'
import { readAudienceEligibility } from '@/lib/spaces/audience-readiness'
import { unavailableAudienceEligibility, type AudienceEligibilitySummary } from '@/lib/spaces/audience-eligibility'
import { audienceFilterForKey, buildAudienceEntries } from '@/lib/spaces/email-audiences-core'
import { filterKey, followUpLabel, pickedLabel } from '@/lib/spaces/email-review-core'
import { isPlatformSpace, loadPlatformReview, pickPlatformList, platformApproval } from '@/lib/spaces/platform-email'
import { listEmailApprovers, markCampaignAwaitingApproval } from '@/lib/spaces/campaigns'
import { writerGate } from '@/lib/outbound/guard'
import { routeNotification } from '@/lib/notifications/router'
import { log, briefError } from '@/lib/log'
import { getProfileSummaries } from '@/lib/connections/matching'
import { readCampaignSegment } from '@/lib/spaces/campaigns'
import { scheduleCampaignAction, sendNowAction } from '@/app/(main)/admin/email-studio/send-actions'

async function canWrite(spaceId: string) {
  const profileId = await getMyProfileId()
  const space = profileId ? await getSpaceById(spaceId) : null
  if (!space) return null
  const caps = await getSpaceCapabilities(space, profileId)
  return caps.canEditProfile ? space : null
}

/** A new email for the editor: blank (the starter heading, text and button) or from one of Home's starts. */
export async function startSpaceEmail(spaceId: string, startRaw?: string | null): Promise<ActionResult<{ id: string }>> {
  const space = await canWrite(spaceId)
  if (!space) return fail('You cannot write emails for this Space.')
  const created = await createSpaceEmailDraft(spaceId)
  if ('error' in created) return created
  const start = asEmailStart(startRaw)
  if (start && start !== 'blank') {
    const first = emailStartDraft(start, space.brandName ?? space.name)
    const blocks = blocksFromText(first.body)
    const saved = await saveSpaceEmailDraft(spaceId, created.data.id, {
      subject: first.subject,
      ...(blocks.length ? { layout: editorDoc([{ nid: 'n0heading00', type: 'heading', content: { text: first.subject } }, ...blocks]) } : {}),
    })
    if (saved.error) return fail(saved.error)
  }
  return ok({ id: created.data.id })
}

export type EditorEvent = EventCardSnapshot & { id: string }

/** The Space's next events, for the Event block's "Which event". Editor gated; empty when it cannot be read. */
export async function listEditorEvents(spaceId: string): Promise<EditorEvent[]> {
  const space = await canWrite(spaceId)
  if (!space) return []
  return listSpaceEventSnapshots(space.id, 12)
}

interface ReviewList {
  key: string
  label: string
}

export interface EmailReview {
  lists: ReviewList[]
  /** The picked list's key, or null when the stored audience is not one this Space lists any more. */
  key: string | null
  label: string
  summary: AudienceEligibilitySummary
  /** The Space's zone, for "Tomorrow, 8:00 AM" and a picked time. */
  timeZone: string | null
  /** EMAIL-218 (D5d / P6d): set when the writer of a Frequency email cannot approve it: who they ask, and whether
   *  they already did. Review then asks instead of sending. */
  approval?: { approvers: string; asked: boolean } | null
}

async function reviewLists(spaceId: string): Promise<ReviewList[]> {
  const [memberSegments, saved, tags] = await Promise.all([
    loadSpaceBroadcastSegments(spaceId).catch(() => []),
    listSpaceSegments(spaceId).catch(() => []),
    listAudienceTags(spaceId).catch(() => []),
  ])
  return buildAudienceEntries({
    memberSegments: memberSegments.map((m) => ({ key: m.key, label: m.label })),
    saved: saved.map((x) => ({ id: x.id, name: x.name })),
    tags,
  }).map((e) => ({ key: e.key, label: e.key === 'all' ? 'Subscribed members' : e.label }))
}

/** Review's read (D5 / P6): every list the Space can email, the picked one, and who it reaches today. Editor gated;
 *  the count is the send's own eligibility read, so it already leaves out unsubscribed, bounced and spam-marked
 *  people and anyone on the do not contact list. Null when the email cannot be read or changed. */
export async function loadSpaceEmailReview(spaceId: string, id: string): Promise<EmailReview | null> {
  const space = await canWrite(spaceId)
  if (!space) return null
  const email = await loadEditableSpaceCampaign(spaceId, id)
  if (!email) return null
  // EMAIL-200: Frequency's own emails (the root Space) read their platform list, never a Space list.
  if (await isPlatformSpace(space.id)) {
    const [review, approval] = await Promise.all([loadPlatformReview(space.id, id), platformApproval(space.id, id)])
    return { ...review, timeZone: space.timeZone ?? null, approval }
  }
  const lists = await reviewLists(space.id)
  const key = filterKey(email.filter)
  const hit = lists.find((l) => l.key === key) ?? null
  const summary = await readAudienceEligibility(space.id, email.filter ?? {}, 'marketing').catch(() => unavailableAudienceEligibility())
  // LIVE-4960: a message to people picked in the CRM names them as that, never as a list.
  const picked = email.filter?.followUp ? followUpLabel(email.filter.followUp) : Array.isArray(email.filter?.contacts) ? pickedLabel(email.filter.contacts.length) : null
  return { lists, key: hit?.key ?? null, label: picked ?? hit?.label ?? 'A list this Space no longer has', summary, timeZone: space.timeZone ?? null }
}

/** Change who an email goes to (D5 "Change"): one of the Space's own lists, stored on the draft, then counted. */
export async function pickSpaceEmailAudience(spaceId: string, id: string, key: string): Promise<ActionResult<{ summary: AudienceEligibilitySummary }>> {
  const space = await canWrite(spaceId)
  if (!space) return fail('You cannot write emails for this Space.')
  if (await isPlatformSpace(space.id)) return pickPlatformList(space.id, id, key)
  const lists = await reviewLists(space.id)
  const filter = lists.some((l) => l.key === key) ? audienceFilterForKey(key) : null
  if (!filter) return fail('That list is not one of this Space\'s.')
  const set = await setSpaceEmailAudience(space.id, id, filter)
  if ('error' in set) return set
  return ok({ summary: await readAudienceEligibility(space.id, filter, 'marketing').catch(() => unavailableAudienceEligibility()) })
}

/** Send now (D5 "Send now, to 214 people"), after the browser's 10 second undo has run out. Always to the list
 *  stored on the draft, the one Review showed, never a wider one; every gate is sendSpaceEmailDraft's. */
export async function sendSpaceEmailNow(spaceId: string, slug: string, id: string): Promise<ActionResult<{ recipientCount: number; notReached?: number }>> {
  const email = await loadEditableSpaceCampaign(spaceId, id)
  if (!email) return fail('This email can no longer be sent from here.')
  // EMAIL-200: a Frequency email sends the platform way (approver gate, approval lock, email check, audit), to its
  // stored platform list. The Space seam would read audience_filter and reach different people.
  if (await isPlatformSpace(spaceId)) {
    const sent = await sendNowAction(id)
    revalidatePath(`/spaces/${slug}/email`, 'layout')
    return 'error' in sent ? sent : ok({ recipientCount: sent.data.recipientCount })
  }
  // LIVE-4960: a message to people picked in the CRM goes the 1:1 way the old member composer sent it (a reply-able
  // conversation per person, the Space's email switch, plan, role and daily cap, the 1:1 consent stack), to
  // exactly the contacts stored on the draft.
  if (Array.isArray(email.filter?.contacts)) {
    const people = await resolveAudience(spaceId, { contacts: email.filter.contacts })
    if (people.length === 0) return fail('The person you picked has no email address in this Space.')
    const sent = await sendSpaceEmailDraftAsConversations(spaceId, id, people.map((p) => ({ contactId: p.contactId, email: p.email })))
    revalidatePath(`/spaces/${slug}/email`, 'layout')
    return 'error' in sent ? sent : ok({ recipientCount: sent.data.recipientCount })
  }
  const res = await sendSpaceEmailDraft(spaceId, id, email.filter ?? {})
  revalidatePath(`/spaces/${slug}/email`, 'layout')
  return res
}

/** Schedule (D5 "Schedule for tomorrow 8:00 AM"): the stored list, at the picked instant. The cron sends it with
 *  every gate, designed or plain. A time in the past is refused by scheduleSpaceCampaign. */
export async function scheduleSpaceEmail(spaceId: string, slug: string, id: string, iso: string): Promise<ActionResult> {
  const email = await loadEditableSpaceCampaign(spaceId, id)
  if (!email) return fail('This email can no longer be scheduled from here.')
  // EMAIL-200: the platform schedule (approver gate, email check, personal-list rule); the cron's global path sends it.
  if (await isPlatformSpace(spaceId)) {
    const segment = await readCampaignSegment(spaceId, id)
    if (!segment) return fail('Pick who gets this email first.')
    const scheduled = await scheduleCampaignAction(id, { segment, scheduledAt: iso })
    revalidatePath(`/spaces/${slug}/email`, 'layout')
    return 'error' in scheduled ? scheduled : ok()
  }
  // LIVE-4960: a message to people you picked sends now, the 1:1 way; the schedule cron only sends lists.
  if (Array.isArray(email.filter?.contacts)) return fail('A message to people you picked sends now. Use Send now, or pick a list to schedule it.')
  const res = await scheduleSpaceCampaign(spaceId, slug, id, iso, email.filter ?? {})
  revalidatePath(`/spaces/${slug}/email`, 'layout')
  return res
}

/** Undo a schedule from the toast: back to a draft with no time. */
export async function unscheduleSpaceEmail(spaceId: string, slug: string, id: string): Promise<ActionResult> {
  const res = await cancelScheduledSpaceCampaign(spaceId, slug, id)
  revalidatePath(`/spaces/${slug}/email`, 'layout')
  return res
}

/** EMAIL-218 (D5d / P6d "Ask Emily to approve"): a writer who cannot approve a Frequency email hands it to the people
 *  who can. It goes to ready on the approval spine (ready never sends; an edit takes it back to draft), and each
 *  approver gets a note that opens Email. Nothing sends until one of them sends it. Root Space only. */
export async function requestSpaceEmailApproval(spaceId: string, slug: string, id: string, when: string | null): Promise<ActionResult> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)
  const email = await loadEditableSpaceCampaign(spaceId, id)
  if (!email) return fail('This email can no longer be changed from here.')
  if (!(await isPlatformSpace(spaceId))) return fail('Emails in this Space send without an approval step.')
  if (!(await markCampaignAwaitingApproval(spaceId, id))) return fail('Could not ask for approval. Try again.')
  const subject = email.subject?.trim() || 'An email'
  const [people, names] = await Promise.all([listEmailApprovers(), getProfileSummaries([gate.profileId]).catch(() => new Map())])
  const approvers = people.filter((a) => a.id !== gate.profileId)
  const who = names.get(gate.profileId)?.displayName?.trim() || 'Someone on your team'
  for (const a of approvers) {
    try {
      await routeNotification('space.notice', { profileId: a.id, subject: { subjectType: 'space', subjectId: spaceId } }, {
        type: 'space_email_approval', actorId: gate.profileId, who,
        title: 'An email is waiting for your OK',
        body: `asked you to approve "${subject}"${when ? ` for ${when}` : ''}`,
        url: `/spaces/${slug}/email/write/${id}`, tag: `space-email-approval:${id}`,
        referenceType: 'space_email_approvals', referenceId: spaceId,
      })
    } catch (err) {
      log.warn('spaces.email_approval.notice_failed', { id, error: briefError(err) })
    }
  }
  revalidatePath(`/spaces/${slug}/email`, 'layout')
  return ok()
}

/** EMAIL-221 (D8c "Email these 38 people", D8d / P8e "Make the draft"): a new draft aimed at one sent email's own
 *  people (who did not click it, or who clicked one link). Not for Frequency's own emails: those send to platform
 *  lists, never a Space audience, so a follow-up there would reach the wrong people. Nothing sends from here. */
export async function followUpSpaceEmail(
  spaceId: string,
  slug: string,
  sourceId: string,
  input: { who: 'quiet' | 'clicked'; link: string | null; subject: string; copy: boolean },
): Promise<ActionResult<{ id: string }>> {
  if (await isPlatformSpace(spaceId)) return fail('Frequency emails pick a list in Review. Duplicate it instead.')
  const res = await followUpSpaceCampaign(spaceId, sourceId, input)
  if (!('error' in res)) revalidatePath(`/spaces/${slug}/email`, 'layout')
  return res
}

/** EMAIL-218 (D5d / P6d "Ask Emily to approve"): a writer who cannot approve a Frequency email hands it to the people
 *  who can. It goes to ready on the approval spine (ready never sends; an edit takes it back to draft), and each
 *  approver gets a note that opens Email. Nothing sends until one of them sends it. Root Space only. */
export async function requestSpaceEmailApproval(spaceId: string, slug: string, id: string, when: string | null): Promise<ActionResult> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)
  const email = await loadEditableSpaceCampaign(spaceId, id)
  if (!email) return fail('This email can no longer be changed from here.')
  if (!(await isPlatformSpace(spaceId))) return fail('Emails in this Space send without an approval step.')
  if (!(await markCampaignAwaitingApproval(spaceId, id))) return fail('Could not ask for approval. Try again.')
  const subject = email.subject?.trim() || 'An email'
  const [people, names] = await Promise.all([listEmailApprovers(), getProfileSummaries([gate.profileId]).catch(() => new Map())])
  const approvers = people.filter((a) => a.id !== gate.profileId)
  const who = names.get(gate.profileId)?.displayName?.trim() || 'Someone on your team'
  for (const a of approvers) {
    try {
      await routeNotification('space.notice', { profileId: a.id, subject: { subjectType: 'space', subjectId: spaceId } }, {
        type: 'space_email_approval', actorId: gate.profileId, who,
        title: 'An email is waiting for your OK',
        body: `asked you to approve "${subject}"${when ? ` for ${when}` : ''}`,
        url: `/spaces/${slug}/email/write/${id}`, tag: `space-email-approval:${id}`,
        referenceType: 'space_email_approvals', referenceId: spaceId,
      })
    } catch (err) {
      log.warn('spaces.email_approval.notice_failed', { id, error: briefError(err) })
    }
  }
  revalidatePath(`/spaces/${slug}/email`, 'layout')
  return ok()
}
