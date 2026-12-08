// ASK BEFORE LISTING, the IO half (LIVE-3252). The organizer answers from the one-time link in our note, with
// no account: the token is the bearer, exactly as the claim link already is. "Yes" makes the preview public;
// "Take it down" removes it at once (and every unclaimed date of the same series), so a person who never
// asked to be listed never has to sign up to get off. The pure reading is lib/events/listing-consent.ts.
// authz-delegated: the one-time claim token is the authority, checked here against an unclaimed,
// unremoved, published row.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { awaitingOrganizer, withListingConsent } from './listing-consent'

export type ListingAnswer = 'yes' | 'no'

/** Answer a preview by its token. Returns the event slug on success, null when the token is not a live,
 *  unclaimed listing (already answered, claimed, removed, or unknown, so a guessed token learns nothing). */
export async function answerListing(token: string, answer: ListingAnswer): Promise<{ slug: string; answer: ListingAnswer } | null> {
  const t = (token ?? '').trim()
  if (t.length < 8) return null
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select('id, slug, parent_event_id, details, visibility, source, host_id, claimed_at, posted_by_profile_id, removed_at')
    .eq('claim_token', t)
    .eq('status', 'published')
    .maybeSingle()
  const ev = data as Record<string, unknown> | null
  if (!ev || !ev.slug || ev.removed_at || ev.host_id || ev.claimed_at) return null
  // A "yes" on a listing the organizer already agreed to is a no-op success; a take-down always works.
  if (answer === 'yes' && !awaitingOrganizer(ev)) return { slug: String(ev.slug), answer }

  const now = new Date().toISOString()
  const anchor = String(ev.parent_event_id ?? ev.id)
  const { data: series } = await admin
    .from('events')
    .select('id, details')
    .or(`id.eq.${anchor},parent_event_id.eq.${anchor}`)
    .is('host_id', null)
    .is('claimed_at', null)
    .is('removed_at', null)
  const rows = (series ?? []) as { id: string; details: unknown }[]
  if (!rows.some((r) => r.id === ev.id)) rows.push({ id: String(ev.id), details: ev.details })

  for (const r of rows) {
    const patch =
      answer === 'yes'
        ? { visibility: 'public', details: withListingConsent(r.details, 'consented', now, 'link') }
        : {
            visibility: 'private',
            removed_at: now,
            removed_reason: 'organizer_request',
            details: withListingConsent(r.details, 'declined', now, 'link'),
          }
    const { error } = await admin
      .from('events')
      .update({ ...patch, updated_at: now } as never)
      .eq('id', r.id)
      .is('host_id', null)
      .is('claimed_at', null)
    if (error) {
      log.error('events.listing_answer_failed', { eventId: r.id, answer, error: error.message })
      if (r.id === ev.id) return null
    }
  }
  log.info('events.listing_answered', { eventId: ev.id, answer, dates: rows.length })
  return { slug: String(ev.slug), answer }
}
