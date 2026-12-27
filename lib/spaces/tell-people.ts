import 'server-only'

// TELL YOUR PEOPLE, THE PLAN (EMAIL-144, design screen S3). What the "Your event is live" sheet opens with: how many
// people the Space may email (the same consent-filtered audience a campaign sends to, so unsubscribed, bounced,
// spam-marked and do-not-contact people are never counted), when the email would go, and a first draft.
//
// authz-delegated: the event page calls this only for a viewer who can manage the event (event.editSettings) on an
// event its host Space hosts; the sheet's writes go through the campaign and wall actions, which gate on the Space.

import { audienceCount } from '@/lib/spaces/audiences'
import { getSpaceById } from '@/lib/spaces/store'
import { tellPeopleButtonWhen, tellPeopleDraft, tellPeopleSendAt, tellPeopleSendLabel, type TellPeoplePlan } from '@/lib/spaces/tell-people-rules'


export async function loadTellPeople(input: {
  spaceId: string
  eventId: string
  title: string
  when: string
  place: string | null
  url: string
  startsAt: Date
  eventTimeZone: string | null
}): Promise<TellPeoplePlan | null> {
  try {
    const space = await getSpaceById(input.spaceId)
    if (!space) return null
    const now = new Date()
    const tz = space.timeZone ?? input.eventTimeZone
    const at = tellPeopleSendAt(now, input.startsAt, tz)
    if (!at) return null
    const count = await audienceCount(input.spaceId, {})
    const draft = tellPeopleDraft({ title: input.title, when: input.when, place: input.place, url: input.url, seatsLeft: null })
    return {
      spaceId: input.spaceId,
      spaceSlug: space.slug,
      eventId: input.eventId,
      url: input.url,
      count,
      sendAt: at.toISOString(),
      sendLabel: tellPeopleSendLabel(at, now, tz),
      buttonWhen: tellPeopleButtonWhen(at, now, tz),
      subject: draft.subject,
      body: draft.body,
    }
  } catch {
    return null
  }
}
