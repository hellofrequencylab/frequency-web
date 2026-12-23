import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { readDealFacts } from './deal-enroll'
import { VERA_LINE_SYSTEM, cleanPersonalLine, veraLinePrompt } from './deal-enroll-core'

// Kept apart from deal-enroll.ts: every email path reaches that file, and this is its only AI call. Only the
// automation console's action imports this one.

/**
 * Vera's one line for a Deal, from its notes, cleaned to the rule. It lands in the row's editable box; a
 * person still reads it and presses Enroll. Null when Vera is off, over budget, rate limited, or wrote
 * nothing usable (the row keeps its line from the notes).
 */
export async function veraDealLine(spaceId: string, dealId: string, actorProfileId: string): Promise<string | null> {
  const FEATURE = 'deal-email' // the same Vera Deal-draft budget as the drawer's first email.
  try {
    const [facts] = await readDealFacts(spaceId, [dealId])
    if (!facts) return null
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE, spaceId)) return null
    if (await aiRateLimited(FEATURE, actorProfileId)) return null
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actorProfileId, spaceId },
      system: withVoice(VERA_LINE_SYSTEM),
      messages: [{ role: 'user', content: veraLinePrompt(facts) }],
      tier: 'haiku',
      maxTokens: 120,
    })
    const line = cleanPersonalLine(res.text.split('\n').find((l) => l.trim()) ?? '')
    return line || null
  } catch {
    return null
  }
}
