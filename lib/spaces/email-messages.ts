import 'server-only'
// MESSAGES IN THE EMAIL APP (EMAIL-219, canvas S5 One inbox, S5a / S5d an open message, P9 one-to-one reply). The
// list is the one Messages read (lib/comms/space-messages.ts); one thread is the full inbox's own reader, pinned to
// this Space (getWorkspaceThread with spaceId), with private notes left out. Replies go through the inbox's gated
// actions (consent, suppression, reply address, signature), so this module only reads.
import { getWorkspaceThread } from '@/lib/comms/workspace'
import { threadKind, MESSAGE_KIND_LABEL } from '@/lib/comms/messages-core'
import { log, briefError } from '@/lib/log'

export interface EmailThreadView {
  id: string
  name: string
  /** Under the name: the address, or what kind of message it is. */
  sub: string
  /** How a reply goes: by email, as a site chat answer, or not from here. */
  replyBy: 'email' | 'chat' | null
  /** The last word is theirs, so a reply is owed (Vera can draft one). */
  waiting: boolean
  messages: { id: string; mine: boolean; body: string; at: string; how: string | null }[]
}

/** One of this Space's conversations, for the app's thread screen. Null when it is not this Space's. */
export async function loadEmailThread(spaceId: string, id: string): Promise<EmailThreadView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  try {
    const thread = await getWorkspaceThread(id, { spaceId })
    if (!thread || thread.spaceId !== spaceId) return null
    const said = thread.messages.filter((m) => !m.isInternal && (m.direction === 'inbound' || m.direction === 'outbound'))
    const kind = threadKind({ channel: thread.channel, source: null })
    const replyBy = thread.channel === 'email' && thread.counterpartEmail ? 'email' : thread.channel === 'in_app' ? 'chat' : null
    return {
      id: thread.id,
      name: thread.counterpartName || thread.counterpartEmail || 'Website visitor',
      sub: thread.counterpartName && thread.counterpartEmail ? thread.counterpartEmail : MESSAGE_KIND_LABEL[kind],
      replyBy,
      waiting: said.length > 0 && said[said.length - 1].direction === 'inbound',
      messages: said.map((m) => ({
        id: m.id,
        mine: m.direction === 'outbound',
        body: m.body,
        at: m.occurredAt,
        how: m.direction === 'outbound' ? (m.channel === 'email' ? 'Sent by email' : m.channel === 'in_app' ? 'Sent in chat' : null) : null,
      })),
    }
  } catch (err) {
    log.error('spaces.email_messages.thread_failed', { spaceId, error: briefError(err) })
    return null
  }
}
