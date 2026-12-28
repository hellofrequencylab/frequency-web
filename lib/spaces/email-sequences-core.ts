// SEQUENCES, THE PURE HALF (EMAIL-194, canvas D6 / P7). The status pill, the line under a sequence's name, the
// moments a new sequence can start on, and the Sends as note. No IO, so it is unit-tested.

import type { SpaceAutomationTrigger } from '@/lib/spaces/automation-types'
import type { FlowItem } from '@/lib/spaces/sequence-flow'

export type SequenceStatus = 'on' | 'paused' | 'draft'

export const SEQUENCE_STATUS_WORD: Record<SequenceStatus, string> = { on: 'On', paused: 'Paused', draft: 'Draft' }

/** On when it runs; Paused when it is off but has had people; Draft when it never has. Pure. */
export function sequenceStatus(enabled: boolean, inIt: number, everEnrolled: number): SequenceStatus {
  if (enabled) return 'on'
  return inIt > 0 || everEnrolled > 0 ? 'paused' : 'draft'
}

/** The line under a sequence's name in the list: what starts it, and Personal when it sends as a person. Pure. */
export function startsWords(flow: readonly FlowItem[], mode: 'marketing' | 'personal'): string {
  const first = flow[0]
  const label = first && first.kind === 'trigger' ? first.label : 'Started by you'
  return mode === 'personal' ? `${label}, sent as Personal` : label
}

/** "4 emails, 12 people in it" (D6 header), "12 people waiting where they are" when paused. Pure. */
export function sequenceSubline(emails: number, inIt: number, status: SequenceStatus): string {
  const e = `${emails} ${emails === 1 ? 'email' : 'emails'}`
  if (status === 'paused') return `${e}, ${inIt} ${inIt === 1 ? 'person' : 'people'} waiting where they are`
  return `${e}, ${inIt} ${inIt === 1 ? 'person' : 'people'} in it`
}

/** The moments a new sequence can start on (D6 "New and empty"), the ones the Space's automation can hear today. */
export const START_CHOICES: { trigger: SpaceAutomationTrigger; title: string; about: string; name: string }[] = [
  { trigger: 'member.joined', title: 'Someone joins', about: 'A membership of your Space', name: 'New member welcome' },
  { trigger: 'rsvp.created', title: 'Someone RSVPs', about: 'To any event you host', name: 'After someone RSVPs' },
  { trigger: 'contact.created', title: 'A new lead comes in', about: 'From a form or a sign-up page', name: 'New lead follow-up' },
  { trigger: 'booking.created', title: 'Someone books', about: 'A time with you', name: 'After a booking' },
  { trigger: 'space.followed', title: 'Someone follows', about: 'Your Space', name: 'New follower welcome' },
]

/** The note under Sends as (D6). Pure. */
export function sendsAsNote(mode: 'marketing' | 'personal', from: string, brand: string, dailyCap: number | null): string {
  return mode === 'personal'
    ? `One at a time from ${from}, through Conversations, up to ${dailyCap ?? 25} a day. Replies land in your inbox.`
    : `From ${brand}, with your look and the unsubscribe footer. Goes out as soon as each person reaches this step.`
}

/** The line under an email in the flow (D6): how it goes out, and what it brought once it has. Pure. */
export function stepLine(mode: 'marketing' | 'personal', from: string, clicked: number | null): string {
  const how = mode === 'personal' ? `Plain look, from ${from}` : 'With your theme'
  return clicked && clicked > 0 ? `${how}. ${clicked} clicked` : how
}
