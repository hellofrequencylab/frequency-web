import 'server-only'

import { getWorkspaceThread, workspaceConversationIdsFor } from '@/lib/comms/workspace'

// THE CONVERSATION ON A DEAL (owner 2026-12-02: Projects' Messages tab "about the same layout as our CRM
// messaging function"). The emails a Space has traded with a deal's person, read from the same comms_*
// threads the CRM inbox reads (lib/comms/workspace.ts), so a reply that lands in People & Messages shows on
// the deal's card too. Scoped to the one Space; internal notes stay out.

export interface DealConversationMessage {
  id: string
  conversationId: string
  direction: 'inbound' | 'outbound'
  authorName: string
  subject: string
  body: string
  occurredAt: string
  /** Files the sender attached, as short-lived download links (LIVE-3146). */
  attachments: { filename: string; url: string; size: number | null }[]
}

/** Every non-internal message with this person in this Space, oldest first, from their latest threads. */
export async function readDealConversation(
  spaceId: string,
  who: { contactId: string | null; email: string | null },
): Promise<{ messages: DealConversationMessage[]; latestConversationId: string | null }> {
  try {
    if (!who.contactId) return { messages: [], latestConversationId: null }
    const ids = await workspaceConversationIdsFor(spaceId, { contactId: who.contactId, email: null }, 5)
    // The address fallback can match another contact who shares the same inbox. Never surface
    // that person's transcript or use a rejected candidate as the default reply target.
    const candidates = await Promise.all(ids.map(id => getWorkspaceThread(id, { spaceId })))
    const threads = candidates.filter(t => t && t.spaceId === spaceId
      && t.contactId === who.contactId)
    const messages: DealConversationMessage[] = []
    for (const t of threads) {
      if (!t) continue
      for (const m of t.messages) {
        if (m.isInternal || m.direction === 'internal') continue
        messages.push({ id: m.id, conversationId: t.id, direction: m.direction, authorName: m.authorName, subject: t.subject, body: m.body, occurredAt: m.occurredAt, attachments: (m.attachments ?? []).map((a) => ({ filename: a.filename, url: a.url, size: a.size })) })
      }
    }
    messages.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    return { messages, latestConversationId: threads[0]?.id ?? null }
  } catch {
    return { messages: [], latestConversationId: null }
  }
}
