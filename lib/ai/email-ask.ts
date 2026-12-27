import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { emailAskPrompt, EMAIL_ASK_SYSTEM, parseEmailAsk, type EmailAskFacts } from './email-ask-core'

// VERA DRAFTS AN EMAIL FROM A SENTENCE (EMAIL-152; ADR-2044). Draft only: the words become a campaign draft
// the owner opens in the writer, reads and edits; sending goes through the normal campaign actions (email
// check, consent filter, caps, footer, unsubscribe). Null when Vera is off, over budget, rate limited or
// wrote something that fails a check.

const FEATURE = 'email-ask'

export async function veraEmailFromAsk(
  facts: EmailAskFacts,
  actor: { profileId: string; spaceId: string },
): Promise<{ subject: string; body: string } | null> {
  try {
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE, actor.spaceId)) return null
    if (await aiRateLimited(FEATURE, actor.profileId)) return null
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
      system: withVoice(EMAIL_ASK_SYSTEM),
      messages: [{ role: 'user', content: emailAskPrompt(facts) }],
      tier: 'haiku',
      maxTokens: 600,
    })
    return parseEmailAsk(res.text)
  } catch {
    return null
  }
}
