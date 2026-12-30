'use server'

import { headers } from 'next/headers'
import { randomUUID } from 'node:crypto'
import { assignConciergeQuestion, assignGuestQuestion } from '@/lib/comms/relay-recovery'
import { conciergeAvailable } from '@/lib/concierge/published-questions'
import { getPublicSpaceBySlugOrThrow } from '@/lib/spaces/store'
import { captureLead } from '@/lib/crm/lead-capture'
import { createDealForCapturedLead } from '@/lib/crm/lead-deal'
import { notifyOwnerOfContactLead } from '@/lib/crm/lead-notify'
import { sendContactAck } from '@/lib/crm/contact-ack-io'
import { getCachedUser } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'

// THE PUBLIC CONTACT-FORM DOOR (lead capture, door 6).
//
// This is the only anonymous write surface in the app that is NOT gated by an HMAC-signed capture
// link, so the reason it is safe is written out here rather than assumed.
//
// WHY NOT A SIGNED TOKEN, like doors 2 to 5. Those doors gate a PRIVILEGED CONTEXT: a specific
// event's check-in, a specific lead magnet's download, a specific person's warm intro. The token is
// what proves the visitor was handed that context, and `lib/crm/lead-links.ts` is right that a raw
// spaceId from the client would be an unauthenticated cross-tenant write. A contact form has no such
// context. It is rendered, publicly, on the Space's own page, and the only thing "forging" it can
// achieve is sending a message to a Space that already publishes a form for exactly that — which is
// not an escalation, it is the feature. So `contact_form` is deliberately excluded from `LinkDoor`.
//
// WHAT ACTUALLY GUARDS IT, in the order it runs:
//   1. The SPACE IS RESOLVED SERVER-SIDE FROM THE SLUG, never taken as an id. The client sends a
//      slug; `getPublicSpaceBySlugOrThrow(slug)` resolves it with an ANONYMOUS viewer, so a private
//      or non-existent Space returns null and the write never happens. That is the same fail-closed
//      resolve the public Space page itself uses. A caller cannot name a Space by id at all.
//   2. The HONEYPOT returns the identical success and writes nothing.
//   3. A PER-IP RATE LIMIT with the default deny-when-unconfigured policy, because the failure mode
//      here is abuse, not lockout.
//   4. ANTI-ENUMERATION: every path past validation returns the same success, so submitting can
//      never be used to discover whether an address is already a contact of this Space.
//
// authz-ok: anonymous by design. The Space is resolved server-side from the slug with an anonymous
// viewer (a private Space fails closed) and is never accepted as an id from the client; a honeypot
// and a per-IP rate limit sit above the write; the consent state comes from the sender's own tick,
// never from the operator; and every path returns an identical result so nothing can be enumerated.

/** A loose email shape check. Same expression the four sibling capture doors use; the real
 *  validation is that a reply either lands or does not. */
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Bounds on untrusted text, so a submission cannot be used to store a payload. */
const MAX_NAME = 120
const MAX_MESSAGE = 4000

export type ContactFormResult = { ok: true; message: string } | { ok: false; error: string }

export interface ContactFormInput {
  /** The Space's slug, from the page the form is rendered on. Resolved server-side; see above. */
  slug: string
  name: string
  email: string
  phone: string
  message: string
  /** The sender ticked the opt-in box. The ONLY thing that makes this lead mailable. */
  optIn: boolean
  /** Honeypot — bots fill it, humans never see it. */
  company: string
  inquiryId?: string
}

function clip(v: string | null | undefined, max: number): string {
  const t = (v ?? '').trim()
  return t.length > max ? t.slice(0, max) : t
}

export async function submitContactForm(input: ContactFormInput): Promise<ContactFormResult> {
  const successMessage = 'Thanks. Your message is on its way.'
  const done: ContactFormResult = { ok: true, message: successMessage }

  const email = (input.email ?? '').trim().toLowerCase()
  if (!EMAIL_RE.test(email)) {
    // The ONE case that differs, and it is about the sender's own input, not about our data.
    return { ok: false, error: 'Please enter an email address we can reply to.' }
  }

  // The honeypot answers exactly like a success. Telling a bot it was caught only teaches it to stop
  // filling the field. Same idiom as app/(capture)/checkin/actions.ts.
  if ((input.company ?? '').trim()) return done

  const slug = (input.slug ?? '').trim()
  if (!slug) return done

  // ANONYMOUS resolve: a private Space is walled off here, and this never confirms one exists.
  // A read that FAILED is not a missing Space: the message went nowhere, so the sender keeps it and retries.
  let space: Awaited<ReturnType<typeof getPublicSpaceBySlugOrThrow>>
  try {
    space = await getPublicSpaceBySlugOrThrow(slug)
  } catch (e) {
    console.error('[contact-form] space read failed', e instanceof Error ? e.message : e)
    return { ok: false, error: 'Your message did not send. Please try again in a moment.' }
  }
  if (!space) return done

  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('lead_contact_form', ip, 8, '10 m'))) {
    return { ok: false, error: 'Too many messages just now. Please try again in a few minutes.' }
  }

  const name = clip(input.name, MAX_NAME)
  const message = clip(input.message, MAX_MESSAGE)
  const optIn = input.optIn === true
  // A LETTER SIGNUP (EMAIL-099): every website "Subscribe" form posts here with the opt-in ticked and no
  // message. That person joined a list; they did not write in. So no deal in the pipeline, the owner is
  // told someone subscribed (not "messaged"), and the visitor's receipt says they are on the list instead
  // of promising a reply to a message they never sent.
  const signup = optIn && !message

  // The message rides as METADATA on the entry point and the touchpoint: `contacts` has no body
  // column, and inventing one for a first pass would be a schema change for a string.
  const captured = await captureLead({
    spaceId: space.id,
    door: 'contact_form',
    email,
    phone: (input.phone ?? '').trim() || null,
    displayName: name || null,
    where: space.name,
    label: signup ? 'Website signup' : 'Contact form',
    optedIn: optIn,
    channel: 'system',
    metadata: message ? { message } : null,
  }).catch(() => null)

  // A NULL HERE means the Space's contact allowance (ADR-917) denied a NEW contact, or the write
  // failed. The sender still sees success (the house anti-enumeration rule), and the owner is still
  // emailed the message with the reason, so no message is dropped once the meters go live on
  // 2026-12-01 (beta_grace). Only the CRM rows (the deal and the bell) need the contact.
  // A question the allowance kept out of the contacts still goes to Relay, with no contact (LIVE-4683).
  // The browser retry key can identify only this submission, never an existing
  // contact or Space. The public form has no read access to the returned thread.
  const inquiryId = typeof input.inquiryId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.inquiryId)
    ? input.inquiryId : randomUUID()
  const concierge = conciergeAvailable(space)
  if (message && (captured ? concierge : space.ownerProfileId)) {
    if (captured) {
      await assignConciergeQuestion({
        spaceId: space.id, contactId: captured.contactId, email, question: message, inquiryId,
      })
    } else {
      await assignGuestQuestion({
        spaceId: space.id, source: concierge ? 'concierge' : 'contact_form', email, name: name || null, question: message, inquiryId,
      })
    }
  }
  if (captured && !signup) {
    // Best-effort from here: the lead is sealed, and neither the deal nor the notification may undo it.
    await createDealForCapturedLead({
      spaceId: space.id,
      contactId: captured.contactId,
      spaceType: space.type,
      modeVariant: space.modeVariant ?? null,
      displayName: name || null,
      email,
      source: 'lead_contact_form',
      inquiryId,
    })
  }

  await notifyOwnerOfContactLead({
    spaceId: space.id,
    spaceSlug: space.slug,
    spaceName: space.brandName?.trim() || space.name,
    ownerProfileId: space.ownerProfileId,
    contactId: captured?.contactId ?? null,
    fromName: name || null,
    fromEmail: email,
    message: message || null,
    optedIn: optIn,
    signup,
  })

  // The submitter's own receipt, right beside the owner's notice. Best-effort and never awaited for its
  // result: sendContactAck swallows every failure (the lead is sealed and the owner told), is limited to one
  // per address per Space per hour, and skips a suppressed address. `signedOut` only decides whether the note
  // adds a quiet "Join free" link; a failed session read counts as signed out.
  const viewer = await getCachedUser().catch(() => null)
  await sendContactAck({
    spaceId: space.id,
    spaceSlug: space.slug,
    spaceName: space.brandName?.trim() || space.name,
    email,
    visitorName: name || null,
    signedOut: !viewer,
    signup,
    preferences: space.preferences,
    message: message || null,
  })

  // NO revalidatePath. Every public capture door omits it on purpose: the visitor's page swaps to a
  // success state client-side and has nothing to invalidate, and revalidating an operator path from
  // an anonymous action would hand a stranger a cache-busting lever.
  return done
}
