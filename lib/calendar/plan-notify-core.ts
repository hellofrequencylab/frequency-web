// THE WORDS A SHARED PLAN SENDS (PROG-CAL7 Together, LIVE-545), the pure half. Three moments
// reach the other team through their own preferences: a share offered or answered, a comment on
// the Plan or a to-do, a to-do handed over. Nothing here does IO; lib/calendar/plan-notify.ts
// resolves who and routes. Camp counselor: plain, who and what, no exclamation, no long dash.

import { plainText } from '@/lib/mentions/references'

export type PlanShareMoment = 'requested' | 'accepted' | 'declined'

interface PlanMomentCopy {
  title: string
  body: string
}

/** A share offered or answered, as the other Space's approvers read it. */
export function planShareCopy(moment: PlanShareMoment, otherSpaceName: string, planTitle: string): PlanMomentCopy {
  switch (moment) {
    case 'requested':
      return { title: `${otherSpaceName} wants to work a Plan with you`, body: `"${planTitle}". Say yes or no from your calendar settings.` }
    case 'accepted':
      return { title: `${otherSpaceName} said yes`, body: `You are working "${planTitle}" together now.` }
    case 'declined':
      return { title: `${otherSpaceName} passed`, body: `Not "${planTitle}", not this time. You can offer it again later.` }
  }
}

/** A comment on the Plan or under one of its to-dos, as the other team reads it. */
export function planCommentCopy(authorName: string, planTitle: string, onTodo: string | null, body: string): PlanMomentCopy {
  const where = onTodo ? `on "${onTodo}" in "${planTitle}"` : `on "${planTitle}"`
  return { title: `${authorName} ${where}`, body: excerpt(body) }
}

/** The recipient was tagged with @ in a comment on the Plan or one of its to-dos (LIVE-2524). */
export function planMentionCopy(authorName: string, planTitle: string, onTodo: string | null, body: string): PlanMomentCopy {
  const where = onTodo ? `on "${onTodo}" in "${planTitle}"` : `on "${planTitle}"`
  return { title: `${authorName} mentioned you ${where}`, body: excerpt(body) }
}

/** A to-do handed to the recipient. */
export function planAssignCopy(actorName: string, todoTitle: string, planTitle: string): PlanMomentCopy {
  return { title: `${actorName} handed you a to-do`, body: `"${todoTitle}" on "${planTitle}".` }
}

/** The recipient was put on a project as a collaborator (SCAN-1416). */
export function planMemberCopy(actorName: string, planTitle: string): PlanMomentCopy {
  return { title: `${actorName} added you to a project`, body: `"${planTitle}". Open it to see the to-dos and notes.` }
}

/** The recipient was made the owner of a project (SCAN-1416). */
export function planOwnerCopy(actorName: string, planTitle: string): PlanMomentCopy {
  return { title: `${actorName} made you the owner of a project`, body: `"${planTitle}" is yours to run now.` }
}

/** The recipient was tagged with @ in a project's own notes (SCAN-1416). */
export function planNotesMentionCopy(authorName: string, planTitle: string, notes: string): PlanMomentCopy {
  return { title: `${authorName} mentioned you in the notes on "${planTitle}"`, body: excerpt(notes) }
}

/** The people tagged in the new text who were not tagged in the old: a save that leaves a tag where it
 *  was tells nobody twice. */
export function newlyMentioned(before: readonly string[], after: readonly string[]): string[] {
  const had = new Set(before)
  return [...new Set(after)].filter((id) => !had.has(id))
}

/** The first line of a comment, short enough for a lock screen. */
export function excerpt(body: string, max = 120): string {
  // A tag reads as "@Sam" on a lock screen, never as its stored token (LIVE-2524).
  const line = plainText(body).replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

/** Everyone but the person who did the thing, once each. The actor never hears about their own act. */
export function recipientsWithoutActor(profileIds: readonly string[], actorProfileId: string): string[] {
  return [...new Set(profileIds.filter((id) => id && id !== actorProfileId))]
}

/**
 * WHERE A PROJECT NOTICE OPENS (SCAN-1416): the project itself, never a page to hunt on. The team that
 * runs the project opens its drawer on their Projects page; a team it is shared with opens the same
 * drawer from their calendar, where shared projects live.
 */
export function planDrawerPath(slug: string, planId: string, runsIt: boolean): string {
  return runsIt ? `/spaces/${slug}/settings/plans?plan=${planId}` : `/spaces/${slug}/settings/calendar?plan=${planId}`
}

/** The site-relative path a recipient opens: their own Space's calendar settings. */
export function calendarSettingsPath(slug: string): string {
  return `/spaces/${slug}/settings/calendar`
}
