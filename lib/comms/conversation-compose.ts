// CONVERSATION COMPOSE — the ONE shared primitive for starting a NEW ticketed conversation with a
// first outbound message (new-outreach compose, ADR-821). The platform Conversations workspace and
// the per-Space console both delegate here, so a fresh 1:1 outreach gets exactly the reply pipeline
// a reply gets: the per-conversation Reply-To (the reply comes back as the same ticket), a stamped
// Message-ID, the shared renderReplyEmail template + signature (or a studio-compiled HTML body when
// the caller composed one in the site-wide email editor), and the batch window (a burst of sends
// coalesces exactly like replies do). Server-only; NOT 'use server' (mirrors lib/comms/leader-send).
//
// AUTHZ + CONSENT LIVE AT THE CALL SITE: the platform action gates requireAdmin + the lifecycle send
// gate; the space action gates space-manage + the tenant consent lane. This primitive trusts its
// caller exactly like appendConversationMessage does.
// authz-delegated: caller-gated compose primitive (ADR-274) — both call sites (the platform and
// space conversations actions) authenticate the operator and run the consent gates before calling;
// every write is bound to the conversation the caller opened.

import { enqueueEmail } from '@/lib/email'
import {
  openOrGetConversation,
  appendConversationMessage,
  newConversationMessageId,
  type AppendMessageInput,
} from '@/lib/comms/conversations'
import type { InteractionScopeRef } from '@/lib/crm/interactions'
import { conversationSigningAvailable } from '@/lib/comms/reply-address'
import { buildSpaceConversationReplyAddress, spaceReplyAliasReady } from './tenant-reply-alias'
import { bodyToHtml, renderReplyEmail } from '@/lib/comms/email-template'
import { conversationManageUrl } from '@/lib/comms/manage-emails-link'
import { conversationBatchWindowMinutes, queueOutboundMessage } from '@/lib/comms/outbound-batch'
import { conversationFrom, withDisplayName } from '@/lib/comms/from-address'
import { resolveEmailOrigin, resolveSpaceEmailBrand } from '@/lib/comms/email-brand'
import { resolveSpaceEmailDefaultIdentity } from '@/lib/spaces/email-domain-onboarding'

// SINGLE-SOURCE sentinel (check:crm-parity): the compose block below — open conversation + reply
// address + first outbound — must never be re-inlined into a surface.
// sentinel:conversation-compose-pipeline

/** The Space's conversational sending identity: the brand name on the verified conversational
 *  address. Shared by every space-side compose surface (the console dialog + the member composer). */
// 2026-09-05 (scan2 L3-01): the brand form of the shared From helper (no "via Frequency" suffix, the
// address extracted from EMAIL_FROM rather than nested inside it, blank env treated as unset).
export function spaceConversationFrom(brandName: string): string {
  return conversationFrom(brandName, { via: false })
}

/** The From a Space's conversations actually send with: the owner's chosen Individual conversations
 *  sender on their own verified domain (EMAIL-011/012), else spaceConversationFrom. Resolved fresh
 *  against plan and provider verification; THROWS member-safe copy when the chosen sender is held, so
 *  the caller refuses rather than quietly switching a thread back to the Frequency address. */
export async function resolveSpaceConversationFrom(spaceId: string, brandName: string): Promise<string> {
  return (await resolveSpaceConversationSender(spaceId, brandName)).from
}

/** The same resolution, with the custom identity's id when the From is one (SCAN-828): a reply held in
 *  the batch window carries that id so the flush can resolve the sender AGAIN at send time; a Frequency
 *  or Space-inbox From carries null and the flush sends it as stamped. */
export async function resolveSpaceConversationSender(
  spaceId: string, brandName: string,
): Promise<{ from: string; identityId: string | null }> {
  const identity = await resolveSpaceEmailDefaultIdentity(spaceId, 'conversation')
  return identity ? { from: identity.from, identityId: identity.identityId ?? null } : { from: spaceConversationFrom(brandName), identityId: null }
}

/** The refusal copy for a held sender: the resolver's own member-safe sentence, or a generic one. */
export function brandSenderUnavailable(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Your Space sender is unavailable. Nothing was sent.'
}

export interface StartConversationMessageInput {
  /** The CRM timeline owner (the operator/leader whose book this thread belongs to). */
  ownerProfileId: string
  /** The signed-in actor sending the first message. */
  actorProfileId: string
  /** How the first message is authored on the thread. */
  /** 'vera' only for the Creator Concierge's fixed-template notes (LIVE-2670). */
  actorAuthorKind: 'staff' | 'leader' | 'vera'
  /** The full From line (person or brand — the caller resolves identity). */
  from: string
  /** The custom Space identity `from` came from, when it did (SCAN-828): re-resolved at batch flush. */
  identityId?: string | null
  /** The sender's signature (renderReplyEmail appends it; batching stamps it at flush). */
  signature: string | null
  /** The recipient. */
  email: string
  contactId: string | null
  profileId: string | null
  /** The lane: a Space id, or null for the platform lane. */
  spaceId?: string | null
  subject: string
  /** Plain-text body — ALWAYS required (the thread record + batch coalescing read it). */
  body: string
  /** Optional studio-compiled HTML (the site-wide email editor). When absent, renderReplyEmail
   *  wraps the plain body. Pass the compiled document WITHOUT double-wrapping chrome. */
  bodyHtml?: string | null
  metadata?: Record<string, unknown>
  /** Extra mail headers for a send that is bulk in fact (EMAIL-073: one designed email to many people, which
   *  must carry List-Unsubscribe). A message with these is sent now, never held for the batch window: the
   *  batch flush coalesces personal replies and would drop the headers. A true 1:1 note passes none. */
  extraHeaders?: Record<string, string>
  /** The lane this compose belongs to (ADR-827 scope spine). Rides the conversation's thread key
   *  (a scoped compose opens/reuses a thread IN that scope) and stamps the timeline mirror. Callers
   *  with a scope keep the legacy metadata convention too (dual-write). */
  scope?: InteractionScopeRef | null
  /** A one-to-one note from a person (a personal drip step, LIVE-2930): the plain body and nothing else,
   *  no brand header or footer chrome, and never held for the batch window (whose flush re-wraps it). The
   *  manage-emails link a member's thread carries still rides along. */
  plain?: boolean
  /** Send INTO this conversation instead of opening or reusing one by address (a personal drip step that
   *  replies in its thread, LIVE-2930). `inReplyTo` is the Message-ID it answers, for mail-client threading. */
  thread?: { conversationId: string; ref: string; inReplyTo?: string | null } | null
  /** Send through this transport instead of the email queue (EMAIL-107: founder cold outreach goes out from a
   *  Google Workspace inbox through the Gmail API, never Resend). It gets the plain text, the From the caller
   *  resolved, the headers and the stamped Message-ID; it returns the Message-ID that actually went (an inbox
   *  restamps it on its own domain) plus provider ids recorded on the message, or null when nothing was sent.
   *  No signed Reply-To is added: replies land in that inbox, and the reply sync (EMAIL-108) brings them in. */
  deliver?: ((email: ConversationDelivery) => Promise<{ messageId: string; metadata?: Record<string, unknown> } | null>) | null
}

/** What a custom transport is handed (EMAIL-107). */
interface ConversationDelivery {
  to: string
  from: string
  subject: string
  text: string
  /** EMAIL-125: an HTML twin of `text`, only when the caller composed one (the private preview card test). The
   *  transport sends both as multipart/alternative; without it the email stays plain text. */
  html?: string
  headers: Record<string, string>
  messageId: string
}

interface StartConversationMessageResult {
  ref: string
  conversationId: string
  /** The Message-ID stamped on the email, when it was sent now (not held for the batch window). */
  messageId?: string
  /** The custom transport's provider ids (EMAIL-107), when one sent the message. */
  delivery?: Record<string, unknown>
}

/** Open (or reuse) the ticketed conversation and send its first outbound message through the shared
 *  pipeline. Returns null on any failure (the caller surfaces the error copy). */
export async function startConversationMessage(
  input: StartConversationMessageInput,
): Promise<StartConversationMessageResult | null> {
  const email = (input.email ?? '').trim().toLowerCase()
  const subject = (input.subject ?? '').trim().slice(0, 200)
  const body = (input.body ?? '').trim()
  if (!email || !email.includes('@') || !subject || !body) return null
  if (!input.contactId && !input.profileId) return null // the conversation CHECK needs a counterparty
  // 2026-09-05 (scan2 L3-06): the per-thread Reply-To needs a signing secret; in production without one
  // buildConversationReplyAddress THROWS. Check first, so a misconfigured server opens no thread and
  // records no message it can never send (the predicate logs the refusal).
  if (!conversationSigningAvailable()) return null
  // Same rule for a Space whose tenant reply aliases are switched on without a receiving domain (EMAIL-013).
  if (!spaceReplyAliasReady(input.spaceId ?? null)) return null

  const conv = input.thread
    ? { id: input.thread.conversationId, ref: input.thread.ref }
    : await openOrGetConversation({
        kind: 'crm',
        externalEmail: email,
        ownerProfileId: input.ownerProfileId,
        subject,
        contactId: input.contactId,
        memberProfileId: input.profileId,
        spaceId: input.spaceId ?? null,
        scopeKind: input.scope?.kind ?? null,
        scopeId: input.scope?.id ?? null,
        metadata: input.metadata ?? { source: 'compose' },
      })
  if (!conv) return null

  const mirror: AppendMessageInput['mirror'] = {
    ownerProfileId: input.ownerProfileId,
    subjectKind: input.profileId ? 'profile' : 'contact',
    subjectId: (input.profileId ?? input.contactId)!,
    spaceId: input.spaceId ?? null,
    subject,
    scope: input.scope ?? null,
  }

  // The shared render: the studio-compiled document when the caller composed one, else the reply
  // template wearing the Space's brand (owner ruling 2026-10-12; null on the platform lane or a brand
  // read fault, which renders the plain Frequency wrapper rather than refusing the send). Batching
  // stores the CLEAN body and stamps chrome, brand included, at flush.
  const brand = await resolveSpaceEmailBrand(input.spaceId ?? null)
  const origin = input.bodyHtml
    ? null
    : await resolveEmailOrigin({ scopeKind: input.scope?.kind, scopeId: input.scope?.id, ownerProfileId: input.ownerProfileId })
  const manageUrl = conversationManageUrl(input.profileId)
  const rendered = input.bodyHtml
    ? { html: input.bodyHtml, text: body }
    : input.plain
      ? {
          html: `${bodyToHtml(body)}${manageUrl ? `<p style="font-size:12px;margin:16px 0 0;"><a href="${manageUrl}">Manage emails</a></p>` : ''}`,
          text: `${body}${manageUrl ? `\n\nManage emails: ${manageUrl}` : ''}`,
        }
      : renderReplyEmail(body, input.signature, brand, origin, conversationManageUrl(input.profileId))

  if (conversationBatchWindowMinutes() > 0 && !input.extraHeaders && !input.deliver && !input.plain) {
    const queued = await queueOutboundMessage({
      conversationId: conv.id,
      from: input.from,
      identityId: input.identityId ?? null,
      to: email,
      body,
      html: input.bodyHtml ?? rendered.html,
      signature: input.signature,
      authorKind: input.actorAuthorKind,
      authorId: input.actorProfileId,
      mirror,
    })
    if (!queued) return null
    return { ref: conv.ref, conversationId: conv.id }
  }

  let messageId = newConversationMessageId(conv.ref)
  const threadHeaders: Record<string, string> = input.thread?.inReplyTo ? { 'In-Reply-To': input.thread.inReplyTo, References: input.thread.inReplyTo } : {}
  let delivery: Record<string, unknown> | undefined
  if (input.deliver) {
    // EMAIL-107: a custom transport (the Gmail outreach inbox). Plain text, no queue, no Reply-To. EMAIL-125: a
    // caller-composed HTML twin rides along when there is one (the preview card test), never the wrapper chrome.
    let sent: Awaited<ReturnType<NonNullable<StartConversationMessageInput['deliver']>>> = null
    try {
      sent = await input.deliver({
        to: email,
        from: input.from,
        subject,
        text: rendered.text,
        ...(input.bodyHtml ? { html: input.bodyHtml } : {}),
        headers: { ...(input.extraHeaders ?? {}), ...threadHeaders, 'Message-ID': messageId },
        messageId,
      })
    } catch {
      sent = null
    }
    if (!sent) return null
    messageId = sent.messageId || messageId
    delivery = sent.metadata
    await appendConversationMessage({
      conversationId: conv.id,
      direction: 'outbound',
      authorKind: input.actorAuthorKind,
      authorId: input.actorProfileId,
      body,
      bodyHtml: null,
      externalMessageId: messageId,
      metadata: delivery ?? null,
      mirror,
    })
    return { ref: conv.ref, conversationId: conv.id, messageId, delivery }
  }
  try {
    await enqueueEmail({
      to: email,
      from: input.from,
      // The signed per-thread alias (EMAIL-013) rides underneath; the display name from the From
      // masks it so a mail client shows the sender, not the raw token.
      replyTo: withDisplayName(input.from, await buildSpaceConversationReplyAddress(conv.ref, input.spaceId ?? null)),
      subject,
      html: rendered.html,
      text: rendered.text,
      // No List-Unsubscribe on a 1:1 human message, which is not bulk mail (CRM audit F6). A caller whose send
      // is bulk in fact passes the headers itself (EMAIL-073).
      headers: {
        ...(input.extraHeaders ?? {}),
        ...threadHeaders,
        'Message-ID': messageId,
      },
    })
  } catch {
    return null
  }

  await appendConversationMessage({
    conversationId: conv.id,
    direction: 'outbound',
    authorKind: input.actorAuthorKind,
    authorId: input.actorProfileId,
    body,
    bodyHtml: rendered.html,
    externalMessageId: messageId,
    mirror,
  })

  return { ref: conv.ref, conversationId: conv.id, messageId }
}
