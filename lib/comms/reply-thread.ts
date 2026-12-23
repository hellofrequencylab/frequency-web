import 'server-only'
import { createHash } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'

// THE THREAD A REPLY BELONGS TO. Two jobs, both read from the newest messages already on the thread:
//
//  1) THREADING. A reply used to leave with only its own Message-ID, so the guest's mail app filed every
//     answer as a new conversation. `In-Reply-To` and `References` name the real emails before it.
//  2) ONE SEND PER REPLY. A lost response, a double click or a second tab repeats the same request. The
//     key is built from the thread's newest message, so a repeat lands on the same outbox job, while the
//     same words sent later (after anything new on the thread) are a new reply and go out.
//
// authz-delegated: callers have already matched the conversation to the Space and the operator.
// FAIL-SAFE: an unreadable history returns null and the reply still sends, unthreaded, as it did before.

const REPEAT_WINDOW_MS = 10 * 60_000
const NOT_DELIVERED = ['failed', 'bounced']
const MESSAGE_ID = /^<[^<>\s]+@[^<>\s]+>$/

interface Row {
  id: string
  direction: string
  is_internal: boolean | null
  author_id: string | null
  body: string | null
  external_message_id: string | null
  delivery_status: string | null
  created_at: string
}

export interface ReplyThread {
  /** The latest real email on the thread, or null when nothing on it has one yet. */
  inReplyTo: string | null
  /** Oldest first, as the header wants it. */
  references: string[]
  /** The newest message either side can see. */
  latest: Row | null
}

/** Only an id a mail server really carried can thread. Ours for an inbound email that had none cannot. */
function realMessageId(row: Row): string | null {
  const id = row.external_message_id?.trim() ?? ''
  if (!MESSAGE_ID.test(id) || id.startsWith('<synth.')) return null
  if (row.direction === 'outbound' && ['queued', ...NOT_DELIVERED].includes(row.delivery_status ?? '')) return null
  return id
}

export async function readReplyThread(conversationId: string): Promise<ReplyThread | null> {
  try {
    const { data, error } = await createAdminClient()
      .from('comms_messages')
      .select('id, direction, is_internal, author_id, body, external_message_id, delivery_status, created_at')
      .eq('conversation_id', conversationId)
      .eq('is_internal', false)
      .order('created_at', { ascending: false })
      .limit(20)
    if (error || !data) return null
    const newest = (data as Row[]).filter((row) => !row.is_internal && row.direction !== 'internal')
    const references = [...new Set(newest.flatMap((row) => realMessageId(row) ?? []))].slice(0, 10).reverse()
    return { inReplyTo: references.at(-1) ?? null, references, latest: newest[0] ?? null }
  } catch {
    return null
  }
}

export function replyThreadHeaders(thread: ReplyThread | null): Record<string, string> {
  if (!thread?.inReplyTo) return {}
  return { 'In-Reply-To': thread.inReplyTo, References: thread.references.join(' ') }
}

/** The person already sent these exact words moments ago and nothing has happened on the thread since. */
export function isRepeatedReply(thread: ReplyThread | null, authorId: string, body: string, now = Date.now()): boolean {
  const last = thread?.latest
  return !!last && last.direction === 'outbound' && last.author_id === authorId && (last.body ?? '').trim() === body &&
    !NOT_DELIVERED.includes(last.delivery_status ?? '') && now - Date.parse(last.created_at) < REPEAT_WINDOW_MS
}

/** Stable for one reply at one point in the thread. Null when the thread could not be read. */
export function replyAttemptKey(
  thread: ReplyThread | null, conversationId: string, authorId: string, body: string,
): string | null {
  if (!thread) return null
  return createHash('sha256').update(JSON.stringify([conversationId, authorId, thread.latest?.id ?? '', body])).digest('hex')
}

/** Give a fresh `<conv.<ref>.<uuid>@host>` id the attempt's own key, so a repeat carries the same id. */
export function replyMessageId(fresh: string, ref: string, key: string | null): string {
  const host = fresh.slice(fresh.lastIndexOf('@') + 1)
  return key ? `<conv.${ref}.${key.slice(0, 40)}@${host}` : fresh
}
