import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { parseTellNote, TELL_NOTE_SYSTEM, tellNotePrompt, type TellNoteFacts } from './tell-people-note-core'

// VERA WRITES THE "TELL YOUR PEOPLE" NOTE (EMAIL-149, screen S3d; ADR-2043). Draft only: the words land in the
// sheet, the host reads and edits them, and only their tap schedules anything, through the normal campaign
// actions (email check, consent filter, caps, footer, unsubscribe). Null when Vera is off, over budget, rate
// limited or wrote something that fails a check; the sheet then keeps the plain note.

const FEATURE = 'tell-people'

export async function veraTellPeopleNote(
  facts: TellNoteFacts,
  actor: { profileId: string; spaceId: string },
): Promise<{ subject: string; body: string } | null> {
  try {
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE, actor.spaceId)) return null
    if (await aiRateLimited(FEATURE, actor.profileId)) return null
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
      system: withVoice(TELL_NOTE_SYSTEM),
      messages: [{ role: 'user', content: tellNotePrompt(facts) }],
      tier: 'haiku',
      maxTokens: 400,
    })
    return parseTellNote(res.text, facts.url)
  } catch {
    return null
  }
}
