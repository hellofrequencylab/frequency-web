'use server'

import { fail, isError, ok, type ActionResult } from '@/lib/action-result'
import { getMyProfileId } from '@/lib/auth'
import { answerFromRow, type EventAnswer } from '@/lib/events/event-answer'
import { createClient } from '@/lib/supabase/server'
import { setRsvpStatus } from './actions'

/** Save the viewer's answer through `setRsvpStatus` (every gate decides there), then say what was
 *  recorded: a full event gives a waitlist place, an approval event a request. Reads only the
 *  caller's own row. */
export async function answerEvent(
  eventId: string,
  intent: 'going' | 'maybe' | 'not_going',
  slug: string,
): Promise<ActionResult<EventAnswer>> {
  const res = await setRsvpStatus(eventId, intent, { slug })
  if (!res) return fail('Sign in to answer.')
  if (isError(res)) return res
  if (intent !== 'going') return ok<EventAnswer>(intent)
  const me = await getMyProfileId()
  if (!me) return fail('Sign in to answer.')
  const { data, error } = await (await createClient())
    .from('event_rsvps')
    .select('status, approval_status')
    .eq('event_id', eventId)
    .eq('profile_id', me)
    .maybeSingle()
  const answer = answerFromRow(data)
  if (error || !answer) return fail('Your answer was sent, but we could not read it back. Open the event to check.')
  return ok(answer)
}
