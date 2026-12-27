import 'server-only'

import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { aiRateLimited } from '@/lib/ai/rate-limit'
import { parseReplyDraft, replyDraftPrompt, REPLY_DRAFT_SYSTEM, type ReplyDraft, type ReplyDraftFacts } from './reply-draft-core'

// VERA WRITES A REPLY (EMAIL-160). Draft only: the owner reads it in Messages and taps Send, which goes through
// the normal reply action (consent, suppression, reply address, signature). Null when Vera is off, over budget,
// rate limited or wrote something that fails a check.

const FEATURE = 'reply-draft'

export async function veraReplyDraft(facts: ReplyDraftFacts, actor: { profileId: string; spaceId: string }): Promise<ReplyDraft | null> {
  try {
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE, actor.spaceId)) return null
    if (await aiRateLimited(FEATURE, actor.profileId)) return null
    const res = await completeText({
      accounting: { feature: FEATURE, profileId: actor.profileId, spaceId: actor.spaceId },
      system: withVoice(REPLY_DRAFT_SYSTEM),
      messages: [{ role: 'user', content: replyDraftPrompt(facts) }],
      tier: 'haiku',
      maxTokens: 400,
    })
    return parseReplyDraft(res.text, facts)
  } catch {
    return null
  }
}
