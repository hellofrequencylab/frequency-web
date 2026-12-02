'use server'

import { getCallerProfile } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { readDealEmailStart } from '@/lib/crm/deal-email'
import { readDealConversation, type DealConversationMessage } from '@/lib/crm/deal-conversation'
import { resolveStageManagerAccess } from '@/lib/crm/stages'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'

// THE CONVERSATION ON A DEAL'S CARD (owner 2026-12-02, Projects' Messages tab). Gated the way the deal's
// message box is (deal-email-actions.ts): manage this Space and use its `crm` function. Read only.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function loadDealConversation(
  slug: string,
  planId: string,
): Promise<ActionResult<{ messages: DealConversationMessage[]; inboxHref: string | null }>> {
  if (typeof slug !== 'string' || typeof planId !== 'string' || !UUID_RE.test(planId)) return fail('You do not have access to this deal.')
  const auth = await resolveStageManagerAccess(slug)
  const caller = await getCallerProfile()
  if (!auth || !caller?.id) return fail('You do not have access to this deal.')
  const start = await readDealEmailStart(auth.spaceId, planId)
  if (!start) return ok({ messages: [], inboxHref: null })
  const { messages, latestConversationId } = await readDealConversation(auth.spaceId, { contactId: start.contactId, email: start.email })
  // Frequency's own threads open in the Console inbox; another Space's in its own.
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  const base = space?.type === 'root' ? '/admin/crm/conversations' : `/spaces/${slug}/crm/conversations`
  return ok({ messages, inboxHref: latestConversationId ? `${base}?id=${latestConversationId}` : null })
}
