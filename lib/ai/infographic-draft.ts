import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import type { Infographic } from '@/lib/infographics/envelope'
import { INFOGRAPHIC_DRAFT_SYSTEM, infographicDraftPrompt, parseInfographicDraft } from './infographic-draft-core'

// VERA DRAFTS AN INFOGRAPHIC FROM THE OWNER'S WORDS (LIVE-4947, ADR-1739 L4, ADR-2046). Draft only: the envelope
// becomes a new section the owner reads and edits, and numbers Vera could not find in their text arrive empty, which
// holds Publish. Null when Vera is off, over budget, rate limited or wrote something that fails a check.

const FEATURE = 'infographic-draft'

export async function veraInfographicDraft(
  notes: string,
  actor: { profileId: string; spaceId: string },
): Promise<{ env: Infographic; cleared: number } | null> {
  try {
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE, actor.spaceId)) return null
    if (await aiRateLimited(FEATURE, actor.profileId)) return null
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
      system: withVoice(INFOGRAPHIC_DRAFT_SYSTEM),
      messages: [{ role: 'user', content: infographicDraftPrompt(notes) }],
      tier: 'haiku',
      maxTokens: 900,
    })
    return parseInfographicDraft(res.text, notes)
  } catch {
    return null
  }
}
