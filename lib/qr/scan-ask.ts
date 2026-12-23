import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { isCodeLive } from '@/lib/qr/codes'
import { normalizeSplash } from '@/lib/qr/splash'

// ASK BEFORE A SCAN RECORDS A PERSON (owner, 2026-12-21: "make check-ins a consent thing").
//
// Opening a code is not agreeing to anything. Two kinds of code used to act on a signed-in member the
// moment the phone opened them: an event code saved a place and checked them in, and a code in a running
// Hunt counted toward it. Both now stop at /scan/confirm/<slug>, which says what will be saved and waits
// for a press. "Not now" goes on to wherever the code leads and records nothing about the member.
//
// The answer covers that one code. It is not the cookie choice: someone who declined analytics can still
// choose to play a Hunt, and someone who accepted it has not agreed to be checked in anywhere.

/** On the way back from the question, `asked=1` stops the resolver asking, and counting the scan, twice.
 *  It grants nothing: added by hand, it only skips the question and leaves everything unrecorded. */
export const ASKED_PARAM = 'asked'
export const confirmPath = (slug: string, medium: 'qr' | 'nfc') => '/scan/confirm/' + encodeURIComponent(slug) + (medium === 'nfc' ? '?m=nfc' : '')
export const onwardPath = (slug: string, medium: string | null | undefined) => '/q/' + encodeURIComponent(slug) + '?' + ASKED_PARAM + '=1' + (medium === 'nfc' ? '&m=nfc' : '')

const scanKey = (codeId: string, profileId: string) => `qrscan:${codeId}:${profileId}`

/** The running Hunts a code is a stop in, by name. The same window and set the counter reads
 *  (updateChallengeProgress in lib/achievements.ts). FAIL-SAFE to none: with nothing to name, nothing is asked or counted. */
async function runningHunts(codeId: string): Promise<string[]> {
  const db = createAdminClient()
  const { data: links, error } = await db.from('challenge_qr_codes').select('challenge_id').eq('qr_code_id', codeId).limit(20)
  if (error || !links?.length) return []
  const { data: rows } = await db.from('season_challenges').select('name, criteria, valid_from, valid_until')
    .in('id', links.map((l) => l.challenge_id)).eq('is_active', true)
  const now = Date.now()
  return (rows ?? []).filter((c) => (c.criteria as { type?: unknown } | null)?.type === 'qr_scan'
    && !(c.valid_from && new Date(c.valid_from).getTime() > now) && !(c.valid_until && new Date(c.valid_until).getTime() < now)).map((c) => c.name)
}

/** The Hunts this scan could count toward for this member, or none when it already counted. */
export async function huntsToAskAbout(codeId: string, profileId: string): Promise<string[]> {
  try {
    const hunts = await runningHunts(codeId)
    if (!hunts.length) return []
    const { data } = await createAdminClient().from('engagement_events').select('id').eq('idempotency_key', scanKey(codeId, profileId)).limit(1).maybeSingle()
    return data ? [] : hunts
  } catch {
    return []
  }
}

/** Record that a member scanned a code, once ever, and let the rules engine advance any Hunt it is in. */
export async function recordMemberScan(codeId: string, profileId: string): Promise<void> {
  await recordEngagementEvent({
    idempotencyKey: scanKey(codeId, profileId),
    source: 'qr',
    eventType: 'qr_scan',
    actorProfileId: profileId,
    context: { qrCodeId: codeId },
    gamificationEvent: { type: 'qr_scan', profileId, qrCodeId: codeId },
  })
}

export type ScanAsk =
  | { kind: 'event'; codeId: string; eventId: string; eventSlug: string; title: string }
  | { kind: 'hunt'; codeId: string; hunts: string[] }

/** What a code would record for this member, read fresh for the question and again for the answer. Null
 *  when there is nothing to ask: the code is off, leads elsewhere, or already counted. */
export async function readScanAsk(slug: string, profileId: string): Promise<ScanAsk | null> {
  const db = createAdminClient()
  const { data } = await db.from('qr_codes').select('*').eq('slug', slug).maybeSingle()
  // `splash` is newer than the generated types, so the row is read whole and typed here.
  const code = data as (NonNullable<typeof data> & { splash?: unknown }) | null
  if (!code || !isCodeLive(code)) return null
  // An event code with its own landing page opens that page, not the event, so there is no check-in to ask about.
  if (code.destination_type === 'event' && code.event_id && !normalizeSplash(code.splash)) {
    const { data: ev } = await db.from('events').select('slug, title').eq('id', code.event_id).maybeSingle()
    return ev ? { kind: 'event', codeId: code.id, eventId: code.event_id, eventSlug: ev.slug, title: ev.title } : null
  }
  const hunts = await huntsToAskAbout(code.id, profileId)
  return hunts.length ? { kind: 'hunt', codeId: code.id, hunts } : null
}

export interface LeadCodeRow {
  id: string; active: boolean; valid_from: string | null; valid_until: string | null
  purpose: string | null; source_tag: string | null; space_id: string | null; owner_profile_id: string | null
}

/** The row behind a Space's lead or offer code, for the question an offer asks (lib/qr/offer-ask.ts). Null when
 *  there is no such code or it cannot be read. */
export async function readLeadCode(slug: string): Promise<LeadCodeRow | null> {
  const { data, error } = await createAdminClient()
    .from('qr_codes')
    .select('id, active, valid_from, valid_until, purpose, source_tag, space_id, owner_profile_id')
    .eq('slug', slug)
    .maybeSingle()
  return error ? null : (data as LeadCodeRow | null)
}
