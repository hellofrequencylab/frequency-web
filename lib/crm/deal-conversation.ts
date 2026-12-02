import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { getWorkspaceThread } from '@/lib/comms/workspace'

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
}

type Loose = { from: (t: string) => { select: (c: string) => Q } }
type Q = {
  eq: (k: string, v: string) => Q
  or: (f: string) => Q
  order: (k: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Promise<{ data: { id: string }[] | null }>
}
const db = () => createAdminClient() as unknown as Loose
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@,()]+@[^\s@,()]+\.[^\s@,()]+$/

/** Every non-internal message with this person in this Space, oldest first, from their latest threads. */
export async function readDealConversation(
  spaceId: string,
  who: { contactId: string | null; email: string | null },
  maxThreads = 5,
): Promise<{ messages: DealConversationMessage[]; latestConversationId: string | null }> {
  const clauses: string[] = []
  if (who.contactId && UUID_RE.test(who.contactId)) clauses.push(`contact_id.eq.${who.contactId}`)
  const email = who.email?.trim().toLowerCase() ?? null
  if (email && EMAIL_RE.test(email)) clauses.push(`external_email.eq.${email}`)
  if (clauses.length === 0) return { messages: [], latestConversationId: null }
  try {
    const { data } = await db()
      .from('comms_conversations')
      .select('id')
      .eq('space_id', spaceId)
      .or(clauses.join(','))
      .order('last_activity_at', { ascending: false })
      .limit(maxThreads)
    const ids = (data ?? []).map((r) => r.id)
    const threads = (await Promise.all(ids.map((id) => getWorkspaceThread(id)))).filter((t) => t && t.spaceId === spaceId)
    const messages: DealConversationMessage[] = []
    for (const t of threads) {
      if (!t) continue
      for (const m of t.messages) {
        if (m.isInternal || m.direction === 'internal') continue
        messages.push({ id: m.id, conversationId: t.id, direction: m.direction, authorName: m.authorName, subject: t.subject, body: m.body, occurredAt: m.occurredAt })
      }
    }
    messages.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    return { messages, latestConversationId: ids[0] ?? null }
  } catch {
    return { messages: [], latestConversationId: null }
  }
}
