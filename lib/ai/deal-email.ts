import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { checkDealEmail, midTan, type FirstTouchContext } from '@/lib/crm/first-touch-check'
import { signOffFor } from '@/lib/crm/deal-email-templates'
import { OUTREACH_CRITERIA, OUTREACH_GRADER_SYSTEM, OUTREACH_MIN_TOTAL } from '@/lib/crm/outreach-voice'
import { DEAL_EMAIL_SYSTEM, dealEmailPrompt, gradePasses, gradePrompt, parseDealEmail, parseGrade, type DealEmailFacts, type DealEmailDraft } from './deal-email-core'

// VERA WRITES THE FIRST NOTE ON A DEAL (owner ask 2026-12-02: "draft an email to the person from the deal,
// directly from Project management. Have a Vera option that writes a well targeted email").
//
// Draft only. The words land in the project drawer's composer, a person reads and edits them, and only that
// person's Send sends them, through the Space's own consent-checked conversation path. Nothing here sends
// or schedules anything (owner rule: Vera drafts, humans approve; autonomous sends held to Feb). The caller may
// keep a passing draft on the deal so it waits there (LIVE-2778, lib/crm/deal-drafts.ts).
//
// LIVE-2980: no draft is shown until it passes the founder-voice checks (lib/crm/first-touch-check.ts). A draft
// that fails goes back to Vera once with the reasons; a second fail is held, with the reasons, never shown.

const FEATURE = 'deal-email'

type VeraDealEmailResult = { draft: DealEmailDraft } | { held: string }

/** A checked first email for this deal, or why it was held. Null when Vera is off, over budget, rate limited, or
 *  wrote nothing usable; the caller tells the person to write it themselves. The morning run (`batch`) skips the
 *  per-person rate limit, which is for presses; the feature's daily and per-Space spend caps still hold. */
export async function veraDealEmail(
  facts: DealEmailFacts,
  actor: { profileId: string; spaceId: string; batch?: boolean },
  check: Omit<FirstTouchContext, 'detailSource'>,
): Promise<VeraDealEmailResult | null> {
  if (!(await aiAvailable())) return null
  if (await featureOverBudget(FEATURE, actor.spaceId)) return null
  if (!actor.batch && (await aiRateLimited(FEATURE, actor.profileId))) return null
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
      out.body = midTan(out.body)
      // On Frequency's own notes (a base template) it ends the way Daniel signs: "Daniel Tyack", then "Founder".
      reasons = checkDealEmail(out, { ...check, detailSource: out.detailSource, signOff: facts.template ? signOffFor(facts.senderName) : null })
      if (reasons.length) continue
      reasons = await secondRead(out, check.knownText, actor)
      if (!reasons.length) return { draft: out }
    }
    return { held: reasons.join(' ') }
  } catch {
    return null
  }
}

/** The rubric read. Its reasons, or none when it passes. A grader that errors or answers badly does not block a
 *  draft the code checks already passed: those carry the rules, this carries the feel. */
async function secondRead(draft: DealEmailDraft, knownText: string, actor: { profileId: string; spaceId: string }): Promise<string[]> {
  try {
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
      system: OUTREACH_GRADER_SYSTEM,
      messages: [{ role: 'user', content: gradePrompt(draft, knownText) }],
      tier: 'haiku',
      maxTokens: 400,
    })
    const grade = parseGrade(res.text, OUTREACH_CRITERIA)
    if (!grade || gradePasses(grade, OUTREACH_CRITERIA, OUTREACH_MIN_TOTAL)) return []
    const low = OUTREACH_CRITERIA.filter((c) => (grade.scores[c] ?? 0) < 2).map((c) => `Scored low on ${c.replace(/_/g, ' ')}.`)
    return [...low, ...grade.fixes]
  } catch {
    return []
  }
}
