'use server'

// Space-scoped Conversation Workspace actions (ADR-812) — the per-tenant sibling of the platform
// app/(main)/admin/crm/conversations/actions.ts. A space MANAGER (not platform staff) works the ticketed
// threads that belong to THEIR space: reply as the space, add an internal note, and triage
// (status / priority / assign / trade). Every action re-runs the space-manage gate AND a hard tenancy
// check (the conversation's space_id must equal this space), so a manager can never touch another space's
// thread. Reply routing (conversational From + per-conversation Reply-To + Message-ID + append) mirrors the
// platform action exactly; only the GATE (space-manage instead of requireAdmin) and the tenancy check differ.

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { saveConversationFollowUp, finishConversationFollowUp } from '@/lib/crm/space-conversation-follow-up'
import { escapeLike } from '@/lib/search-sanitize'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { canEmailContact } from '@/lib/crm/contact-consent'
import { canAddSpaceContact } from '@/lib/crm/contact-allowance'
import { fireSpaceTrigger } from '@/lib/spaces/drip-enroll'
import { isContactTopicMuted } from '@/lib/comms/contact-preferences'
import { conversationSigningAvailable, CONVERSATION_SIGNING_UNAVAILABLE_COPY } from '@/lib/comms/reply-address'
import { buildSpaceConversationReplyAddress, spaceReplyAliasReady } from '@/lib/comms/tenant-reply-alias'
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
import { conversationBatchWindowMinutes, queueOutboundMessage } from '@/lib/comms/outbound-batch'
import { isRepeatedReply, readReplyThread, replyAttemptKey, replyMessageId } from '@/lib/comms/reply-thread'
import { sendReplyOnce } from '@/lib/comms/reply-once'
import { inquiryReplySource } from '@/lib/concierge/reply-source'
import { brandSignature } from '@/lib/comms/signature'
import { startConversationMessage, resolveSpaceConversationSender, brandSenderUnavailable } from '@/lib/comms/conversation-compose'
import { bodyToHtml, renderReplyEmail } from '@/lib/comms/email-template'
import { conversationManageUrl } from '@/lib/comms/manage-emails-link'
import { resolveSpaceEmailBrand } from '@/lib/comms/email-brand'
import { withDisplayName } from '@/lib/comms/from-address'
import { listSpaceAssignableAgents } from '@/lib/comms/workspace'
import { CONVERSATION_STATUSES, CONVERSATION_PRIORITIES, type ConversationPriority } from '@/lib/comms/labels'
import { veraDraftReply, veraSummarize, veraSuggestTriage } from '@/lib/comms/vera-conversation'
import { readOfferTimes } from '@/lib/messages/offer-times-read'
import { veraReplyDraft } from '@/lib/ai/reply-draft'
import type { ReplyDraft } from '@/lib/ai/reply-draft-core'
import { listBookableServices } from '@/lib/spaces/booking'
import { getWorkspaceThread } from '@/lib/comms/workspace'
import { envFlag } from '@/lib/env/string'
import { isBlockedBetween } from '@/lib/blocking'
import { makeChatToken } from '@/lib/comms/chat-token'
import { loadSupportChatHistory, type ChatMessage } from '@/lib/comms/support-chat'

interface SpaceGate {
  space: NonNullable<Awaited<ReturnType<typeof getVisibleSpaceBySlug>>>
  spaceId: string
  slug: string
  brandName: string
  ownerProfileId: string | null
  viewerProfileId: string
}

/** Re-run the space-manage gate. Returns the resolved space context or an error message. */
async function gateSpace(slug: string, needsCrm = false): Promise<{ gate: SpaceGate } | { error: string }> {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null
  if (!viewerProfileId) return { error: 'Sign in to continue.' }
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return { error: 'We could not find that space.' }
  const { canManage } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage) return { error: 'You do not manage this space.' }
  const caps = await getSpaceCapabilities(space, viewerProfileId, { freshMembership: true })
  if (space.status !== 'active' || !isConsoleSpaceType(space.type) || !caps.canEditProfile ||
      !await spaceFunctionAccessLive(space, 'inbox', caps.role, space.plan)) {
    return { error: 'You need Inbox access to work with this conversation.' }
  }
  if (needsCrm) {
    if (!await spaceFunctionAccessLive(space, 'crm', caps.role, space.plan)) {
      return { error: 'You need CRM access to add a follow-up in this Space.' }
    }
  }
  return {
    gate: {
      space,
      spaceId: space.id,
      slug: space.slug ?? slug,
      brandName: space.brandName ?? space.name,
      ownerProfileId: space.ownerProfileId ?? null,
      viewerProfileId,
    },
  }
}

/** gateSpace + load the conversation + tenancy-check it belongs to this space. */
async function gateConversation(
  slug: string,
  conversationId: string,
  needsCrm = false,
): Promise<{ gate: SpaceGate; conv: ConversationRow } | { error: string }> {
  const gated = await gateSpace(slug, needsCrm)
  if ('error' in gated) return gated
  const conv = await getConversationById((conversationId ?? '').trim())
  if (!conv) return { error: 'That conversation no longer exists.' }
  // TENANCY: fail-closed unless the thread is this space's own.
  if (conv.spaceId !== gated.gate.spaceId) return { error: 'That conversation is not in this space.' }
  return { gate: gated.gate, conv }
}

// spaceConversationFrom moved to the shared compose module (ADR-822): one From identity for every
// space-side compose surface.

/** Reply to (or add an internal note on) a conversation this space owns. */
export async function sendSpaceConversationReplyAction(
  slug: string,
  input: { conversationId: string; body: string; isInternal?: boolean },
): Promise<ActionResult> {
  const gated = await gateConversation(slug, input.conversationId)
  if ('error' in gated) return fail(gated.error)
  const { gate, conv } = gated

  const body = (input.body ?? '').trim()
  if (!body) return fail(input.isInternal ? 'Write a note first.' : 'Write a reply first.')

  if (input.isInternal) {
    const noted = await appendConversationMessage({
      conversationId: conv.id,
      direction: 'internal',
      authorKind: 'staff',
      authorId: gate.viewerProfileId,
      body,
      isInternal: true,
    })
    if (!noted) return fail('Could not save the note. Try again.')
    revalidatePath(`/spaces/${slug}/crm/conversations`)
    return ok()
  }

  if (!conv.externalEmail) return fail('We have no email address for this conversation.')
  // Tenant reply aliases switched on without a receiving domain (EMAIL-013): refuse before anything is
  // queued or recorded, the same rule compose follows.
  if (!spaceReplyAliasReady(gate.spaceId)) return fail('Replies for this Space are not set up yet. Nothing was sent.')
  // External contacts can opt out at the address or Space level even without a member account.
  // Keep the internal-note path separate. This check runs again on every send attempt.
  const permission = await canEmailContact(conv.externalEmail, 'transactional', gate.spaceId)
  if (!permission.allowed) return fail('This address cannot receive email from this Space. Nothing was sent.')
  if (conv.memberProfileId) {
    // A 1:1 reply in an active conversation is transactional — send unless the address is hard-suppressed.
    const gateResult = await resolveSendGate(conv.memberProfileId, 'email', 'transactional', { email: conv.externalEmail })
    if (!gateResult.allowed) return fail('This address has bounced or marked us as spam, so this reply cannot go out.')
  }

  const thread = await readReplyThread(conv.id)
  // Space replies are sent as one brand. A second operator can be rescuing a
  // teammate's failed save. Keep the actual author's ID on the recorded message,
  // but compare the most recent public reply regardless of which seat wrote it.
  if (!thread) return fail('Could not check previous replies. Nothing was sent. Try again.')
  if (isRepeatedReply(thread, thread.latest?.author_id ?? gate.viewerProfileId, body)) {
    revalidatePath(`/spaces/${slug}/crm/conversations`)
    return ok()
  }
  const attempt = replyAttemptKey(thread, conv.id, 'space:' + gate.spaceId, body)

  let from: string
  let identityId: string | null
  try {
    ;({ from, identityId } = await resolveSpaceConversationSender(gate.spaceId, gate.brandName))
  } catch (err) {
    return fail(brandSenderUnavailable(err))
  }
  // The Space reply's From is the BRAND, so the signature must be the brand's, not the acting manager's
  // personal saved signature (which resolveSignature would return). Use the brand-scoped helper.
  const signature = brandSignature(gate.brandName)
  // Someone who asked through Concierge learns whether a published answer or a person replied.
  const source = conv.relayInquiry
    ? await inquiryReplySource({ ...gate.space, slug: gate.slug }, gate.brandName, body)
    : null
  const subject = replySubject(conv.subject)
  const storedHtml = bodyToHtml(body) // clean body for the thread + CRM mirror
  const mirror: AppendMessageInput['mirror'] =
    conv.memberProfileId || conv.contactId
      ? {
          ownerProfileId: gate.ownerProfileId ?? gate.viewerProfileId,
          subjectKind: conv.memberProfileId ? 'profile' : 'contact',
          subjectId: (conv.memberProfileId ?? conv.contactId)!,
          spaceId: gate.spaceId,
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
      identityId,
      to: conv.externalEmail,
      body,
      html: storedHtml,
      // A burst becomes one email with one signature, so it names the person and never a single source.
      signature: source ? `${signature}\nA person at ${gate.brandName} wrote this reply.` : signature,
      authorKind: 'staff',
      authorId: gate.viewerProfileId,
      externalMessageId: attempt ? replyMessageId(newConversationMessageId(conv.ref), conv.ref, attempt) : null,
      mirror,
    })
    if (!queued) return fail('Could not queue the reply. Try again.')
  } else {
    // 2026-09-05 (scan2 L3-06, ADR-1212): the reply-to is signed; in production without the secret the
    // builder throws from inside the send. Check first and answer in member-safe copy.
    if (!conversationSigningAvailable()) return fail(CONVERSATION_SIGNING_UNAVAILABLE_COPY)
    // A Space reply wears the Space's brand (owner ruling 2026-10-12, LIVE-898); the resolver is null
    // on a read fault, which renders the plain wrapper rather than refusing the reply.
    const brand = await resolveSpaceEmailBrand(gate.spaceId)
    const { html: emailHtml, text: emailText } = renderReplyEmail(body, source ? `${signature}\n${source.line}` : signature, brand, null, conversationManageUrl(conv.memberProfileId))
    const messageId = replyMessageId(newConversationMessageId(conv.ref), conv.ref, attempt)
    const problem = await sendReplyOnce({
      thread,
      attempt,
      messageId,
      email: {
        to: conv.externalEmail,
        from,
        // The From's display name masks the signed per-thread alias (EMAIL-013); the alias rides underneath.
        replyTo: withDisplayName(from, await buildSpaceConversationReplyAddress(conv.ref, gate.spaceId)),
        subject,
        html: emailHtml,
        text: emailText,
      },
      record: {
        conversationId: conv.id,
        authorKind: 'staff',
        authorId: gate.viewerProfileId,
        body,
        bodyHtml: storedHtml,
        metadata: source?.metadata ?? null,
        mirror,
      },
    })
    if (problem) return fail(problem)
  }

  // Inquiry lifecycle is driven by the recorded human message in PostgreSQL.
  // A queued batch stays open until the drain records the actual outbound send.
  if (!conv.relayInquiry && (conv.status === 'open' || conv.status === 'in_progress')) {
    await updateConversationFields(conv.id, { status: 'waiting' })
  }
  revalidatePath(`/spaces/${slug}/crm/conversations`)
  return ok()
}

/** Is this thread a site message? An email thread is answered by email only: a chat
 *  reply on one would be stored as sent and never reach anybody. */
async function isSiteMessage(conv: ConversationRow): Promise<boolean> {
  const { data } = await createAdminClient().from('comms_conversations').select('channel').eq('id', conv.id).maybeSingle()
  return data?.channel === 'in_app'
}
const NOT_A_SITE_MESSAGE = 'This conversation is not a site message.'

/** The messages of a site message this Space owns (LIVE-4723). The staff version of this action sends anyone
 *  who is not Frequency staff to the Feed, so a Space owner could not open the thread at all. */
export async function loadSpaceLiveChatAction(
  slug: string,
  input: { conversationId: string },
): Promise<ActionResult<{ messages: ChatMessage[] }>> {
  const gated = await gateConversation(slug, input.conversationId)
  if ('error' in gated) return fail(gated.error)
  if (!await isSiteMessage(gated.conv)) return fail(NOT_A_SITE_MESSAGE)
  const { ref } = gated.conv
  return ok({ messages: await loadSupportChatHistory({ ref, token: makeChatToken(ref) }) })
}

/** Answer a site message as the Space. It lands in the person's Frequency inbox; no email goes out. */
export async function sendSpaceLiveChatReplyAction(
  slug: string,
  input: { conversationId: string; body: string },
): Promise<ActionResult<ChatMessage>> {
  const gated = await gateConversation(slug, input.conversationId)
  if ('error' in gated) return fail(gated.error)
  if (!await isSiteMessage(gated.conv)) return fail(NOT_A_SITE_MESSAGE)
  const { gate, conv } = gated
  const body = (input.body ?? '').trim().slice(0, 4000)
  if (!body) return fail('Write a reply first.')
  if (conv.memberProfileId && await isBlockedBetween(gate.viewerProfileId, conv.memberProfileId)) {
    return fail('You cannot message this person. Nothing was sent.')
  }
  const out = await appendConversationMessage({
    conversationId: conv.id,
    direction: 'outbound',
    authorKind: 'staff',
    authorId: gate.viewerProfileId,
    body,
    channel: 'in_app',
    mirror: conv.memberProfileId || conv.contactId
      ? {
          ownerProfileId: gate.ownerProfileId ?? gate.viewerProfileId,
          subjectKind: conv.memberProfileId ? 'profile' : 'contact',
          subjectId: (conv.memberProfileId ?? conv.contactId)!,
          spaceId: gate.spaceId,
          subject: conv.subject,
          scope: conversationScopeRef(conv),
        }
      : null,
  })
  if (!out || !('id' in out)) return fail('Could not send. Try again.')
  if (!conv.relayInquiry && (conv.status === 'open' || conv.status === 'in_progress')) {
    await updateConversationFields(conv.id, { status: 'waiting' })
  }
  revalidatePath(`/spaces/${slug}/crm/conversations`)
  return ok({ id: out.id, author: 'staff', body, at: new Date().toISOString() })
}

/** Does the person being handed a conversation hold Inbox on this Space right now? This is a check on
 *  the ASSIGNEE, read fresh. The caller's own right to act is gateConversation, at the top of the action. */
async function assigneeHoldsInbox(
  space: NonNullable<Awaited<ReturnType<typeof getVisibleSpaceBySlug>>>,
  profileId: string,
): Promise<boolean> {
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  return caps.canEditProfile && (await spaceFunctionAccessLive(space, 'inbox', caps.role, space.plan))
}

/** Triage a conversation this space owns: status / priority / assignee (+ optional handoff note). The
 *  assignee must be one of THIS space's own team (tenancy on the trade). */
export async function setSpaceConversationTriageAction(
  slug: string,
  input: {
    conversationId: string
    status?: string
    priority?: string
    assignedTo?: string | null
    handoffNote?: string | null
  },
): Promise<ActionResult> {
  const gated = await gateConversation(slug, input.conversationId)
  if ('error' in gated) return fail(gated.error)
  const { gate, conv } = gated

  // Validate status/priority against the known enums so a crafted request can't reach the DB check.
  if (input.status && !CONVERSATION_STATUSES.includes(input.status as (typeof CONVERSATION_STATUSES)[number])) {
    return fail('Unknown status.')
  }
  if (input.priority && !CONVERSATION_PRIORITIES.includes(input.priority as (typeof CONVERSATION_PRIORITIES)[number])) {
    return fail('Unknown priority.')
  }

  const patch: { status?: string; priority?: string; assignedTo?: string | null } = {}
  if (input.status && input.status !== conv.status) patch.status = input.status
  if (input.priority) patch.priority = input.priority
  const assigneeChanged = input.assignedTo !== undefined && (input.assignedTo || null) !== conv.assignedTo
  if (assigneeChanged) {
    // TENANCY on the trade: only this space's own team may receive the assignment.
    if (input.assignedTo) {
      const agents = await listSpaceAssignableAgents(gate.spaceId, gate.ownerProfileId)
      if (!agents.some((a) => a.id === input.assignedTo)) return fail('You can only assign to your own team.')
      if (!(await assigneeHoldsInbox(gate.space, input.assignedTo))) return fail('Choose a teammate with Inbox access.')
    }
    patch.assignedTo = input.assignedTo || null
  }
  if (Object.keys(patch).length === 0) return ok()

  const okUpdate = await updateConversationFields(conv.id, patch, { spaceId: gate.spaceId, assignedTo: conv.assignedTo })
  if (!okUpdate) return fail('Could not update the conversation. Try again.')

  if (assigneeChanged) {
    await recordAssignment({ conversationId: conv.id, assignedTo: input.assignedTo || null, assignedBy: gate.viewerProfileId, reason: 'manual' })
    const note = (input.handoffNote ?? '').trim()
    if (note) {
      await appendConversationMessage({
        conversationId: conv.id,
        direction: 'internal',
        authorKind: 'staff',
        authorId: gate.viewerProfileId,
        body: note,
        isInternal: true,
      })
    }
  }
  revalidatePath(`/spaces/${slug}/crm/conversations`)
  return ok()
}

// ── Vera seams (ADR-812 Phase 5), space-scoped — thin wrappers over the ONE shared conversation-AI
// (lib/comms/vera-conversation), the exact same logic the platform CRM calls. Each gates through
// gateConversation (space-manage + hard tenancy on the thread's space_id) BEFORE handing the shared logic
// the tenancy-checked conv.id, so a manager can only ask Vera about their own space's threads. An edit to
// the shared module changes both surfaces at once.

/** Draft a reply with Vera for a conversation this space owns (lands in the composer for a human to send). */
export async function draftSpaceConversationReplyAction(
  slug: string,
  conversationId: string,
): Promise<ActionResult<{ draft: string }>> {
  const gated = await gateConversation(slug, conversationId)
  if ('error' in gated) return fail(gated.error)
  return veraDraftReply(gated.conv.id, gated.gate.viewerProfileId)
}

/** EMAIL-160 (plan 5.2): Vera writes a reply the owner reads in Messages and taps to send, or says the message
 *  is the owner's to answer. Only the thread (no private notes) and the Space's own facts: about, active
 *  services with prices, real open times. Sends nothing; Send goes through sendSpaceConversationReplyAction. */
export async function writeSpaceConversationReplyAction(
  slug: string,
  conversationId: string,
): Promise<ActionResult<ReplyDraft>> {
  if (!envFlag('MESSAGES_VERA_REPLY_ENABLED')) return fail('Vera replies are not on yet.')
  const gated = await gateConversation(slug, conversationId)
  if ('error' in gated) return fail(gated.error)
  const { gate, conv } = gated
  const [thread, services, offer] = await Promise.all([
    getWorkspaceThread(conv.id),
    listBookableServices(gate.spaceId).catch(() => []),
    readOfferTimes({ id: gate.spaceId, slug: gate.slug }),
  ])
  if (!thread) return fail('That conversation no longer exists.')
  const said = thread.messages
    .filter((m) => !m.isInternal && (m.direction === 'inbound' || m.direction === 'outbound'))
    .map((m) => ({ from: m.direction === 'inbound' ? ('them' as const) : ('us' as const), body: m.body }))
  if (said.length === 0 || said[said.length - 1].from !== 'them') return fail('Nothing here is waiting on a reply.')
  const price = (cents: number | null) => (cents == null ? 'free' : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`)
  const draft = await veraReplyDraft(
    {
      spaceName: gate.brandName,
      about: gate.space.about ?? gate.space.tagline ?? null,
      services: services.map((s) => ({ name: s.name, price: price(s.priceCents), minutes: s.durationMinutes || null })),
      openTimes: 'error' in offer ? null : offer.text,
      thread: said,
    },
    { profileId: gate.viewerProfileId, spaceId: gate.spaceId },
  )
  return draft ? ok(draft) : fail('Vera could not write this one. Open it and reply yourself.')
}

/** BOOK-022: three real open times with book links, for the owner to add to the reply they are writing.
 *  Built from the Space's own open slots (lib/messages/offer-times.ts), never by a model, and never sent
 *  from here: it lands in the reply box and the owner sends it. Same gate as every action in this file. */
export async function offerTimesSpaceConversationAction(
  slug: string,
  conversationId: string,
): Promise<ActionResult<{ text: string }>> {
  const gated = await gateConversation(slug, conversationId)
  if ('error' in gated) return fail(gated.error)
  const offer = await readOfferTimes({ id: gated.gate.spaceId, slug: gated.gate.slug })
  return 'error' in offer ? fail(offer.error) : ok({ text: offer.text })
}

/** One short summary of a conversation this space owns (a skim aid; never sent). */
export async function summarizeSpaceConversationAction(
  slug: string,
  conversationId: string,
): Promise<ActionResult<{ summary: string }>> {
  const gated = await gateConversation(slug, conversationId)
  if ('error' in gated) return fail(gated.error)
  return veraSummarize(gated.conv.id, gated.gate.viewerProfileId)
}

/** Suggest a priority for a conversation this space owns (changes nothing; the person applies it). */
export async function suggestSpaceConversationTriageAction(
  slug: string,
  conversationId: string,
): Promise<ActionResult<{ priority: ConversationPriority; reason: string }>> {
  const gated = await gateConversation(slug, conversationId)
  if ('error' in gated) return fail(gated.error)
  return veraSuggestTriage(gated.conv.id, gated.gate.viewerProfileId)
}

/** Resolve one of THIS space's own contacts by email (space_id-pinned). Returns the contact + linked
 *  member profile, or null when the address is not a contact of this space. */
async function resolveSpaceCounterpart(
  spaceId: string,
  email: string,
): Promise<{ contactId: string; profileId: string | null } | null> {
  const needle = email.trim().toLowerCase()
  if (!needle) return null
  try {
    const db = createAdminClient()
    const { data } = await db
      .from('contacts')
      .select('id, profile_id')
      .eq('space_id', spaceId)
      // escapeLike: `_`/`%` in an email are ILIKE wildcards — an address like `a_b@x.com` must not bind
      // to `axb@x.com` (wrong contact → wrong thread).
      .ilike('email', escapeLike(needle))
      .limit(1)
      .maybeSingle()
    if (!data) return null
    return { contactId: String(data.id), profileId: data.profile_id ?? null }
  } catch {
    return null
  }
}

/** Create the contact row a first direct message needs when the address is new to this Space. Returns
 *  null when the Space's contact allowance is spent or the insert fails, so the caller can say so. */
async function createSpaceCounterpart(
  spaceId: string,
  email: string,
): Promise<{ contactId: string; profileId: string | null } | null> {
  try {
    if (!(await canAddSpaceContact(spaceId))) return null
    const db = createAdminClient()
    const nowIso = new Date().toISOString()
    const { data: inserted, error } = await db
      .from('contacts')
      .insert({
        space_id: spaceId,
        email,
        consent_state: 'unknown',
        source: 'space_console',
        first_seen_at: nowIso,
        last_seen_at: nowIso,
        updated_at: nowIso,
      })
      .select('id, profile_id')
      .maybeSingle()
    // SCAN-1003: a unique-key race (a double send, or the contact arriving between the lookup and this insert)
    // is not a full contact list. Re-read the contact that won, as ensureSpaceContact does for the inbox.
    if (error?.code === '23505') return await resolveSpaceCounterpart(spaceId, email)
    if (!inserted) return null
    const contactId = String(inserted.id)
    // AUTOMATION TRIGGER (ADR-561): a contact just entered this Space's CRM. Fire-and-forget; it never throws.
    void fireSpaceTrigger(spaceId, 'contact.created', { contactId })
    return { contactId, profileId: inserted.profile_id ?? null }
  } catch {
    return null
  }
}

/** Start a NEW ticketed conversation with one of this space's members/contacts, and send the first
 *  message as the space. Seeds the space's Conversations console (the reply-able 1:1 path). */
export async function startSpaceConversationAction(
  slug: string,
  input: { email: string; subject: string; body: string },
): Promise<ActionResult<{ ref: string }>> {
  const gated = await gateSpace(slug)
  if ('error' in gated) return fail(gated.error)
  const { gate } = gated

  const email = (input.email ?? '').trim().toLowerCase()
  const subject = (input.subject ?? '').trim().slice(0, 200)
  const body = (input.body ?? '').trim()
  if (!email || !email.includes('@')) return fail('Add a valid recipient email.')
  if (!subject) return fail('Add a subject line.')
  if (!body) return fail('Write your message first.')

  // A direct message to someone new is how a contact enters a CRM (owner ruling 2026-10-12: "do I have
  // to have a contact linked to send a single direct message?"). An unknown address becomes a contact
  // of THIS Space on send, as a lead with consent 'unknown' (ADR-099: never auto-subscribed), metered by
  // the space_crm allowance like every other new row (ADR-917). The consent and mute gates below still
  // run against the new row, so a suppressed or unsubscribed address is refused exactly as before.
  const counterpart =
    (await resolveSpaceCounterpart(gate.spaceId, email)) ?? (await createSpaceCounterpart(gate.spaceId, email))
  if (!counterpart) return fail('Your contact list is full, so this address cannot be added. Free a seat or raise your plan.')

  // Consent (CRM audit F6, both halves): a Space starting outreach honors THIS SPACE's own consent
  // lane — the tenant contact's consent_state, the per-space suppression, and the per-space topic
  // mute — exactly like the Space campaign path (lib/spaces/email.ts). Two vocabularies compose
  // here: the CONTACT lane check runs as 'transactional' (allowed unless unsubscribed/suppressed —
  // 'marketing' would demand an explicit opt-in and silently block legitimate operator outreach to a
  // known contact), while a MEMBER's platform preference gates as 'lifecycle' (relationship mail, the
  // same classification leader-send uses — never 'transactional', which is reserved for replies
  // inside an active thread). The per-space 'marketing' topic mute still applies. FAIL-CLOSED.
  const spaceConsent = await canEmailContact(email, 'transactional', gate.spaceId)
  if (!spaceConsent.allowed) return fail('This contact has unsubscribed from this space, so this message cannot go out.')
  if (await isContactTopicMuted({ email, spaceId: gate.spaceId, topic: 'marketing' })) {
    return fail('This contact muted this kind of message, so it cannot go out.')
  }
  // A member who has turned email off entirely (their platform-level preference) is also honored,
  // and so is a member who muted THIS Space in /settings: the Space is named as the subject, which
  // is the only way the gate consults that mute (meta-scan B9 D2).
  if (counterpart.profileId) {
    const gateResult = await resolveSendGate(counterpart.profileId, 'email', 'lifecycle', {
      email,
      subject: { subjectType: 'space', subjectId: gate.spaceId },
    })
    if (!gateResult.allowed) return fail('This member has email turned off, so this message cannot go out.')
  }

  // The shared compose primitive (ADR-821): open the ticket + send the first message through the ONE
  // pipeline replies use — reply-token, Message-ID, renderReplyEmail + brand signature, batching.
  let sender: { from: string; identityId: string | null }
  try {
    sender = await resolveSpaceConversationSender(gate.spaceId, gate.brandName)
  } catch (err) {
    return fail(brandSenderUnavailable(err))
  }
  const started = await startConversationMessage({
    ownerProfileId: gate.ownerProfileId ?? gate.viewerProfileId,
    actorProfileId: gate.viewerProfileId,
    actorAuthorKind: 'staff',
    from: sender.from,
    identityId: sender.identityId,
    signature: brandSignature(gate.brandName),
    email,
    contactId: counterpart.contactId,
    profileId: counterpart.profileId,
    spaceId: gate.spaceId,
    subject,
    body,
    metadata: { source: 'space_console' },
  })
  if (!started) return fail('Could not send that. Try again.')

  revalidatePath(`/spaces/${slug}/crm/conversations`)
  return ok({ ref: started.ref })
}

/** `Re:`-prefix the subject once. */
function replySubject(subject: string | null): string {
  const s = (subject ?? '').trim() || '(no subject)'
  return s.toLowerCase().startsWith('re:') ? s.slice(0, 200) : `Re: ${s}`.slice(0, 200)
}

// bodyToHtml comes from lib/comms/email-template.ts (EMAIL-023): one copy, palette ink.

// authz-ok: gateConversation checks manager, CRM access and thread ownership. The contact
// must still match the one displayed when the manager reviewed the proposed follow-up.
export async function addSpaceConversationFollowUp(
  slug: string,
  conversationId: string,
  reviewedContactId: string,
  input: { dealId: string | null; days: number; assigneeId?: string; previousId?: string | null },
): Promise<ActionResult<{ existing: boolean }>> {
  if (!input || typeof conversationId !== 'string') return fail('Choose a conversation first.')
  const gated = await gateConversation(slug, conversationId, true)
  if ('error' in gated) return fail(gated.error)
  const { gate, conv } = gated
  if (!conv.contactId || conv.contactId !== reviewedContactId) return fail('The contact changed. Refresh before adding a follow-up.')
  let assigneeId = gate.viewerProfileId
  if (input.assigneeId !== undefined && input.assigneeId !== gate.viewerProfileId) {
    const agents = await listSpaceAssignableAgents(gate.spaceId, gate.ownerProfileId)
    const agent = agents.find(person => person.id === input.assigneeId)
    if (!agent) return fail('Choose an active teammate in this Space.')
    const caps = await getSpaceCapabilities(gate.space, agent.id, { freshMembership: true })
    if (!caps.canEditProfile || !await spaceFunctionAccessLive(gate.space, 'inbox', caps.role, gate.space.plan) ||
        !await spaceFunctionAccessLive(gate.space, 'crm', caps.role, gate.space.plan)) {
      return fail('This teammate cannot access the conversation. Choose another person.')
    }
    assigneeId = agent.id
  }
  const result = await saveConversationFollowUp(
    { ...gate, assigneeId, contactId: conv.contactId, conversationId: conv.id, ref: conv.ref, timeZone: gate.space.timeZone },
    input,
  )
  if ('data' in result) {
    refreshFollowUp(gate.slug)
    if (input.dealId) revalidatePath(`/spaces/${gate.slug}/crm/deals/${input.dealId}`)
  }
  return result
}

function refreshFollowUp(slug: string) {
  for (const path of ['settings/today', 'settings/todos', 'settings/calendar', 'crm', 'crm/conversations']) {
    revalidatePath(`/spaces/${slug}/${path}`)
  }
}

// authz-ok: the Space owner/editor, CRM, contact and thread gates run again on every attempt.
// The store also checks the original assignee and the exact version the operator reviewed.
export async function completeSpaceConversationFollowUp(
  slug: string, conversationId: string, reviewedContactId: string,
  input: { taskId: string; updatedAt: string },
): Promise<ActionResult> {
  if (!input || typeof input.taskId !== 'string' || typeof input.updatedAt !== 'string' || typeof conversationId !== 'string') {
    return fail('Choose a follow-up first.')
  }
  const gated = await gateConversation(slug, conversationId, true)
  if ('error' in gated) return fail(gated.error)
  const { gate, conv } = gated
  if (!conv.contactId || conv.contactId !== reviewedContactId) return fail('The contact changed. Refresh to continue.')
  const result = await finishConversationFollowUp({
    spaceId: gate.spaceId, slug: gate.slug, contactId: conv.contactId, conversationId: conv.id,
    viewerProfileId: gate.viewerProfileId,
  }, input)
  if ('data' in result) {
    refreshFollowUp(gate.slug)
    revalidatePath('/spaces/[slug]/crm/deals/[id]', 'page')
  }
  return result
}
