import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

// WHO WE SENT THIS CLAIM LINK TO (LIVE-3501, owner card 2026-12-11 "Yes, one tap claim").
//
// One-tap claim signs the organizer in from the link itself, so the link has to prove the inbox the way a
// sign-in link does. It can, but only for an address we actually mailed THIS token to: the organizer contact
// on the listing (resendClaimInvite mails it there) or the founder outreach enrollment whose claim_link
// carries the token and has sent at least once. Anything else (a link copied off a CSV, handed over in a
// group chat, an address we never wrote to) returns null, and the claim falls back to the normal sign-up.
//
// A mailed link counts for 90 days from its latest send, so an old note cannot sign anyone in forever.

const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i
const FRESH_DAYS = 90

/** PURE. The first usable address: the listing's own contact, else the latest outreach send of this token. */
export function pickClaimRecipient(
  organizerContact: string | null,
  sends: { email: string | null; last_sent_at: string | null; context: unknown }[],
  token: string,
  now = Date.now(),
): string | null {
  const contact = organizerContact?.trim() ?? ''
  if (EMAIL.test(contact)) return contact.toLowerCase()
  const fresh = sends
    .filter((s) => {
      const link = s.context && typeof s.context === 'object' ? (s.context as Record<string, unknown>).claim_link : null
      const sent = Date.parse(s.last_sent_at ?? '')
      return (
        typeof link === 'string' &&
        link.includes(token) &&
        Number.isFinite(sent) &&
        now - sent < FRESH_DAYS * 86_400_000 &&
        EMAIL.test((s.email ?? '').trim())
      )
    })
    .sort((a, b) => Date.parse(b.last_sent_at ?? '') - Date.parse(a.last_sent_at ?? ''))
  return fresh[0]?.email?.trim().toLowerCase() ?? null
}

/** The address this one-time token was mailed to, or null (then the claim takes the sign-up door). */
export async function claimRecipientEmail(token: string): Promise<string | null> {
  const t = (token ?? '').trim()
  if (t.length < 8) return null
  try {
    const admin = createAdminClient()
    const { data: ev } = await admin
      .from('events')
      .select('organizer_contact, host_id, claimed_at, removed_at')
      .eq('claim_token', t)
      .eq('status', 'published')
      .maybeSingle()
    const row = ev as { organizer_contact: string | null; host_id: string | null; claimed_at: string | null; removed_at: string | null } | null
    if (!row || row.host_id || row.claimed_at || row.removed_at) return null
    const { data: sends } = await admin
      .from('space_drip_enrollments')
      .select('email, last_sent_at, context')
      .like('context->>claim_link', `%${t}%`)
      .not('last_sent_at', 'is', null)
      .limit(20)
    return pickClaimRecipient(row.organizer_contact, (sends ?? []) as never, t)
  } catch {
    return null
  }
}
