import 'server-only'
import { createHash } from 'node:crypto'
import { getConversationByRef } from '@/lib/comms/conversations'
import { verifyConversationToken } from '@/lib/comms/reply-address'
import type { EmailPayload } from '@/lib/email'
import { envFlag, envString } from '@/lib/env/string'

/** Explicit consumer-before-producer switch; leave unset until SQL consequence, dispatch/acceptance and bridge-authentication gates pass. */
export function atomicBridgeEnabled(): boolean {
  return envFlag('EMAIL_ATOMIC_BRIDGE_ENABLED')
}

/** Stable payload across webhook replay; random Message-ID would make an identical receive conflict. */
export function atomicBridgeMessageId(conversationId: string, externalMessageId: string): string {
  const host = envString('EMAIL_MESSAGE_ID_HOST', 'send.frequencylocal.com')
  return `<bridge.${createHash('sha256').update(JSON.stringify([conversationId, externalMessageId])).digest('hex')}@${host}>`
}

/** The RPC refused because a comms_messages row already carries this receipt's Message-ID with no delivery
 *  intent behind it (an older append-first path, or a reply held by hand). The SQL will not resend it,
 *  because nothing proves whether the earlier path sent it, so a redelivery can never succeed: the caller
 *  reconciles instead of asking the provider to retry (SCAN-1572). */
export class LegacyBridgeReceiptError extends Error {
  constructor() {
    super('Atomic conversation enqueue failed: Legacy bridge receipt requires reconciliation')
    this.name = 'LegacyBridgeReceiptError'
  }
}

/** The refusal is matched on its text: errcode 55000 is shared with other "object not in state" errors. */
export function isLegacyBridgeReceiptRefusal(error: { message?: string } | null): boolean {
  return Boolean(error?.message?.includes('Legacy bridge receipt requires reconciliation'))
}

interface AtomicIntentResult { intentId: string; messageId: string; jobId: string | null; duplicate: boolean }
export interface AtomicIntentRpc {
  rpc(name: 'enqueue_conversation_email_intent', args: Record<string, unknown>): Promise<{ data: unknown; error: { message?: string } | null }>
}

/** Service-only RPC independently binds fresh conversation, recipient, actor, tenant and observed sender. */
export async function enqueueAtomicConversationEmail(input: {
  conversationId: string; actorProfileId: string; externalMessageId: string; observedSender: string;
  body: string; payload: EmailPayload;
  replyAuthority: { ref: string; token: string };
}, db: AtomicIntentRpc): Promise<AtomicIntentResult> {
  if (!input.externalMessageId.trim()) throw new Error('Atomic bridge requires a receipt Message-ID')
  if (!verifyConversationToken(input.replyAuthority.ref, input.replyAuthority.token, 'house')) {
    throw new Error('Atomic bridge requires valid house reply authority')
  }
  const conversation = await getConversationByRef(input.replyAuthority.ref)
  if (!conversation || conversation.id !== input.conversationId) {
    throw new Error('Atomic bridge reply authority does not bind this conversation')
  }
  const { data, error } = await db.rpc('enqueue_conversation_email_intent', {
    p_conversation_id: input.conversationId, p_actor_profile_id: input.actorProfileId,
    p_external_message_id: input.externalMessageId, p_observed_sender: input.observedSender,
    p_body: input.body, p_payload: input.payload,
  })
  if (error && isLegacyBridgeReceiptRefusal(error)) throw new LegacyBridgeReceiptError()
  if (error) throw new Error(`Atomic conversation enqueue failed: ${error.message ?? 'database error'}`)
  const result = data as Partial<AtomicIntentResult> | null
  if (!result || typeof result.intentId !== 'string' || typeof result.messageId !== 'string'
    || (result.jobId !== null && typeof result.jobId !== 'string') || typeof result.duplicate !== 'boolean') {
    throw new Error('Atomic conversation enqueue returned an invalid result')
  }
  return result as AtomicIntentResult
}
