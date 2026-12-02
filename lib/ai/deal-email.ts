import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { checkDealEmail, type FirstTouchContext } from '@/lib/crm/first-touch-check'
import { DEAL_EMAIL_SYSTEM, dealEmailPrompt, parseDealEmail, type DealEmailFacts, type DealEmailDraft } from './deal-email-core'

// VERA WRITES THE FIRST NOTE ON A DEAL (owner ask 2026-12-02: "draft an email to the person from the deal,
// directly from Project management. Have a Vera option that writes a well targeted email").
//
// Draft only. The words land in the project drawer's composer, a person reads and edits them, and only that
// person's Send sends them, through the Space's own consent-checked conversation path. Nothing here sends,
// stores, or schedules anything (owner rule: Vera drafts, humans approve; autonomous sends held to Feb).
//
// LIVE-2980: no draft is shown until it passes the founder-voice checks (lib/crm/first-touch-check.ts). A draft
// that fails goes back to Vera once with the reasons; a second fail is held, with the reasons, never shown.

const FEATURE = 'deal-email'

type VeraDealEmailResult = { draft: DealEmailDraft } | { held: string }

/** A checked first email for this deal, or why it was held. Null when Vera is off, over budget, rate limited, or
 *  wrote nothing usable; the caller tells the person to write it themselves. */
export async function veraDealEmail(
  facts: DealEmailFacts,
  actor: { profileId: string; spaceId: string },
  check: Omit<FirstTouchContext, 'detailSource'>,
): Promise<VeraDealEmailResult | null> {
  if (!(await aiAvailable())) return null
  if (await featureOverBudget(FEATURE, actor.spaceId)) return null
  if (await aiRateLimited(FEATURE, actor.profileId)) return null
  let reasons: string[] = []
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await completeText({
        accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
        system: withVoice(DEAL_EMAIL_SYSTEM),
        messages: [{ role: 'user', content: dealEmailPrompt(facts, attempt ? reasons : undefined) }],
        tier: 'sonnet',
        maxTokens: 700,
      })
      const out = parseDealEmail(res.text)
      if (!out) return null
      if ('hold' in out) return { held: out.hold }
      reasons = checkDealEmail(out, { ...check, detailSource: out.detailSource })
      if (!reasons.length) return { draft: out }
    }
    return { held: reasons.join(' ') }
  } catch {
    return null
  }
}
