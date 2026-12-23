import 'server-only'
import { enqueueEmail } from '@/lib/email'
import { appendConversationMessage, type AppendMessageInput } from './conversations'
import { replyThreadHeaders, type ReplyThread } from './reply-thread'

// SEND ONE REPLY ONCE, THEN SAVE IT. Every inbox (Space, platform, leader) sends through here, so a
// repeated request reuses the same outbox job and the same Message-ID, the email names the ones before
// it, and a reply that went out but did not save says so instead of looking finished.
//
// authz-delegated: the calling action has already matched the conversation to the signed-in sender and
// checked that the address may be emailed. `attempt` comes from replyAttemptKey.

type Email = Parameters<typeof enqueueEmail>[0]

/** Null when the reply is queued and saved, otherwise what to tell the sender. */
export async function sendReplyOnce(input: {
  thread: ReplyThread | null
  attempt: string | null
  messageId: string
  email: Omit<Email, 'headers'>
  record: Omit<AppendMessageInput, 'direction' | 'externalMessageId' | 'inReplyTo' | 'referencesIds'>
}): Promise<string | null> {
  const { thread, attempt, messageId } = input
  try {
    await enqueueEmail(
      { ...input.email, headers: { ...replyThreadHeaders(thread), 'Message-ID': messageId } } as Email,
      attempt ? { dedupeKey: `relay-reply:${attempt}` } : undefined,
    )
  } catch {
    return 'Could not queue the reply. Try again.'
  }
  const record: AppendMessageInput = {
    ...input.record,
    direction: 'outbound',
    externalMessageId: messageId,
    inReplyTo: thread?.inReplyTo ?? null,
    referencesIds: thread?.references.length ? thread.references : null,
  }
  // A duplicate means another copy of this request already saved it. Only a lost write is a problem.
  if ((await appendConversationMessage(record)) ?? (await appendConversationMessage(record))) return null
  return attempt
    ? 'Your reply is on its way, but we could not save it to this thread. Press Send again to save it. They will not get it twice.'
    : 'Your reply is on its way, but we could not save it to this thread. Refresh before you send it again.'
}
