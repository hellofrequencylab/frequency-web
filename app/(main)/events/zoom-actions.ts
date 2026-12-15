'use server'

import { revalidatePath } from 'next/cache'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { makeEventZoomMeeting } from '@/lib/events/event-zoom'

// "Make a Zoom meeting" on the event settings rail (LIVE-3926). Same gate as every settings edit.

const REASONS = {
  missing: 'This event could not be found.',
  has_link: 'This event already has a join link. Clear it first to make a new meeting.',
  not_connected: 'Connect your Zoom first, in your Space settings under Bookings.',
  failed: 'Zoom did not make the meeting. Try again in a moment.',
} as const

export async function makeEventZoomMeetingAction(eventId: string, slug: string): Promise<ActionResult<{ joinUrl: string }>> {
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) return fail('Only the event’s hosts can do that.')
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in first.')
  const res = await makeEventZoomMeeting(eventId, profileId)
  if (!res.ok) return fail(REASONS[res.reason])
  revalidatePath(`/events/${slug}`)
  return ok({ joinUrl: res.joinUrl })
}
