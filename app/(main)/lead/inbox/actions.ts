'use server'

// Leader inbox actions (ADR-812 Phases 3b + 4). A community leader works the conversations on their own
// sender trail: reply as themselves, triage, and broadcast to their downline (which fans out into one
// tracked conversation per member). Gated by requireLeadFloor (host+), and every per-thread write also
// verifies the leader actually OWNS or is assigned that conversation, so a leader can never touch someone
// else's thread. Mirrors the operator actions; the difference is the gate + the ownership check +
// authorKind='leader'.

import { revalidatePath } from 'next/cache'
import { requireLeadFloor } from '@/lib/admin/guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { buildConversationReplyAddress, conversationSigningAvailable, CONVERSATION_SIGNING_UNAVAILABLE_COPY } from '@/lib/comms/reply-address'
import { conversationFrom, withDisplayName } from '@/lib/comms/from-address'
import {
  getConversationById,
  appendConversationMessage,
  updateConversationFields,
  recordAssignment,
  newConversationMessageId,
  conversationScopeRef,
  type ConversationRow,
  type AppendMessageInput,
} from '@/lib/comms/conversations'
import { sendLeaderMessageToDownline } from '@/lib/comms/leader-send'
import { conversationBatchWindowMinutes, queueOutboundMessage } from '@/lib/comms/outbound-batch'
import { isRepeatedReply, readReplyThread, replyAttemptKey, replyMessageId } from '@/lib/comms/reply-thread'
import { sendReplyOnce } from '@/lib/comms/reply-once'
import { resolveSignature } from '@/lib/comms/signature'
import { bodyToHtml, renderReplyEmail } from '@/lib/comms/email-template'
import { conversationManageUrl } from '@/lib/comms/manage-emails-link'
import { resolveSpaceEmailBrand } from '@/lib/comms/email-brand'
import { type ConversationPriority } from '@/lib/comms/labels'
import { veraDraftReply, veraSummarize, veraSuggestTriage } from '@/lib/comms/vera-conversation'

/** Load the conversation and confirm the leader owns it (their sender trail) or is assigned it. */
async function ownedConversation(leaderId: string, conversationId: string): Promise<ConversationRow | null> {
  const conv = await getConversationById((conversationId ?? '').trim())
  if (!conv) return null
  if (conv.ownerProfileId !== leaderId && conv.assignedTo !== leaderId) return null
  return conv
}

async function profileName(profileId: string): Promise<string | null> {
  try {
    const db = createAdminClient() as unknown as { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data } = await db.from('profiles').select('display_name').eq('id', profileId).maybeSingle()
    return (data?.display_name as string) ?? null
  } catch {
    return null
  }
}

// 2026-09-05 (scan2 L3-01): the leader's From is built by the shared lib/comms/from-address helper
// (address extracted from EMAIL_FROM, never nested; blank env treated as unset).
function leaderFrom(name: string | null): string {
  return conversationFrom(name)
}

function replySubject(subject: string | null): string {
  const s = (subject ?? '').trim() || '(no subject)'
  return s.toLowerCase().startsWith('re:') ? s.slice(0, 200) : `Re: ${s}`.slice(0, 200)
}

// bodyToHtml comes from lib/comms/email-template.ts (EMAIL-023): one copy, palette ink.

/** Reply to (or note on) a conversation the leader owns, as themselves. */
export async function sendLeaderReply(input: {
  conversationId: string
  body: string
  isInternal?: boolean
}): Promise<ActionResult> {
  const { profileId: leaderId } = await requireLeadFloor()
  const body = (input.body ?? '').trim()
  if (!body) return fail(input.isInternal ? 'Write a note first.' : 'Write a reply first.')

  const conv = await ownedConversation(leaderId, input.conversationId)
  if (!conv) return fail('That conversation is not one of yours.')

  if (input.isInternal) {
    const noted = await appendConversationMessage({
      conversationId: conv.id,
      direction: 'internal',
      authorKind: 'leader',
      authorId: leaderId,
      body,
      isInternal: true,
    })
    if (!noted) return fail('Could not save the note. Try again.')
    revalidatePath('/lead/inbox')
    return ok()
  }

  if (!conv.externalEmail) return fail('We have no email address for this conversation.')
  // 2026-09-05 (scan2 L3-06): the per-thread Reply-To needs a signing secret; check BEFORE queueing or
  // enqueueing so a misconfigured server returns plain copy instead of a thrown 500 mid-send.
  if (!conversationSigningAvailable()) return fail(CONVERSATION_SIGNING_UNAVAILABLE_COPY)
  if (conv.memberProfileId) {
    // A 1:1 reply in an active conversation is transactional — send unless the address is hard-suppressed.
    const gate = await resolveSendGate(conv.memberProfileId, 'email', 'transactional', { email: conv.externalEmail })
    if (!gate.allowed) return fail('This address has bounced or marked us as spam, so this reply cannot go out.')
  }

  const thread = await readReplyThread(conv.id)
  // The first request got through and its answer was lost. It is on the thread already.
  if (isRepeatedReply(thread, leaderId, body)) {
    revalidatePath('/lead/inbox')
    return ok()
  }
  const attempt = replyAttemptKey(thread, conv.id, leaderId, body)

  const leaderName = await profileName(leaderId)
  const signature = await resolveSignature(leaderId, leaderName)
  const from = leaderFrom(leaderName)
  const subject = replySubject(conv.subject)
  const storedHtml = bodyToHtml(body) // clean body for the thread + CRM mirror
  const mirror: AppendMessageInput['mirror'] =
    conv.memberProfileId || conv.contactId
      ? {
          ownerProfileId: leaderId,
          subjectKind: conv.memberProfileId ? 'profile' : 'contact',
          subjectId: (conv.memberProfileId ?? conv.contactId)!,
          spaceId: conv.spaceId,
          subject,
          // A reply inherits the thread's lane (ADR-827 scope spine).
          scope: conversationScopeRef(conv),
        }
      : null

  if (conversationBatchWindowMinutes() > 0) {
    // BATCH MODE: hold this reply as a queued message; the flush cron coalesces the burst into one email.
    const queued = await queueOutboundMessage({
      conversationId: conv.id,
      from,
      to: conv.externalEmail,
      body,
      html: storedHtml,
      signature,
      authorKind: 'leader',
      authorId: leaderId,
      externalMessageId: attempt ? replyMessageId(newConversationMessageId(conv.ref), conv.ref, attempt) : null,
      mirror,
    })
    if (!queued) return fail('Could not queue the reply. Try again.')
  } else {
    // A reply on a Space's thread wears the Space's brand (owner ruling 2026-10-12, LIVE-898); a thread
    // with no Space, or a brand read fault, renders the plain Frequency wrapper.
    const brand = await resolveSpaceEmailBrand(conv.spaceId)
    const { html: emailHtml, text: emailText } = renderReplyEmail(body, signature, brand, null, conversationManageUrl(conv.memberProfileId))
    const messageId = replyMessageId(newConversationMessageId(conv.ref), conv.ref, attempt)
    const problem = await sendReplyOnce({
      thread,
      attempt,
      messageId,
      email: {
        to: conv.externalEmail,
        from,
        // The From's display name masks the signed reply address so a mail client shows the leader.
        replyTo: withDisplayName(from, buildConversationReplyAddress(conv.ref)),
        subject,
        html: emailHtml,
        text: emailText,
      },
      record: { conversationId: conv.id, authorKind: 'leader', authorId: leaderId, body, bodyHtml: storedHtml, mirror },
    })
    if (problem) return fail(problem)
  }
  if (conv.status === 'open' || conv.status === 'in_progress') {
    await updateConversationFields(conv.id, { status: 'waiting' })
  }
  revalidatePath('/lead/inbox')
  return ok()
}

/** Triage a conversation the leader owns (status / priority / assignee + optional handoff note). */
export async function setLeaderTriage(input: {
  conversationId: string
  status?: string
  priority?: string
  assignedTo?: string | null
  handoffNote?: string | null
}): Promise<ActionResult> {
  const { profileId: leaderId } = await requireLeadFloor()
  const conv = await ownedConversation(leaderId, input.conversationId)
  if (!conv) return fail('That conversation is not one of yours.')

  // 2026-10-05 (SCAN-735): the assignee can only be cleared, the caller, or the conversation's owner.
  // Any other profile id would hand the member email, the full thread and the internal notes to someone
  // who never held it (the RLS policies grant the assignee the whole thread), breaking the header invariant.
  const target: string | null | undefined = input.assignedTo === undefined ? undefined : input.assignedTo || null
  if (target !== undefined && target !== null && target !== leaderId && target !== conv.ownerProfileId) {
    return fail('You can only assign this conversation to yourself.')
  }

  const patch: { status?: string; priority?: string; assignedTo?: string | null } = {}
  if (input.status && input.status !== conv.status) patch.status = input.status
  if (input.priority) patch.priority = input.priority
  const assigneeChanged = target !== undefined && target !== conv.assignedTo
  if (assigneeChanged) patch.assignedTo = target
  if (Object.keys(patch).length === 0) return ok()

  const okUpdate = await updateConversationFields(conv.id, patch)
  if (!okUpdate) return fail('Could not update the conversation. Try again.')

  if (assigneeChanged) {
    await recordAssignment({ conversationId: conv.id, assignedTo: target, assignedBy: leaderId, reason: 'manual' })
    const note = (input.handoffNote ?? '').trim()
    if (note) {
      await appendConversationMessage({
        conversationId: conv.id,
        direction: 'internal',
        authorKind: 'leader',
        authorId: leaderId,
        body: note,
        isInternal: true,
      })
    }
  }
  revalidatePath('/lead/inbox')
  return ok()
}

// ── Vera seams (ADR-812 Phase 5), leader-scoped — thin wrappers over the ONE shared conversation-AI
// (lib/comms/vera-conversation), the same logic the platform + Space CRMs call. Gated by requireLeadFloor
// + the ownership check, so a leader can only ask Vera about a thread on their own sender trail.

/** Draft a reply with Vera for a conversation the leader owns (lands in the composer to review + send). */
export async function draftLeaderReply(conversationId: string): Promise<ActionResult<{ draft: string }>> {
  const { profileId: leaderId } = await requireLeadFloor()
  const conv = await ownedConversation(leaderId, conversationId)
  if (!conv) return fail('That conversation is not one of yours.')
  return veraDraftReply(conv.id, leaderId)
}

/** One short summary of a conversation the leader owns (a skim aid; never sent). */
export async function summarizeLeaderConversation(conversationId: string): Promise<ActionResult<{ summary: string }>> {
  const { profileId: leaderId } = await requireLeadFloor()
  const conv = await ownedConversation(leaderId, conversationId)
  if (!conv) return fail('That conversation is not one of yours.')
  return veraSummarize(conv.id, leaderId)
}

/** Suggest a priority for a conversation the leader owns (changes nothing; the person applies it). */
export async function suggestLeaderTriage(
  conversationId: string,
): Promise<ActionResult<{ priority: ConversationPriority; reason: string }>> {
  const { profileId: leaderId } = await requireLeadFloor()
  const conv = await ownedConversation(leaderId, conversationId)
  if (!conv) return fail('That conversation is not one of yours.')
  return veraSuggestTriage(conv.id, leaderId)
}

/** Broadcast a message to the leader's whole downline, as themselves. Fans out into one tracked
 *  conversation per member (each independently replyable back into this same inbox). */
export async function sendLeaderBroadcast(input: { subject: string; body: string }): Promise<ActionResult<{ sent: number; skipped: number; total: number }>> {
  const { profileId: leaderId } = await requireLeadFloor()
  const subject = (input.subject ?? '').trim()
  const body = (input.body ?? '').trim()
  if (!subject) return fail('Add a subject line.')
  if (!body) return fail('Write your message first.')

  const result = await sendLeaderMessageToDownline(leaderId, { subject, body })
  if (result.total === 0) return fail('You have no members to message yet.')
  revalidatePath('/lead/inbox')
  return ok(result)
}
