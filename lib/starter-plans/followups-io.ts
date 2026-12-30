import 'server-only'
// THE STARTER PLAN FOLLOW-UPS (owner 2026-12-30: "Build them, off until Jan 5"). Three short notes after someone emails
// themselves a plan. They are an ordinary drip sequence in the Frequency root Space, named FOLLOWUP_SEQUENCE, so the
// owner reads, edits and switches them on in Automations like every other sequence: while it is switched off (or
// missing) enrollContactInSequence enrolls nobody, so nothing waits in a queue for the switch. The plan rides in as
// merge fields ({{plan_name}}, {{plan_link}}, {{plan_left}}, {{plan_tip}}, lib/spaces/drip-merge.ts). The drip runner
// owns suppression, unsubscribe and the send window.
// authz-delegated: called only by emailStarterPlan after its bot check, honeypot and per-IP limit, for the contact
// that action just captured into the root Space.

import { createAdminClient } from '@/lib/supabase/admin'
import { enrollContactInSequence } from '@/lib/spaces/drip-enroll'
import { SITE_URL } from '@/lib/site'
import { planHref } from './link'
import { answered, starterPlan, type Answers, type StarterAppId } from './plans'

export const FOLLOWUP_SEQUENCE = 'Starter plan follow-ups'

/** One tip per app for the middle note: what a good first version looks like. */
const TIPS: Record<StarterAppId, string> = {
  events: 'The events people show up to have one clear line, a meeting point they can picture, and a link shared a week ahead in one group they already trust.',
  circles: 'Most Circles that last start with three people and a fixed time. Pick the day, ask your three, and post the first date so nobody has to ask when.',
  spot: 'A Spotlight works best with one name, one line and your most important link first. Put it on your card or in your bio today. You can add more later.',
  book: 'People book faster when there are two or three clear choices with the price showing. Start with the service you are booked for most and add the rest after.',
  web: 'A first website needs one page that says what you do and one button for the next step. The other pages can come after you are live.',
  drive: 'The emails people open are short, about one thing, and from a name they know. Send your first one to a few friends before your whole list.',
}

/** The merge-field facts a plan gives its follow-ups. PURE. */
export function followupContext(app: StarterAppId, answers: Answers, pagePath: string): Record<string, string> {
  const plan = starterPlan(app)
  const open = plan.prompts.filter((p) => !answered(p, answers)).map((p) => p.label.replace(/\?$/, '').toLowerCase())
  return {
    plan_name: plan.title.toLowerCase(),
    plan_link: planHref(pagePath, answers, SITE_URL),
    plan_left: open.length ? `Still to decide: ${open.join(', ')}.` : '',
    plan_tip: TIPS[app],
  }
}

/** Enroll the captured contact in the follow-up sequence when it exists and is switched on. Never throws. */
export async function enrollStarterFollowups(input: {
  spaceId: string
  contactId: string
  app: StarterAppId
  answers: Answers
  pagePath: string
}): Promise<boolean> {
  try {
    const { data } = await createAdminClient()
      .from('space_drip_sequences')
      .select('id')
      .eq('space_id', input.spaceId)
      .eq('name', FOLLOWUP_SEQUENCE)
      .eq('enabled', true)
      .limit(1)
      .maybeSingle()
    if (!data?.id) return false
    const res = await enrollContactInSequence(input.spaceId, data.id, input.contactId, followupContext(input.app, input.answers, input.pagePath))
    return res.enrolled
  } catch {
    return false
  }
}
