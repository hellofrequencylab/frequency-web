'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { verifyUnsubscribeToken, verifySpaceUnsubscribeToken } from '@/lib/unsubscribe-tokens'
import { suppress } from '@/lib/suppression'
import {
  DEFAULT_PREFERENCES,
  type NotificationCategory,
  type NotificationPreferences,
  type NotificationTopic,
} from '@/lib/notification-preferences'
import {
  setContactChannelPreference,
  CONTACT_TOPICS,
} from '@/lib/comms/contact-preferences'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { unsubscribeDrafts } from '@/lib/create-space/draft-io'
import { unsubscribeFeatureDrafts } from '@/lib/feature-builder/draft-io'

// Every preference category a one-click link may target. Must stay in sync with NOTIFICATION_CATEGORIES
// and the /manage-emails toggles — 'comments' was missing, so a comments unsubscribe link silently no-oped
// (the API route 200s regardless). 'transactional' is deliberately absent: account/security mail is not
// unsubscribable.
const VALID_CATEGORIES: NotificationCategory[] = [
  'dispatches', 'events', 'mentions', 'comments', 'lifecycle',
  // Housing match alerts (ADR-1278): the match email carries this category's one-click link.
  'matches',
]

// Flip email_<category> to false for the given profile, verifying the
// HMAC token first. A 'lifecycle' unsubscribe (the category every global broadcast
// mints) also revokes email_marketing consent and unsubscribes the linked contact.
// Idempotent: re-running has no additional effect.
//
// Returns { ok: true, category } on success, otherwise an error string.
// Never reveals whether the profile_id exists — invalid token and unknown
// profile both return the same error.
export async function processUnsubscribe(params: {
  profileId: string
  category:  string
  token:     string
}): Promise<ActionResult<{ category: NotificationCategory }>> {
  const { profileId, category, token } = params

  if (!(VALID_CATEGORIES as string[]).includes(category)) {
    return fail('Unknown category.')
  }
  const cat = category as NotificationCategory

  if (!verifyUnsubscribeToken(profileId, cat, token)) {
    return fail('This unsubscribe link is invalid or expired.')
  }

  const admin = createAdminClient()
  const key = `email_${cat}` as keyof NotificationPreferences

  // Read existing row (if any) so we can preserve other settings during upsert.
  const { data: existing, error: readError } = await admin
    .from('notification_preferences')
    .select('*')
    .eq('profile_id', profileId)
    .maybeSingle()
  // EMAIL-062: a failed read is not "no row". Upserting the defaults here would switch back on every
  // category the member had already turned off, so stop and let the click be retried.
  if (readError) {
    console.error('[unsubscribe] read preferences:', readError.message)
    return fail('Could not save your preference. Please try again.')
  }

  const next = existing
    ? { ...(existing as unknown as NotificationPreferences), [key]: false }
    : { ...DEFAULT_PREFERENCES, [key]: false }

  const { error } = await admin
    .from('notification_preferences')
    .upsert({ ...next, profile_id: profileId }, { onConflict: 'profile_id' })

  if (error) {
    console.error('[unsubscribe] upsert:', error.message)
    return fail('Could not save your preference. Please try again.')
  }

  // SCAN-728: every global broadcast (lib/email-studio/send.ts) mints its footer and List-Unsubscribe
  // links with category 'lifecycle', but a campaign to subscribed members is gated on the
  // email_marketing CONSENT scope (lib/comms/send-gate.ts), which never reads the lifecycle
  // preference. So a lifecycle unsubscribe is the member's marketing opt-out too: revoke the
  // consent in the ledger (the latest record wins, so hasConsent flips to false) and mark every
  // contacts row linked to the profile unsubscribed, which also drops them from the
  // subscribed_members / members / site_signups audiences. Both writes are idempotent, so the
  // RFC 8058 one-click POST can re-run them; either failing is a failed unsubscribe, not a
  // best-effort miss (CAN-SPAM needs the opt-out to actually hold).
  if (cat === 'lifecycle') {
    const { error: consentError } = await admin
      .from('consent_records')
      .insert({ profile_id: profileId, scope: 'email_marketing', granted: false, source: 'unsubscribe' })
    if (consentError) {
      console.error('[unsubscribe] revoke email_marketing consent:', consentError.message)
      return fail('Could not save your preference. Please try again.')
    }
    const { error: contactError } = await admin
      .from('contacts')
      .update({ consent_state: 'unsubscribed' })
      .eq('profile_id', profileId)
    if (contactError) {
      console.error('[unsubscribe] contacts consent_state:', contactError.message)
      return fail('Could not save your preference. Please try again.')
    }
  }

  return ok({ category: cat })
}

// Per-Space one-click unsubscribe (ENTITY-SPACES-BUILD Phase 3). Verifies the (spaceId, email)
// HMAC token, then records a SPACE-SCOPED suppression so the recipient stops hearing from THAT
// Space only (never the whole platform). Idempotent: re-running adds nothing. Never reveals whether
// the Space or address exists; a bad token and an unknown pair return the same error.
export async function processSpaceUnsubscribe(params: {
  spaceId: string
  email:   string
  token:   string
}): Promise<ActionResult<{ scope: 'space' }>> {
  const { spaceId, email, token } = params

  if (!spaceId || !email) {
    return fail('This unsubscribe link is invalid or expired.')
  }
  if (!verifySpaceUnsubscribeToken(spaceId, email, token)) {
    return fail('This unsubscribe link is invalid or expired.')
  }

  try {
    await suppress(email, 'unsubscribe', spaceId)
  } catch (err) {
    console.error('[unsubscribe] space suppress:', err instanceof Error ? err.message : String(err))
    return fail('Could not save your preference. Please try again.')
  }

  return ok({ scope: 'space' })
}

// Preference-center opt-down (Phase 6). Reachable from the SAME per-Space unsubscribe
// token: instead of hard-unsubscribing from a Space entirely, a contact can opt DOWN a
// single topic (e.g. keep event reminders, drop broadcasts). Verifies the (spaceId,
// email) HMAC token first — the token IS the authorisation (no login). Idempotent.
// Only the contact-facing topics (CONTACT_TOPICS) are settable here.
export async function setContactTopicPreference(params: {
  spaceId: string
  email: string
  token: string
  topic: string
  subscribed: boolean
}): Promise<ActionResult> {
  const { spaceId, email, token, topic, subscribed } = params

  if (!spaceId || !email) {
    return fail('This link is invalid or expired.')
  }
  if (!verifySpaceUnsubscribeToken(spaceId, email, token)) {
    return fail('This link is invalid or expired.')
  }
  if (!(CONTACT_TOPICS as readonly string[]).includes(topic)) {
    return fail('Unknown topic.')
  }

  const okWrite = await setContactChannelPreference({
    email,
    spaceId,
    topic: topic as NotificationTopic,
    channel: 'email',
    state: subscribed ? 'subscribed' : 'unsubscribed',
  })
  if (!okWrite) return fail('Could not save your preference. Please try again.')

  return ok()
}

// Create a Space draft reminders (LIVE-1968, ADR-1933). A draft has no account, so its unsubscribe is keyed on the
// draft's own signed link token (`d`): the one the reminder email carried. Stamps every draft under that row's
// address, so the three notes stop for good. Idempotent. A bad token and an unknown row return the same error.
// A quick builder draft's link (SCAN-1368) carries the same shape under its own signature, so it is tried second.
// authz-ok: token-credentialed. unsubscribeDrafts (lib/create-space/draft-io.ts) and unsubscribeFeatureDrafts (lib/feature-builder/draft-io.ts) verify the HMAC-signed draft link before they write, and write only unsubscribed_at on the rows that share the opened row's address.
export async function processDraftUnsubscribe(params: { token: string }): Promise<ActionResult<Record<string, never>>> {
  const done = (await unsubscribeDrafts(params.token ?? '')) || (await unsubscribeFeatureDrafts(params.token ?? ''))
  return done ? ok({}) : fail('This unsubscribe link is invalid or expired.')
}
