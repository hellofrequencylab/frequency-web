import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { DEAL_EMAIL_SYSTEM, dealEmailPrompt, parseDealEmail, type DealEmailFacts, type DealEmailDraft } from './deal-email-core'

// VERA WRITES THE FIRST NOTE ON A DEAL (owner ask 2026-12-02: "draft an email to the person from the deal,
// directly from Project management. Have a Vera option that writes a well targeted email").
//
// Draft only. The words land in the project drawer's composer, a person reads and edits them, and only that
// person's Send sends them, through the Space's own consent-checked conversation path. Nothing here sends
// or schedules anything (owner rule: Vera drafts, humans approve; autonomous sends held to Feb). The
// caller may keep the words on the deal so they wait there (LIVE-2778, lib/crm/deal-drafts.ts).

const FEATURE = 'deal-email'

/** A first email for this deal, or null when Vera is off, over budget, rate limited, or wrote nothing
 *  usable. The caller tells the person to write it themselves on null. The morning run (`batch`) skips the
 *  per-person rate limit, which is for presses; the feature's daily and per-Space spend caps still hold. */
export async function veraDealEmail(
  facts: DealEmailFacts,
  actor: { profileId: string; spaceId: string; batch?: boolean },
): Promise<DealEmailDraft | null> {
  if (!(await aiAvailable())) return null
  if (await featureOverBudget(FEATURE, actor.spaceId)) return null
  if (!actor.batch && (await aiRateLimited(FEATURE, actor.profileId))) return null
  try {
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
      system: withVoice(DEAL_EMAIL_SYSTEM),
      messages: [{ role: 'user', content: dealEmailPrompt(facts) }],
      tier: 'sonnet',
      maxTokens: 700,
    })
    return parseDealEmail(res.text)
  } catch {
    return null
  }
}
