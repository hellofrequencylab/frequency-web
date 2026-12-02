import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { enqueueEmail, emailButton, emailShell, EMAIL_P, type EmailPayload } from '@/lib/email'
import { palette } from '@/lib/theme/palette'

// TELL THE OPERATOR A LEAD ARRIVED.
//
// WHY THIS DID NOT EXIST. Every lead-grab door in the repo is deliberately write-only: it seals a
// contact and returns. Nothing emails, nothing rings a bell. That is defensible for a QR scan at a
// market stall, where the operator was standing there. It is not defensible for a contact form,
// where somebody typed a message and is now waiting for a reply that nobody has been told to write.
//
// BOTH HALVES ARE BEST-EFFORT. The lead is already sealed before this is called. A bell insert that
// fails, an owner with no deliverable address, an unset mail provider — none of them may lose the
// lead or fail the submission. Every path here swallows and returns.
//
// The email goes through the durable OUTBOX (enqueueEmail), never inline: the visitor is waiting on
// the response and must not wait on a mail provider. `transactional` lane is correct — one message
// one person is waiting for, not a list fan-out.

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

/** Escape for HTML text/attribute context (the quote forms too, since a name lands in markup).
 *  Everything interpolated below is visitor-supplied, so none of it may reach the markup raw. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
/** Long enough to be useful in a notification, short enough not to be the whole message. */
const PREVIEW_MAX = 300

type Admin = ReturnType<typeof createAdminClient>

interface LeadNotifyInput {
  spaceId: string
  spaceSlug: string
  spaceName: string
  /** The Space's owner. Null tells the Space's active team admins instead (SCAN-1382). */
  ownerProfileId: string | null
  /** The sealed CRM contact, or null when the Space's contact allowance refused a new one. The email
   *  still goes (the person is waiting for a reply); only the bell, which opens the contact, needs it. */
  contactId: string | null
  fromName?: string | null
  fromEmail?: string | null
  /** The free-text message, if the form collected one. */
  message?: string | null
  /** Whether they ticked the opt-in box, so the operator knows if they may mail back in bulk. */
  optedIn?: boolean
  /** A website Subscribe form (opted in, no message): someone joined the list, nobody is waiting on a reply (EMAIL-099). */
  signup?: boolean
}

/** A profile's deliverable email + name. The address lives on the auth user, not the profile. */
export async function resolveOwner(admin: Admin, profileId: string): Promise<{ email: string; name: string } | null> {
  try {
    const { data } = await admin
      .from('profiles')
      .select('display_name, auth_user_id')
      .eq('id', profileId)
      .maybeSingle()
    const p = data as { display_name: string | null; auth_user_id: string | null } | null
    if (!p?.auth_user_id) return null
    const {
      data: { user },
    } = await admin.auth.admin.getUserById(p.auth_user_id)
    if (!user?.email) return null
    return { email: user.email, name: p.display_name?.trim() || 'there' }
  } catch {
    return null
  }
}

/**
 * Who hears about a new lead. The Space's owner when it has one. A Space with NO owner (the Frequency
 * Space itself, an imported one) tells its active team admins instead (SCAN-1382, owner ruling
 * 2026-11-28: "Both of you" for Frequency's own leads). Capped so a large team never fans out. A
 * read error is the same as nobody.
 */
const ADMIN_RECIPIENT_CAP = 10
export async function leadRecipients(admin: Admin, spaceId: string, ownerProfileId: string | null): Promise<string[]> {
  const owner = (ownerProfileId ?? '').trim()
  if (owner) return [owner]
  if (!spaceId) return []
  try {
    const { data } = await admin
      .from('space_members')
      .select('profile_id')
      .eq('space_id', spaceId)
      .eq('role', 'admin')
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .limit(ADMIN_RECIPIENT_CAP)
    return [...new Set(((data ?? []) as { profile_id: string | null }[]).map((r) => (r.profile_id ?? '').trim()).filter(Boolean))]
  } catch {
    return []
  }
}

function clip(v: string | null | undefined, max: number): string {
  const t = (v ?? '').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/**
 * Ring the bell and queue the email for a contact-form submission. Never throws; returns what it
 * managed to do, which is useful in tests and ignorable in the action.
 */
export async function notifyOwnerOfContactLead(
  input: LeadNotifyInput,
): Promise<{ belled: boolean; emailed: boolean }> {
  const admin = createAdminClient()
  const recipients = await leadRecipients(admin, input.spaceId, input.ownerProfileId)
  // Nobody to tell: no owner and no active team admin. The lead is still captured and still in the
  // CRM; an unclaimed / imported Space is a real state, not an error.
  if (recipients.length === 0) return { belled: false, emailed: false }

  const who = clip(input.fromName, 80) || clip(input.fromEmail, 120) || 'Someone'
  const preview = clip(input.message, PREVIEW_MAX)
  const crmUrl = `${APP_URL}/spaces/${input.spaceSlug}/crm`

  let belled = false
  // The bell opens the contact, so a message the allowance kept out of the CRM rings no bell.
  if (input.contactId) {
    for (const owner of recipients) {
      try {
      // Mirrors the crm_inbound_reply bell (lib/crm/inbox.ts): the reference points at the CONTACT, so
      // the notification opens the person rather than a page they then have to search.
      await (
        admin as unknown as {
          from: (t: string) => { insert: (row: Record<string, unknown>) => Promise<{ error: unknown }> }
        }
      )
        .from('notifications')
        .insert({
          recipient_id: owner,
          type: 'crm_contact_form',
          reference_type: 'contact',
          reference_id: input.contactId,
          body: input.signup ? `${who} subscribed through your website` : `${who} sent a message through your contact form`,
        })
      belled = true
      } catch {
        /* best-effort: the lead is recorded regardless of the alert */
      }
    }
  }

  let emailed = false
  for (const owner of recipients) {
    try {
    const to = await resolveOwner(admin, owner)
    if (to) {
      await enqueueEmail(buildContactLeadEmail({
        to: to.email,
        ownerName: to.name,
        who,
        spaceName: input.spaceName,
        preview,
        optedIn: input.optedIn === true,
        keptOutOfCrm: !input.contactId,
        crmUrl,
        replyTo: input.fromEmail ?? null,
        signup: input.signup === true,
      }))
      emailed = true
    }
    } catch {
      /* best-effort: the bell and the CRM row both stand without the email */
    }
  }

  return { belled, emailed }
}

/**
 * The owner's "someone messaged your Space" email (EMAIL-027: the member shell around the note, where
 * it used to be six bare paragraphs with no wordmark, footer or address line). PURE: returns the
 * payload for enqueueEmail, so the stock catalog can render it with fixtures.
 */
export function buildContactLeadEmail(parts: {
  to: string
  ownerName: string
  /** The visitor's name, or their address, or "Someone". */
  who: string
  spaceName: string
  /** The clipped message, or an empty string when the form collected none. */
  preview: string
  optedIn: boolean
  /** The contact allowance refused the row, so the owner answers from this email. */
  keptOutOfCrm: boolean
  crmUrl: string
  replyTo: string | null
  /** Someone subscribed through a website form rather than writing in (EMAIL-099). */
  signup?: boolean
}): EmailPayload {
  const signup = parts.signup === true
  const safeWho = escapeHtml(parts.who)
  const safeName = escapeHtml(parts.ownerName)
  const safeSpace = escapeHtml(parts.spaceName)
  const consentLine = parts.optedIn
    ? 'They ticked the box to hear from you.'
    : 'They did not opt in to your list, so reply to them directly.'
  const bodyHtml = parts.preview
    ? `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};white-space:pre-wrap;border-left:3px solid ${palette.emailBorder};padding-left:12px;">${escapeHtml(parts.preview)}</p>`
    : `<p data-fq="fq-muted" style="${EMAIL_P}color:${palette.textMuted};">They did not leave a message.</p>`
  // A message the contact allowance kept out of the CRM still reaches the owner, with the reason.
  const limitLine = parts.keptOutOfCrm
    ? 'We could not confirm a contact record for this message. Reply to this email to answer them.'
    : null
  const html = emailShell(
    [
      `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};">Hi ${safeName},</p>`,
      signup
        ? `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};"><strong>${safeWho}</strong> just subscribed through the website for ${safeSpace}. They are in your contacts as subscribed, so your next campaign reaches them.</p>`
        : `<p data-fq="fq-p" style="${EMAIL_P}color:${palette.text};"><strong>${safeWho}</strong> just sent a message through the contact form on ${safeSpace}.</p>`,
      ...(signup ? [] : [bodyHtml, `<p data-fq="fq-muted" style="${EMAIL_P}color:${palette.textMuted};">${escapeHtml(consentLine)}</p>`]),
      ...(limitLine ? [`<p data-fq="fq-muted" style="${EMAIL_P}color:${palette.textMuted};">${escapeHtml(limitLine)}</p>`] : []),
      `${emailButton(`Open your CRM`, parts.crmUrl)}`,
    ].join('\n'),
    // Account mail about the owner's own Space: no membership claim and no unsubscribe control.
    { text: `You are receiving this because you run ${safeSpace} on Frequency.`, unsubscribe: false },
  )
  const text = [
    `Hi ${parts.ownerName},`,
    '',
    ...(signup
      ? [`${parts.who} just subscribed through the website for ${parts.spaceName}. They are in your contacts as subscribed, so your next campaign reaches them.`, '']
      : [`${parts.who} just sent a message through the contact form on ${parts.spaceName}.`, '', parts.preview || 'They did not leave a message.', '', consentLine, '']),
    ...(limitLine ? [limitLine, ''] : []),
    `Open your CRM: ${parts.crmUrl}`,
  ].join('\n')
  return {
    to: parts.to,
    subject: signup ? `${parts.who} subscribed to ${parts.spaceName}` : `${parts.who} messaged ${parts.spaceName}`,
    // REPLY-TO is the point of this email. The operator's instinct is to hit reply, and without
    // this that reply reaches the platform noreply instead of the person who wrote in.
    ...(parts.replyTo ? { replyTo: parts.replyTo } : {}),
    html,
    text,
  }
}
