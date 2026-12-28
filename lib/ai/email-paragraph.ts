import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { PARAGRAPH_SYSTEM, paragraphPrompt, parseParagraph, type ParagraphFacts } from './email-paragraph-core'

// VERA SUGGESTS A PARAGRAPH (EMAIL-187; ADR-2044). Suggestion only: the owner reads it and taps Use this to put it
// in the email; sending goes through the normal campaign actions. Null when Vera is off, over budget, rate
// limited or wrote something that fails a check.

const FEATURE = 'email-paragraph'

export async function veraParagraph(facts: ParagraphFacts, actor: { profileId: string; spaceId: string }): Promise<string | null> {
  try {
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE, actor.spaceId)) return null
    if (await aiRateLimited(FEATURE, actor.profileId)) return null
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
      system: withVoice(PARAGRAPH_SYSTEM),
      messages: [{ role: 'user', content: paragraphPrompt(facts) }],
      tier: 'haiku',
      maxTokens: 300,
    })
    return parseParagraph(res.text)
  } catch {
    return null
  }
}
