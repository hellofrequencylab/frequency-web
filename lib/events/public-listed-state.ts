import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { originalPageUrl } from '@/lib/events/listing-consent'

// LISTED FOR AN ORGANIZER, ON THE SIGNED-OUT PAGE (LIVE-3500, owner 2026-12-11).
//
// The member page (event-member-page.tsx) has known since LIVE-3252 that a listing Frequency put up for an
// organizer who never claimed it runs nothing here: no RSVP, no guest form, no ticket. The cached public page
// (/events/<slug>, what a stranger opens from a shared link) never read that state, so it offered "I'm coming"
// on someone else's event and said nothing about who runs it. This answers that one question for it, with the
// member page's own rule: posted on the organizer's behalf, never claimed, no person host, no hosting Space.
//
// COOKIE-FREE (the page is ISR). The admin read returns only what the member page already shows any visitor:
// the organizer's name and the public page we found the event on. The claim token itself never leaves here;
// `claimable` is a boolean, and the claim path on the page only ever emails the address already on file.

export type PublicListedState = {
  organizerName: string | null
  sourceName: string | null
  sourceUrl: string | null
  /** A one-time claim token exists, so "Are you the organizer? Claim it" has somewhere to go. */
  claimable: boolean
}

type Row = {
  posted_by_profile_id: string | null
  claimed_at: string | null
  host_id: string | null
  claim_token: string | null
  status: string | null
  organizer_name: string | null
  details: unknown
}

/** PURE. The member page's `isUnclaimedPosted` + `isClaimable`, given whether a hosting Space resolved. */
export function readPublicListedState(row: Row | null, hasHostSpace: boolean): PublicListedState | null {
  if (!row || !row.posted_by_profile_id || row.claimed_at || row.host_id || hasHostSpace) return null
  const d = row.details && typeof row.details === 'object' ? (row.details as Record<string, unknown>) : {}
  const sourceName = typeof d.source_name === 'string' && d.source_name.trim() ? d.source_name.trim() : null
  return {
    organizerName: row.organizer_name?.trim() || null,
    sourceName,
    sourceUrl: originalPageUrl(row.details),
    claimable: !!row.claim_token && (row.status ?? 'published') === 'published',
  }
}

/**
 * Null when the event is the organizer's own (or the read failed: fail to the normal page, as before). The
 * caller drops the answer when a hosting Space resolved (it already reads that), so this runs in parallel.
 */
export async function loadPublicListedState(eventId: string): Promise<PublicListedState | null> {
  try {
    const { data } = await createAdminClient()
      .from('events')
      .select('posted_by_profile_id, claimed_at, host_id, claim_token, status, organizer_name, details')
      .eq('id', eventId)
      .maybeSingle()
    return readPublicListedState(data as unknown as Row | null, false)
  } catch {
    return null
  }
}
