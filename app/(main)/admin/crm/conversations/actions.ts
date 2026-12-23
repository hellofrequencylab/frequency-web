'use server'

// Server actions for the unified Conversation Workspace (ADR-812, Phase 3). These write to the comms_*
// spine (the system of record): a staff reply or internal note, and the triage controls (status /
// priority / assignee, with an assignment-audit row on a handoff). Staff-gated on every call with the
// same gate the page uses. Outbound replies go through the durable outbox (enqueueEmail) with the
// per-conversation Reply-To so the member's reply threads straight back (ADR-812 Phase 2), and drop
// List-Unsubscribe because a 1:1 human reply is transactional, not bulk.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { isStaff } from '@/lib/core/roles'
import { createAdminClient } from '@/lib/supabase/admin'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { resolveSendGate, type SendGateReason } from '@/lib/comms/send-gate'
import { buildConversationReplyAddress, conversationSigningAvailable, CONVERSATION_SIGNING_UNAVAILABLE_COPY } from '@/lib/comms/reply-address'
import { conversationFrom } from '@/lib/comms/from-address'
import {
  getConversationById,
  appendConversationMessage,
  updateConversationFields,
  recordAssignment,
  newConversationMessageId,
  conversationScopeRef,
  type AppendMessageInput,
} from '@/lib/comms/conversations'
import { conversationBatchWindowMinutes, queueOutboundMessage } from '@/lib/comms/outbound-batch'
import { isRepeatedReply, readReplyThread, replyAttemptKey, replyMessageId } from '@/lib/comms/reply-thread'
import { sendReplyOnce } from '@/lib/comms/reply-once'
import { resolveSignature } from '@/lib/comms/signature'
import { bodyToHtml, renderReplyEmail } from '@/lib/comms/email-template'
import { conversationManageUrl } from '@/lib/comms/manage-emails-link'
import { withDisplayName } from '@/lib/comms/from-address'
import { type ConversationPriority } from '@/lib/comms/labels'
import { veraDraftReply, veraSummarize, veraSuggestTriage } from '@/lib/comms/vera-conversation'
import { startConversationMessage } from '@/lib/comms/conversation-compose'
import { matchContactByEmail } from '@/lib/crm/inbox'
import { canEmailContact } from '@/lib/crm/contact-consent'

const GATE = { min: 'janitor', staff: 'marketing' } as const

/** F5 SEAL (owner ruling 2026-07-25): a tenant Space's conversation may be read/written through THIS
 *  platform workspace only by web_role admin/janitor. A caller admitted via the marketing staff domain
 *  is limited to the PLATFORM lane (space_id null or the root space). Returns true when sealed. */
async function tenantLaneSealed(webRole: string | null | undefined, spaceId: string | null): Promise<boolean> {
  if (!spaceId) return false
  if (isStaff(webRole as Parameters<typeof isStaff>[0])) return false
  const { loadRootSpaceId } = await import('@/lib/spaces/store')
  return spaceId !== (await loadRootSpaceId())
}
const SEALED_COPY = "That conversation belongs to a Space's own CRM and needs the admin lens."


const GATE_REASON_COPY: Record<SendGateReason, string> = {
  ok: '',
  suppressed: "This address has bounced or marked us as spam, so we can't email it.",
  no_consent: "This person hasn't opted in to email, so we can't send.",
  pref_off: 'This person turned this kind of email off.',
  subject_muted: 'This person muted this topic.',
  frequency_deferred: 'This person is on a digest, so this will go out with their next batch.',
  frequency_cap: 'This person is at their email limit for now. Try again later.',
  error: 'Something went wrong checking their preferences. Try again in a moment.',
}

/** The conversational sending identity (a separate subdomain so 1:1 mail never rides bulk reputation). */
// 2026-09-05 (scan2 L3-01): the local builder is gone; `conversationFrom` is imported from
// lib/comms/from-address, which extracts the address out of EMAIL_FROM instead of nesting it and
// treats a blank EMAIL_CONVERSATION_FROM as unset (L3-02).

/** A profile's display name (for the "trail of senders" From line). Fail-safe: null. */
async function profileName(profileId: string): Promise<string | null> {
  try {
    const db = createAdminClient() as unknown as { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data } = await db.from('profiles').select('display_name').eq('id', profileId).maybeSingle()
    return (data?.display_name as string) ?? null
  } catch {
    return null
  }
}

/**
 * Reply to a conversation, or file an internal note. A note is appended and nothing is emailed. A public
 * reply: gate consent (when the counterpart is a member), enqueue the outbound email with the
 * per-conversation Reply-To + Message-ID, append the outbound message (mirrored to the CRM timeline), and
 * flip an open thread to `waiting` (mirrors support). Staff-gated.
 */
export async function sendConversationReply(input: {
  conversationId: string
  body: string
  isInternal?: boolean
}): Promise<ActionResult> {
  const { profileId: operatorId, webRole } = await requireAdmin(GATE.min, { staff: GATE.staff })
  const conversationId = (input.conversationId ?? '').trim()
  const body = (input.body ?? '').trim()
  if (!conversationId) return fail('Pick a conversation first.')
  if (!body) return fail(input.isInternal ? 'Write a note first.' : 'Write a reply first.')

  const conv = await getConversationById(conversationId)
  if (!conv) return fail('That conversation no longer exists.')
  if (await tenantLaneSealed(webRole, conv.spaceId)) return fail(SEALED_COPY)

  // INTERNAL NOTE: staff-only, never emailed, never mirrored to the member timeline.
  if (input.isInternal) {
    const noted = await appendConversationMessage({
      conversationId,
      direction: 'internal',
      authorKind: 'staff',
      authorId: operatorId,
      body,
      isInternal: true,
    })
    if (!noted) return fail('Could not save the note. Try again.')
    revalidatePath('/admin/crm/conversations')
    return ok()
  }

  // PUBLIC REPLY.
  if (!conv.externalEmail) return fail('We have no email address for this conversation.')
  // 2026-09-05 (scan2 L3-06): the per-thread Reply-To needs a signing secret; check BEFORE queueing or
  // enqueueing so a misconfigured server returns plain copy instead of a thrown 500 mid-send.
  if (!conversationSigningAvailable()) return fail(CONVERSATION_SIGNING_UNAVAILABLE_COPY)
  // A 1:1 human reply inside an active conversation is TRANSACTIONAL, not a marketing blast — the member (or
  // lead) is in a conversation with us, so they are opted in by that context. We gate it as `transactional`,
  // which sends past preferences/consent and is stopped ONLY by the hard suppression list (a bounced or
  // spam-flagged address is undeliverable — the one block we never override).
  if (conv.memberProfileId) {
    const gate = await resolveSendGate(conv.memberProfileId, 'email', 'transactional', { email: conv.externalEmail })
    if (!gate.allowed) return fail(GATE_REASON_COPY[gate.reason] || 'This send is blocked.')
  }

  const thread = await readReplyThread(conv.id)
  // The first request got through and its answer was lost. It is on the thread already.
  if (isRepeatedReply(thread, operatorId, body)) {
    revalidatePath('/admin/crm/conversations')
    return ok()
  }
  const attempt = replyAttemptKey(thread, conv.id, operatorId, body)

  const senderName = await profileName(operatorId)
  const signature = await resolveSignature(operatorId, senderName)
  const subject = replySubject(conv.subject)
  const from = conversationFrom(senderName)
  const storedHtml = bodyToHtml(body) // clean body for the thread + CRM mirror (no header/footer/signature)
  const mirror: AppendMessageInput['mirror'] =
    conv.ownerProfileId && (conv.memberProfileId || conv.contactId)
      ? {
          ownerProfileId: conv.ownerProfileId,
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
      conversationId,
      from,
      to: conv.externalEmail,
      body,
      html: storedHtml,
      signature,
      authorKind: 'staff',
      authorId: operatorId,
      externalMessageId: attempt ? replyMessageId(newConversationMessageId(conv.ref), conv.ref, attempt) : null,
      mirror,
    })
    if (!queued) return fail('Could not queue the reply. Try again.')
  } else {
    // IMMEDIATE (default): send the branded, signed email now (header/footer + signature), then record the
    // CLEAN outbound message (no chrome) on the thread + CRM timeline.
    const { html: emailHtml, text: emailText } = renderReplyEmail(body, signature, null, null, conversationManageUrl(conv.memberProfileId))
    const messageId = replyMessageId(newConversationMessageId(conv.ref), conv.ref, attempt)
    const problem = await sendReplyOnce({
      thread,
      attempt,
      messageId,
      email: {
        to: conv.externalEmail,
        from,
        // Platform lane: the Frequency wrapper stays; only the Reply-To is masked with the From's display
        // name so a mail client shows the operator, not the signed token (owner ruling 2026-10-12).
        replyTo: withDisplayName(from, buildConversationReplyAddress(conv.ref)),
        subject,
        html: emailHtml,
        text: emailText,
        // No List-Unsubscribe: a 1:1 human reply is transactional, not bulk (ADR-812 deliverability).
      },
      record: { conversationId: conv.id, authorKind: 'staff', authorId: operatorId, body, bodyHtml: storedHtml, mirror },
    })
    if (problem) return fail(problem)
  }

  // A public reply moves an active thread to "waiting" (on the member), mirroring support.
  if (conv.status === 'open' || conv.status === 'in_progress') {
    await updateConversationFields(conversationId, { status: 'waiting' })
  }

  revalidatePath('/admin/crm/conversations')
  return ok()
}

/**
 * Triage a conversation: change status / priority / assignee. A change of assignee also writes an
 * append-only assignment-audit row (the "trade" trail) and, when a handoff note is supplied, files it as
 * an internal note so the new assignee has context. Staff-gated.
 */
export async function setConversationTriage(input: {
  conversationId: string
  status?: string
  priority?: string
  assignedTo?: string | null
  handoffNote?: string | null
}): Promise<ActionResult> {
  const { profileId: operatorId, webRole } = await requireAdmin(GATE.min, { staff: GATE.staff })
  const conversationId = (input.conversationId ?? '').trim()
  if (!conversationId) return fail('Pick a conversation first.')

  const conv = await getConversationById(conversationId)
  if (!conv) return fail('That conversation no longer exists.')
  if (await tenantLaneSealed(webRole, conv.spaceId)) return fail(SEALED_COPY)

  const patch: { status?: string; priority?: string; assignedTo?: string | null } = {}
  if (input.status && input.status !== conv.status) patch.status = input.status
  if (input.priority) patch.priority = input.priority
  const assigneeChanged = input.assignedTo !== undefined && (input.assignedTo || null) !== conv.assignedTo
  if (assigneeChanged) patch.assignedTo = input.assignedTo || null

  if (Object.keys(patch).length === 0) return ok() // nothing to change

  const okUpdate = await updateConversationFields(conversationId, patch)
  if (!okUpdate) return fail('Could not update the conversation. Try again.')

  if (assigneeChanged) {
    await recordAssignment({
      conversationId,
      assignedTo: input.assignedTo || null,
      assignedBy: operatorId,
      reason: 'manual',
    })
    const note = (input.handoffNote ?? '').trim()
    if (note) {
      await appendConversationMessage({
        conversationId,
        direction: 'internal',
        authorKind: 'staff',
        authorId: operatorId,
        body: note,
        isInternal: true,
      })
    }
  }

  revalidatePath('/admin/crm/conversations')
  return ok()
}

// ── Vera seams (ADR-812 Phase 5) — quiet, optional AI affordances. Thin, staff-gated wrappers over the ONE
// shared conversation-AI (lib/comms/vera-conversation), so the platform and every per-Space CRM run the
// exact same drafting / summary / triage logic. Every output lands in a human-editable or reversible field;
// a human still runs the gated Send / triage.

/** Draft a reply with Vera — thin wrapper over the shared conversation-AI (lib/comms/vera-conversation),
 *  so the platform and every Space call the exact same logic. Staff-gated.
 *  GUARDED past the gate: an error thrown out of a server action trips the admin error boundary
 *  ("This view didn't load") and takes down the whole workspace (see email-studio's test-send catch for
 *  the same convention), so anything unexpected comes back as a typed fail() the composer renders inline.
 *  requireAdmin stays OUTSIDE the try — its redirect is control flow and must propagate. */
export async function draftConversationReply(conversationId: string): Promise<ActionResult<{ draft: string }>> {
  const { profileId, webRole } = await requireAdmin(GATE.min, { staff: GATE.staff })
  try {
    const conv = await getConversationById((conversationId ?? '').trim())
    if (conv && (await tenantLaneSealed(webRole, conv.spaceId))) return fail(SEALED_COPY)
    return await veraDraftReply((conversationId ?? '').trim(), profileId)
  } catch (err) {
    console.error('[conversations] draftConversationReply failed:', err)
    return fail('Vera could not draft a reply right now. The thread is fine. Try again in a moment.')
  }
}

/** One short summary of the thread (shared logic). Staff-gated; guarded like the draft. */
export async function summarizeConversation(conversationId: string): Promise<ActionResult<{ summary: string }>> {
  const { profileId, webRole } = await requireAdmin(GATE.min, { staff: GATE.staff })
  try {
    const conv = await getConversationById((conversationId ?? '').trim())
    if (conv && (await tenantLaneSealed(webRole, conv.spaceId))) return fail(SEALED_COPY)
    return await veraSummarize((conversationId ?? '').trim(), profileId)
  } catch (err) {
    console.error('[conversations] summarizeConversation failed:', err)
    return fail('Could not summarize right now. Try again in a moment.')
  }
}

/** Suggest a priority (changes nothing; the person applies it). Staff-gated; guarded like the draft. */
export async function suggestConversationTriage(
  conversationId: string,
): Promise<ActionResult<{ priority: ConversationPriority; reason: string }>> {
  const { profileId, webRole } = await requireAdmin(GATE.min, { staff: GATE.staff })
  try {
    const conv = await getConversationById((conversationId ?? '').trim())
    if (conv && (await tenantLaneSealed(webRole, conv.spaceId))) return fail(SEALED_COPY)
    return await veraSuggestTriage((conversationId ?? '').trim(), profileId)
  } catch (err) {
    console.error('[conversations] suggestConversationTriage failed:', err)
    return fail('Could not suggest a priority right now. Try again in a moment.')
  }
}

/** `Re:`-prefix the subject once (mirrors the CRM inbox composer). */
function replySubject(subject: string | null): string {
  const s = (subject ?? '').trim() || '(no subject)'
  return s.toLowerCase().startsWith('re:') ? s.slice(0, 200) : `Re: ${s}`.slice(0, 200)
}

// bodyToHtml comes from lib/comms/email-template.ts (EMAIL-023): one copy, palette ink.

/**
 * Start a NEW ticketed conversation with a member or contact and send the first message (the
 * new-outreach compose, ADR-821). The platform twin of startSpaceConversationAction: resolves the
 * PLATFORM-lane contact for the address (root lane wins), gates the send as LIFECYCLE (a fresh 1:1
 * operator note is relationship mail — not marketing, and not transactional, which is reserved for
 * replies inside an active thread), then delegates to the ONE shared compose primitive so the first
 * message rides the same pipeline replies do (reply-token, Message-ID, renderReplyEmail + signature,
 * batching). Staff-gated; the F5 seal is inherent (the platform lane is the only lane composed here).
 */
export async function startConversationAction(input: {
  email: string
  subject: string
  body: string
  /** Optional studio-compiled HTML from the site-wide email editor (Message Member path). */
  bodyHtml?: string | null
}): Promise<ActionResult<{ ref: string }>> {
  const { profileId: operatorId } = await requireAdmin(GATE.min, { staff: GATE.staff })
  const email = (input.email ?? '').trim().toLowerCase()
  const subject = (input.subject ?? '').trim().slice(0, 200)
  const body = (input.body ?? '').trim()
  if (!email || !email.includes('@')) return fail('Add a valid recipient email.')
  if (!subject) return fail('Add a subject line.')
  if (!body) return fail('Write your message first.')

  const counterpart = await matchContactByEmail(email)
  if (!counterpart) return fail("That email isn't a contact yet. Add them to the CRM first.")

  // Consent, two vocabularies composed: the CONTACT lane runs as 'transactional' (allowed unless
  // unsubscribed/suppressed; 'marketing' would demand an explicit opt-in and block legitimate
  // operator outreach), while a MEMBER's platform preference gates as 'lifecycle'. FAIL-CLOSED.
  const consent = await canEmailContact(email, 'transactional')
  if (!consent.allowed) return fail('This contact has unsubscribed, so this message cannot go out.')
  if (counterpart.profileId) {
    const gateResult = await resolveSendGate(counterpart.profileId, 'email', 'lifecycle', { email })
    if (!gateResult.allowed) return fail('This member has email turned off, so this message cannot go out.')
  }

  const senderName = await profileName(operatorId)
  const started = await startConversationMessage({
    ownerProfileId: operatorId,
    actorProfileId: operatorId,
    actorAuthorKind: 'staff',
    from: conversationFrom(senderName),
    signature: await resolveSignature(operatorId, senderName),
    email,
    contactId: counterpart.contactId,
    profileId: counterpart.profileId,
    spaceId: null,
    subject,
    body,
    bodyHtml: input.bodyHtml ?? null,
    metadata: { source: 'admin_console' },
  })
  if (!started) return fail('Could not send that. Try again.')

  revalidatePath('/admin/crm/conversations')
  return ok({ ref: started.ref })
}
