// The draft → publish → claim store for the Poster Events engine (server-only).
// A member captures a town poster, the AI builds a DRAFT (status='draft',
// owner-private), they tidy it, then PUBLISH it. Publishing one of their OWN
// events makes them the host (mirrors createEvent). Publishing one posted ON
// BEHALF of an organizer mints a one-time claim_token and pays the SCALED
// event_posted reward (the honesty multiplier). An organizer later CLAIMS it with
// the token, becomes the host, and the original poster gets the claim bonus.
// Removing a posted event reverses the poster's Zaps, so spam loses money.
//
// The admin handle is the typed client; the few row casts below exist only because
// the shared COLS projection is a runtime string (supabase-js can't infer the row
// type from a non-literal .select). All reads and the draft writes are OWNER-SCOPED;
// claim/publish/removal run service-role.

import 'server-only'
import { randomBytes } from 'node:crypto'
import type { Database } from '@/lib/database.types'
import { createAdminClient } from '@/lib/supabase/admin'
import { slugify } from '@/lib/utils'
import { awardZapsForAction } from '@/lib/zaps'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { recordStreakActivity, processGamificationEvent } from '@/lib/achievements'
import { scaledPostReward } from './poster-quality'
import { isValidClaim } from './claim-trust'
import { log } from '@/lib/log'
import { awaitingOrganizer, withListingConsent } from './listing-consent'
import { isLivePrivateDraft, publishedDetails, readPrivateDraft, withoutPreviewPhotos } from './private-draft'
import { isSameSeries, type SeriesKey } from './series-claim'
import { onEventClaimed } from './claim-concierge'
import { resolveProfileLoomSpaceId, copyImageToLoom } from '@/lib/library/event-loom'
import type { DomainSlug, EventDetails } from './types'

const db = () => createAdminClient()

const COLS =
  'id, title, description, location, starts_at, ends_at, slug, status, source, ' +
  'host_id, posted_by_profile_id, poster_path, domain_id, scope_id, scope_type, ' +
  'visibility, price_cents, claim_token, claimed_at, published_at, organizer_name, ' +
  'organizer_contact, removed_at, removed_reason, is_cancelled, created_at, details'

const emptyToNull = (v: string | null | undefined): string | null => {
  const s = (v ?? '').trim()
  return s.length ? s : null
}

interface EventDraft {
  id: string
  title: string | null
  description: string | null
  location: string | null
  startsAt: string | null
  endsAt: string | null
  slug: string | null
  status: 'draft' | 'published'
  source: 'manual' | 'poster_scan'
  hostId: string | null
  postedByProfileId: string | null
  posterPath: string | null
  domainId: string | null
  scopeId: string | null
  scopeType: string | null
  visibility: string | null
  priceCents: number | null
  claimToken: string | null
  claimedAt: string | null
  publishedAt: string | null
  organizerName: string | null
  organizerContact: string | null
  removedAt: string | null
  removedReason: string | null
  createdAt: string | null
  /** The rich, flexible poster harvest (JSONB). {} when none. */
  details: EventDetails
}

function mapDraft(r: Record<string, unknown>): EventDraft {
  return {
    id: String(r.id),
    title: (r.title as string) ?? null,
    description: (r.description as string) ?? null,
    location: (r.location as string) ?? null,
    startsAt: (r.starts_at as string) ?? null,
    endsAt: (r.ends_at as string) ?? null,
    slug: (r.slug as string) ?? null,
    status: (r.status as 'draft' | 'published') ?? 'draft',
    source: (r.source as 'manual' | 'poster_scan') ?? 'poster_scan',
    hostId: (r.host_id as string) ?? null,
    postedByProfileId: (r.posted_by_profile_id as string) ?? null,
    posterPath: (r.poster_path as string) ?? null,
    domainId: (r.domain_id as string) ?? null,
    scopeId: (r.scope_id as string) ?? null,
    scopeType: (r.scope_type as string) ?? null,
    visibility: (r.visibility as string) ?? null,
    priceCents: typeof r.price_cents === 'number' ? r.price_cents : null,
    claimToken: (r.claim_token as string) ?? null,
    claimedAt: (r.claimed_at as string) ?? null,
    publishedAt: (r.published_at as string) ?? null,
    organizerName: (r.organizer_name as string) ?? null,
    organizerContact: (r.organizer_contact as string) ?? null,
    removedAt: (r.removed_at as string) ?? null,
    removedReason: (r.removed_reason as string) ?? null,
    createdAt: (r.created_at as string) ?? null,
    details: (r.details && typeof r.details === 'object' ? (r.details as EventDetails) : {}),
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Resolve the scope_id for a town/public event: the member's nexus region, or a
 *  stable fallback (the root region) so a region-less member still surfaces in
 *  local discovery. Returns null only if there are no regions at all. Reused by
 *  createEvent for circle-less public events (any Crew can create one). */
export async function resolveRegionScopeId(profileId: string): Promise<string | null> {
  const admin = db()
  const { data: me } = await admin
    .from('profiles')
    .select('nexus_region_id')
    .eq('id', profileId)
    .maybeSingle()
  const regionId = me?.nexus_region_id ?? null
  if (regionId) return regionId
  // Fallback: the topmost region (parent_id null, shallowest depth) is a stable
  // sentinel for "somewhere, not yet placed". Deterministic by id as a tiebreak.
  const { data: root } = await admin
    .from('nexus_regions')
    .select('id')
    .is('parent_id', null)
    .order('depth', { ascending: true })
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle()
  return (root as { id?: string } | null)?.id ?? null
}

/** Resolve a DomainSlug to its domains.id, or null. */
async function resolveDomainId(domain: DomainSlug | null): Promise<string | null> {
  if (!domain) return null
  const { data } = await db().from('pillars').select('id').eq('slug', domain).maybeSingle()
  return (data as { id?: string } | null)?.id ?? null
}

/** The canonical slug a title + start date WANTS, before any collision suffix. */
function baseSlug(title: string, startsAt: string | null): string {
  const datePart = startsAt ? startsAt.slice(0, 10) : new Date().toISOString().slice(0, 10)
  return `${slugify(title) || 'event'}-${datePart}`
}

/** Mint a unique slug from a title + start date (mirrors createEvent).
 *
 *  The suffixed candidate is CHECKED too, and the walk is bounded. The previous version
 *  tested only the base and then returned `base-<6 hex>` unchecked, so a second collision
 *  (astronomically unlikely, but the row it would hit is another draft of the same poster
 *  scanning the same poster twice) surfaced as a raw unique-violation on insert. */
async function mintSlug(title: string, startsAt: string | null): Promise<string> {
  const base = baseSlug(title, startsAt)
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${randomBytes(3).toString('hex')}`
    const { data: taken } = await db().from('events').select('slug').eq('slug', candidate).maybeSingle()
    if (!taken) return candidate
  }
  // Five collisions in a row is not a slug problem any more; fall back to something that
  // cannot collide rather than returning a value we know is taken.
  return `${base}-${randomBytes(8).toString('hex')}`
}

/**
 * PUBLISH-TIME slug promotion — the fix for a draft squatting the canonical URL.
 *
 * `mintSlug` runs at DRAFT creation, which means the first draft of a poster claims the clean
 * `title-date` slug and every later one is stamped `…-<6 hex>` forever. Scan the same poster
 * twice (or start the flow, abandon it, and start again) and the draft you ABANDON keeps the
 * pretty URL while the one you actually publish carries the suffix. A link built from the clean
 * slug then resolves to a draft, which is not publicly viewable, so the person you sent it to
 * hits a dead end. That is a real incident: 2026-08-29, two drafts 59 seconds apart, the shared
 * link pointing at the abandoned one.
 *
 * The rule this establishes: **a PUBLISHED event outranks a DRAFT for the canonical slug.** At
 * publish we try to take the base slug for the event's CURRENT title (which may have been edited
 * since the scan, and usually has). We move another row aside only when it is the same poster's
 * own unpublished draft — never a published event, and never anyone else's row. Anything we
 * cannot claim cleanly leaves the existing slug untouched, because a working suffixed URL beats
 * a failed publish.
 *
 * Safe to re-slug here precisely BECAUSE it is a draft: it has never been publicly reachable, so
 * no link can break. Returns the slug the event should end up with.
 */
async function claimCanonicalSlug(
  posterProfileId: string,
  eventId: string,
  title: string | null,
  startsAt: string | null,
  currentSlug: string | null,
): Promise<string | null> {
  const base = baseSlug(title ?? '', startsAt)
  if (!base || currentSlug === base) return currentSlug

  const { data: holderRow } = await db()
    .from('events')
    .select('id, status, posted_by_profile_id')
    .eq('slug', base)
    .maybeSingle()
  const holder = holderRow as { id: string; status: string; posted_by_profile_id: string | null } | null

  if (holder && holder.id !== eventId) {
    // Held by a published event, or by someone else's row: leave it alone and keep our suffix.
    if (holder.status !== 'draft' || holder.posted_by_profile_id !== posterProfileId) return currentSlug
    // Our own abandoned draft. Step it aside so the event a member actually published gets the
    // clean URL. Guarded on status='draft' so a concurrent publish of THAT draft wins instead.
    const { error: moveError } = await db()
      .from('events')
      .update({ slug: `${base}-${randomBytes(3).toString('hex')}` })
      .eq('id', holder.id)
      .eq('status', 'draft')
      .eq('posted_by_profile_id', posterProfileId)
    if (moveError) return currentSlug
  }

  return base
}

/** A url-safe, hard-to-guess one-time claim secret. */
function mintClaimToken(): string {
  return randomBytes(24).toString('base64url')
}

// ── Claim-link delivery to the organizer ──────────────────────────────────────
// When a member publishes an event they posted ON BEHALF of an organizer, we
// deliver the one-time claim link so the organizer can take it over. Email is the
// only auto-channel: a raw phone/handle has no SMS consent (cold-texting a stranger
// is not allowed), so those fall back to the manual copy-link card in the editor.

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

const APP_BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

/** A stable "Wed, Jul 10" style line for the claim email (UTC, matching how the
 *  rest of the event mail renders times). Null when there is no start time. */
function claimWhenLine(startsAt: string | null): string | null {
  if (!startsAt) return null
  const d = new Date(startsAt)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

interface ClaimInviteInput {
  eventId: string
  title: string | null
  slug: string | null
  startsAt: string | null
  location: string | null
  organizerName: string | null
  organizerContact: string | null
  posterProfileId: string | null
  claimToken: string
}

/** Best-effort: email the organizer their one-time claim link. Returns whether a
 *  message was queued and where to (so a UI can confirm), or why it was skipped.
 *  Never throws into the publish/claim flow. */
async function deliverClaimInvite(
  input: ClaimInviteInput,
): Promise<{ ok: boolean; sentTo?: string; reason?: 'no_contact' | 'not_email' | 'error' }> {
  const contact = (input.organizerContact ?? '').trim()
  if (!contact) return { ok: false, reason: 'no_contact' }
  if (!EMAIL_RE.test(contact)) return { ok: false, reason: 'not_email' }

  try {
    const admin = db()
    const posterName = input.posterProfileId
      ? ((await admin.from('profiles').select('display_name').eq('id', input.posterProfileId).maybeSingle())
          .data as { display_name?: string } | null)?.display_name ?? null
      : null
    const claimUrl = `${APP_BASE_URL}/events/claim/${input.claimToken}`
    const eventUrl = input.slug ? `${APP_BASE_URL}/events/${input.slug}` : APP_BASE_URL
    const { sendEventClaimInviteEmail } = await import('@/lib/email')
    await sendEventClaimInviteEmail({
      to: contact,
      organizerName: input.organizerName,
      posterName,
      eventTitle: (input.title ?? '').trim() || 'your event',
      whenLine: claimWhenLine(input.startsAt),
      location: input.location,
      claimUrl,
      eventUrl,
    })
    return { ok: true, sentTo: contact }
  } catch (err) {
    console.error('[poster-events] claim invite send failed', { eventId: input.eventId, err })
    return { ok: false, reason: 'error' }
  }
}

/** Re-send the claim link for a published, posted, unclaimed event to the organizer
 *  contact ON FILE (never an arbitrary address — only whoever controls that inbox can
 *  claim). Powers the public "Is this your event? Claim it" CTA. */
export async function resendClaimInvite(
  eventId: string,
): Promise<{ ok: boolean; sentTo?: string; error?: string }> {
  const { data } = await db()
    .from('events')
    .select('id, title, slug, starts_at, location, organizer_name, organizer_contact, posted_by_profile_id, claim_token, claimed_at, host_id, status')
    .eq('id', eventId)
    .maybeSingle()
  const ev = data as Record<string, unknown> | null
  if (!ev || ev.status !== 'published') return { ok: false, error: 'not_found' }
  if (ev.host_id || ev.claimed_at) return { ok: false, error: 'already_claimed' }
  if (!ev.claim_token) return { ok: false, error: 'not_claimable' }

  const res = await deliverClaimInvite({
    eventId: String(ev.id),
    title: (ev.title as string) ?? null,
    slug: (ev.slug as string) ?? null,
    startsAt: (ev.starts_at as string) ?? null,
    location: (ev.location as string) ?? null,
    organizerName: (ev.organizer_name as string) ?? null,
    organizerContact: (ev.organizer_contact as string) ?? null,
    posterProfileId: (ev.posted_by_profile_id as string) ?? null,
    claimToken: String(ev.claim_token),
  })
  if (res.ok) return { ok: true, sentTo: res.sentTo }
  return { ok: false, error: res.reason === 'no_contact' || res.reason === 'not_email' ? 'no_email_on_file' : 'send_failed' }
}

// ── Create / read / update drafts (owner-scoped) ─────────────────────────────

interface DraftInput {
  title?: string
  description?: string
  startsAt?: string | null
  endsAt?: string | null
  location?: string
  priceCents?: number | null
  organizerName?: string
  organizerContact?: string
  domain?: DomainSlug | null
  posterPath?: string | null
  /** The rich, flexible poster harvest. Persisted as the events.details JSONB. */
  details?: EventDetails | null
  /** LIVE-3263: a FlowWeb private claim draft starts 'private' (only its claim link opens it). Default public. */
  visibility?: 'public' | 'private'
  /** The Space this draft belongs to (already AUTHZ-checked by the action: the caller is an
   *  editor+ of it). Stamps space_id (placement) AND host_space_id (the hosting entity), so a
   *  wizard-drafted space event publishes as the space's event, not a personal one. */
  spaceId?: string | null
}

/** Insert a poster-scanned event as a DRAFT, owned by the poster. host_id stays
 *  null (it is set at publish/claim). scope is the poster's region, scope_type
 *  'public' (a posted town event is not tied to a circle). */
export async function createEventDraft(
  posterProfileId: string,
  input: DraftInput,
): Promise<{ id: string } | null> {
  const scopeId = await resolveRegionScopeId(posterProfileId)
  if (!scopeId) return null
  const domainId = await resolveDomainId(input.domain ?? null)
  const title = (input.title ?? '').trim() || 'Untitled event'

  const { data, error } = await db()
    .from('events')
    .insert({
      title,
      description: emptyToNull(input.description),
      location: emptyToNull(input.location),
      starts_at: input.startsAt ?? null,
      ends_at: input.endsAt ?? null,
      status: 'draft',
      source: 'poster_scan',
      posted_by_profile_id: posterProfileId,
      host_id: null,
      poster_path: input.posterPath ?? null,
      domain_id: domainId,
      scope_type: 'public',
      scope_id: scopeId,
      visibility: input.visibility === 'private' ? 'private' : 'public',
      price_cents: input.priceCents ?? null,
      organizer_name: emptyToNull(input.organizerName),
      organizer_contact: emptyToNull(input.organizerContact),
      details: input.details ?? {},
      slug: await mintSlug(title, input.startsAt ?? null),
      // Space attribution (already authz-checked by the caller): placement + hosting entity.
      // host_space_id / space_id are newer than the generated types — the cast below reaches them.
      ...(input.spaceId ? { space_id: input.spaceId, host_space_id: input.spaceId } : {}),
    } as Database['public']['Tables']['events']['Insert'])
    .select('id')
    .maybeSingle()

  if (error || !data) return null
  return { id: String(data.id) }
}

/** Read one of the poster's own drafts (or published events they posted). */
export async function getMyDraft(posterProfileId: string, id: string): Promise<EventDraft | null> {
  const { data } = await db()
    .from('events')
    .select(COLS)
    .eq('id', id)
    .eq('posted_by_profile_id', posterProfileId)
    .maybeSingle()
  return data ? mapDraft(data as unknown as Record<string, unknown>) : null
}

/**
 * The poster's UNFINISHED captured events, newest first: the third row kind on `/drafts`
 * (owner ruling 2026-08-12, "fold /events/drafts into /drafts as a third row kind").
 *
 * WHY THE STATUS FILTER IS PART OF THE READ. This used to be `listMyDrafts`, which returned
 * every row the member had ever captured — draft, published, claimed and removed — because it
 * fed a page called "My drafts" that was really a captured-events history. `/drafts` promises
 * something narrower and says so in its own heading: nothing on it is made yet. A published
 * event IS made, so it is not a draft, and it already has two homes (the member's own listing
 * on `/events`, which reads `host_id OR posted_by_profile_id`, and the operator board at
 * `/admin/events`). Filtering in SQL rather than in the page keeps the surface's promise and
 * the query in agreement, and stops a heavy poster pulling a hundred finished rows over the
 * wire to throw nearly all of them away.
 *
 * Owner-scoped end to end: `posted_by_profile_id` is the caller's own id, resolved from the
 * session by the page.
 */
export async function listMyUnfinishedEventDrafts(
  posterProfileId: string,
  limit = 100,
): Promise<EventDraft[]> {
  const { data } = await db()
    .from('events')
    .select(COLS)
    .eq('posted_by_profile_id', posterProfileId)
    .eq('status', 'draft')
    .is('removed_at', null)
    .order('created_at', { ascending: false })
    .limit(limit)
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapDraft)
}

interface DraftPatch {
  title?: string
  description?: string | null
  startsAt?: string | null
  endsAt?: string | null
  location?: string | null
  priceCents?: number | null
  organizerName?: string | null
  organizerContact?: string | null
  domain?: DomainSlug | null
  details?: EventDetails | null
}

/** Patch a draft the poster owns. Only DRAFT rows are editable here. */
export async function updateEventDraft(
  posterProfileId: string,
  id: string,
  patch: DraftPatch,
): Promise<boolean> {
  const u: Record<string, unknown> = {}
  if (patch.title !== undefined) u.title = patch.title.trim() || 'Untitled event'
  if (patch.description !== undefined) u.description = emptyToNull(patch.description)
  if (patch.startsAt !== undefined) u.starts_at = patch.startsAt
  if (patch.endsAt !== undefined) u.ends_at = patch.endsAt
  if (patch.location !== undefined) u.location = emptyToNull(patch.location)
  if (patch.priceCents !== undefined) u.price_cents = patch.priceCents
  if (patch.organizerName !== undefined) u.organizer_name = emptyToNull(patch.organizerName)
  if (patch.organizerContact !== undefined) u.organizer_contact = emptyToNull(patch.organizerContact)
  if (patch.domain !== undefined) u.domain_id = await resolveDomainId(patch.domain)
  if (patch.details !== undefined) u.details = patch.details ?? {}
  if (Object.keys(u).length === 0) return true

  const { error } = await db()
    .from('events')
    .update(u as Database['public']['Tables']['events']['Update'])
    .eq('id', id)
    .eq('posted_by_profile_id', posterProfileId)
    .eq('status', 'draft')
  return !error
}

// ── Publish ──────────────────────────────────────────────────────────────────

export type DraftOwnership = 'mine' | 'posted'

export interface PublishResult {
  slug: string
  claimToken?: string
  /** The scaled event_posted Zaps actually awarded (0 when throttled or 'mine'). */
  zapsAwarded?: number
  /** When the claim link was auto-emailed to the organizer, the address it went to.
   *  Undefined when no email was on file (the editor then shows the manual copy card). */
  claimSentTo?: string
}

/**
 * Publish a draft the poster owns.
 *   • ownership 'mine'  → the poster IS the organizer. Set host_id=poster,
 *     status=published. Award event_host + tick the hosting streak (mirrors
 *     createEvent). No claim token.
 *   • ownership 'posted'→ posted on behalf of an organizer. host_id stays null,
 *     mint a claim_token, and award the SCALED event_posted via the honesty
 *     metric (skipped entirely when the multiplier is 0). Idempotent on the
 *     ledger key event_posted:<id>.
 */
export async function publishEventDraft(
  posterProfileId: string,
  id: string,
  ownership: DraftOwnership,
): Promise<PublishResult | null> {
  const draft = await getMyDraft(posterProfileId, id)
  if (!draft || draft.status !== 'draft') return null

  const admin = db()
  const nowIso = new Date().toISOString()

  // Take the canonical slug if this draft can have it (see claimCanonicalSlug). Runs BEFORE the
  // status flip so the event is never publicly reachable under a URL we are about to change.
  const finalSlug = await claimCanonicalSlug(posterProfileId, id, draft.title, draft.startsAt, draft.slug)

  if (ownership === 'mine') {
    const { error } = await admin
      .from('events')
      .update({
        status: 'published',
        published_at: nowIso,
        host_id: posterProfileId,
        ...(finalSlug && finalSlug !== draft.slug ? { slug: finalSlug } : {}),
      })
      .eq('id', id)
      .eq('posted_by_profile_id', posterProfileId)
      .eq('status', 'draft')
    if (error) return null

    // Reward hosting (mirrors createEvent). Best-effort: never break publish.
    processGamificationEvent({ type: 'event_host', profileId: posterProfileId }).catch(() => {})
    await awardZapsForAction(posterProfileId, 'event_host').catch(() => {})
    await recordStreakActivity(posterProfileId, 'hosting').catch(() => {})
    return { slug: finalSlug ?? draft.slug ?? '', zapsAwarded: 0 }
  }

  // ownership === 'posted'
  const claimToken = mintClaimToken()
  const { error } = await admin
    .from('events')
    .update({
      status: 'published',
      published_at: nowIso,
      claim_token: claimToken,
      ...(finalSlug && finalSlug !== draft.slug ? { slug: finalSlug } : {}),
    })
    .eq('id', id)
    .eq('posted_by_profile_id', posterProfileId)
    .eq('status', 'draft')
  if (error) return null

  // Auto-deliver the claim link to the organizer when we have their email. Best-effort:
  // a send failure or a non-email contact never breaks publish (the editor falls back to
  // the manual copy-link card). Awaited so the editor can confirm "we emailed them".
  const invite = await deliverClaimInvite({
    eventId: id,
    title: draft.title,
    // The PROMOTED slug, not the draft's: the claim invite is an email we are about to send, and
    // pointing it at the pre-publish slug would deliver a link that 404s the moment it is opened.
    slug: finalSlug ?? draft.slug,
    startsAt: draft.startsAt,
    location: draft.location,
    organizerName: draft.organizerName,
    organizerContact: draft.organizerContact,
    posterProfileId,
    claimToken,
  })

  // Scaled event_posted reward, exactly-once on event_posted:<id>. Skip the award
  // when the honesty multiplier zeros it out (throttled posters earn nothing).
  let zapsAwarded = 0
  try {
    const reward = await scaledPostReward(posterProfileId)
    if (reward.amount > 0) {
      const { recorded } = await recordEngagementEvent({
        idempotencyKey: `event_posted:${id}`,
        source: 'task',
        eventType: 'event.posted',
        actorProfileId: posterProfileId,
        context: { eventId: id, kind: 'event_posted', band: reward.band, amount: reward.amount },
      })
      if (recorded) {
        const res = await awardZapsForAction(posterProfileId, 'event_posted', reward.amount)
        zapsAwarded = res.amount
      }
    }
  } catch {
    /* rewards are best-effort; a failed grant must not break publish */
  }

  return { slug: finalSlug ?? draft.slug ?? '', claimToken, zapsAwarded, claimSentTo: invite.sentTo }
}

// ── Poster notifications ─────────────────────────────────────────────────────
// The poster hears about the two moments that matter after they publish: an
// organizer CLAIMED their event (the handshake landed) or staff REMOVED it (and
// the Zaps came back). Best-effort by design: a notification hiccup must never
// break a claim or a removal, so failures log and the caller moves on.

/** Insert a notification to the poster unless an identical one already exists
 *  for this recipient + type + event (idempotent-ish: re-running a claim or a
 *  removal never double-notifies). Never throws. */
async function insertPosterNotification(
  posterId: string,
  type: 'event_claimed' | 'event_removed',
  eventId: string,
  body: string,
): Promise<void> {
  try {
    const admin = db()
    const { data: existing } = await admin
      .from('notifications')
      .select('id')
      .eq('recipient_id', posterId)
      .eq('type', type)
      .eq('reference_id', eventId)
      .limit(1)
      .maybeSingle()
    if (existing) return
    const { error } = await admin.from('notifications').insert({
      recipient_id: posterId,
      actor_id: null,
      type,
      reference_type: 'event',
      reference_id: eventId,
      body,
    })
    if (error) console.error('[poster-events] notify failed', { type, eventId, error: error.message })
  } catch (err) {
    console.error('[poster-events] notify threw', { type, eventId, err })
  }
}

/** Tell the poster their posted event was claimed (organizer handshake or admin
 *  assign). Exported so the admin assign-host path sends the exact same note.
 *  `bonusPaid` appends the claim-bonus line for a VALID claim only. */
export async function notifyPosterEventClaimed(
  posterId: string,
  eventId: string,
  title: string | null,
  bonusPaid: boolean,
): Promise<void> {
  const name = (title ?? '').trim() || 'your posted event'
  const body =
    `The organizer claimed ${name}. Your posted event is now theirs to run.` +
    (bonusPaid ? ' You earned the claim bonus.' : '')
  await insertPosterNotification(posterId, 'event_claimed', eventId, body)
}

/** Tell the poster their posted event was removed, and (when a clawback ran)
 *  that the posting Zaps came back off their balance. */
async function notifyPosterEventRemoved(
  posterId: string,
  eventId: string,
  title: string | null,
  reason: string,
  clawedBack: number,
): Promise<void> {
  const name = (title ?? '').trim() || 'Your posted event'
  const cleanReason = reason.replace(/[.\s]+$/, '')
  const body =
    `${name} was removed: ${cleanReason}.` +
    (clawedBack > 0 ? ' The Zaps from posting it were returned.' : '')
  await insertPosterNotification(posterId, 'event_removed', eventId, body)
}

// ── Claim ────────────────────────────────────────────────────────────────────

export interface ClaimResult {
  slug: string
}

/**
 * Copy an event's public images (cover + gallery, all event-media paths) into the CLAIMER's Loom, so
 * the organizer who just took the event over can reuse them. Best-effort + idempotent (copyImageToLoom
 * skips a path already in the space's Loom) — a Loom miss never fails the claim, and a claimer who runs
 * no space is a silent no-op.
 */
async function copyEventImagesToLoom(eventId: string, claimerProfileId: string): Promise<void> {
  try {
    const spaceId = await resolveProfileLoomSpaceId(claimerProfileId)
    if (!spaceId) return
    const admin = db()
    const { data } = await admin
      .from('events')
      .select('title, cover_image_path, gallery_image_paths')
      .eq('id', eventId)
      .maybeSingle()
    const row = data as { title?: string | null; cover_image_path?: string | null; gallery_image_paths?: string[] | null } | null
    if (!row) return
    // Unified gallery: cover == gallery[0], so the gallery already covers the header. Dedupe defensively.
    const paths = [...new Set([...(row.gallery_image_paths ?? []), ...(row.cover_image_path ? [row.cover_image_path] : [])])]
    for (const path of paths) {
      if (!path) continue
      const { data: pub } = admin.storage.from('event-media').getPublicUrl(path)
      await copyImageToLoom({
        spaceId,
        storageBucket: 'event-media',
        storagePath: path,
        url: pub.publicUrl,
        title: row.title ?? null,
        // The claimer owns the Loom we resolved, so stamp them as the uploader. But these images came
        // WITH the claimed event — the claimer never uploaded them — so mark them 'event-claim' to keep
        // them OUT of personal "My uploads" (they still appear in the space's own folder).
        createdBy: claimerProfileId,
        source: 'event-claim',
      })
    }
  } catch {
    /* best-effort: bringing the images into the Loom must never break the claim */
  }
}

/** Hand the claimer every other unclaimed date of the claimed event's series. Same CAS as the claim itself. */
async function claimSeriesSiblings(
  admin: ReturnType<typeof db>,
  ev: Record<string, unknown>,
  claimerProfileId: string,
): Promise<void> {
  const claimed: SeriesKey = {
    id: String(ev.id),
    parentEventId: (ev.parent_event_id as string | null) ?? null,
    title: (ev.title as string | null) ?? null,
    postedBy: (ev.posted_by_profile_id as string | null) ?? null,
    spaceId: (ev.space_id as string | null) ?? null,
    organizerName: (ev.organizer_name as string | null) ?? null,
  }
  const anchor = claimed.parentEventId ?? claimed.id
  const cols = 'id, parent_event_id, title, posted_by_profile_id, space_id, organizer_name, starts_at, time_zone'
  const [series, repeats] = await Promise.all([
    admin
      .from('events')
      .select(cols)
      .or(`id.eq.${anchor},parent_event_id.eq.${anchor}`)
      .is('host_id', null)
      .is('claimed_at', null)
      .is('removed_at', null)
      .eq('status', 'published'),
    claimed.postedBy && claimed.title
      ? admin
          .from('events')
          .select(cols)
          .eq('posted_by_profile_id', claimed.postedBy)
          .eq('title', claimed.title)
          .is('host_id', null)
          .is('claimed_at', null)
          .is('removed_at', null)
          .eq('status', 'published')
      : Promise.resolve({ data: [] as unknown[] }),
  ])
  const now = new Date()
  const ids = new Set<string>()
  const rows = [...((series.data ?? []) as Record<string, unknown>[]), ...((repeats.data ?? []) as Record<string, unknown>[])]
  for (const r of rows) {
    const candidate = {
      id: String(r.id),
      parentEventId: (r.parent_event_id as string | null) ?? null,
      title: (r.title as string | null) ?? null,
      postedBy: (r.posted_by_profile_id as string | null) ?? null,
      spaceId: (r.space_id as string | null) ?? null,
      organizerName: (r.organizer_name as string | null) ?? null,
      startsAt: (r.starts_at as string | null) ?? null,
      timeZone: (r.time_zone as string | null) ?? null,
    }
    if (isSameSeries(claimed, candidate, now)) ids.add(candidate.id)
  }
  if (ids.size === 0) return
  await admin
    .from('events')
    .update({ host_id: claimerProfileId, claimed_at: new Date().toISOString() })
    .in('id', [...ids])
    .is('host_id', null)
    .is('claimed_at', null)
}

/**
 * An organizer claims a posted, unclaimed event with its one-time token. They
 * become the host; the token is cleared. The POSTER (posted_by_profile_id), not
 * the claimer, gets the event_claim_bonus, exactly-once on event_claim_bonus:<id>.
 * For a circle-scoped event we upsert membership; a public-scope town event has no
 * circle, so no membership is touched.
 */
export async function claimEvent(
  claimerProfileId: string,
  claimToken: string,
): Promise<ClaimResult | null> {
  const token = (claimToken ?? '').trim()
  if (!token) return null
  const admin = db()

  const { data } = await admin
    .from('events')
    .select(
      'id, title, slug, host_id, claimed_at, removed_at, scope_type, scope_id, posted_by_profile_id, status, parent_event_id, space_id, organizer_name, details, visibility',
    )
    .eq('claim_token', token)
    .eq('status', 'published')
    .maybeSingle()
  const ev = data as Record<string, unknown> | null
  if (!ev) return null
  if (ev.host_id || ev.claimed_at || ev.removed_at) return null
  // LIVE-3263: a private claim draft past its 30 days is gone, even if the nightly sweep has not run yet.
  const privateDraft = readPrivateDraft(ev.details)
  if (privateDraft && !isLivePrivateDraft(ev.details, ev.visibility as string | null)) return null

  const eventId = String(ev.id)
  const slug = (ev.slug as string) ?? ''
  const posterId = (ev.posted_by_profile_id as string | null) ?? null

  // Keep claim_token (not nulled): claimed_at + host_id are the consumed markers the CAS filters on, and
  // keeping the token lets the host who re-opens their used link be redirected to their event instead of
  // hitting a 404 (mirrors lib/spaces/claim.ts).
  // LIVE-3263: claiming a private draft is the organizer pressing Publish. It goes public under their
  // account in the same write, and its preview-only marker (with their photos) is dropped.
  const claimedAt = new Date().toISOString()
  const { data: won, error } = await admin
    .from('events')
    .update({
      host_id: claimerProfileId,
      claimed_at: claimedAt,
      ...(privateDraft ? { visibility: 'public', details: publishedDetails(ev.details, claimedAt) } : {}),
    } as never)
    .eq('id', eventId)
    // SEC-079: the token read above must still be the event's token. A regenerated link revokes the old
    // one, so a tap on the old link that raced the regeneration matches no row.
    .eq('claim_token', token)
    .eq('status', 'published')
    .is('host_id', null)
    .is('claimed_at', null)
    .select('id')
  if (error) return null
  // SEC-067: the CAS above only helps if we READ its result. Two taps on the same link both pass the
  // check above; the one whose write matched no row lost the race and must stop here, before the
  // series, circle membership, poster bonus and notices run for an event that is not theirs.
  if (!Array.isArray(won) || won.length === 0) return null

  // A claim takes the whole series, not one date (LIVE-2634). Best-effort: the claimed date is already theirs.
  await claimSeriesSiblings(admin, ev, claimerProfileId).catch(() => {})

  // Circle-scoped events: make the claimer a member/host. Public town events have
  // no circle, so skip membership entirely.
  if (ev.scope_type === 'circle' && ev.scope_id) {
    await admin
      .from('memberships')
      .upsert(
        { profile_id: claimerProfileId, circle_id: String(ev.scope_id), status: 'active', volunteer_role: 'host' },
        { onConflict: 'profile_id,circle_id' },
      )
      .then(() => {}, () => {})
  }

  // Anti-claim-farming: a claim ALWAYS transfers ownership (done above), but it
  // only pays the poster a bonus and counts toward quality when it passes the
  // trust gate. Self-claims, reciprocal rings, and fresh sockpuppets pay nothing.
  let claimValid = false
  let claimReason: string | null
  try {
    const trust = await isValidClaim(posterId, claimerProfileId)
    claimValid = trust.valid
    claimReason = trust.reason
  } catch {
    // If the trust read fails we cannot prove the claim is honest, so withhold
    // the bonus rather than risk paying a farmed claim.
    claimValid = false
    claimReason = 'trust_check_failed'
  }

  // Reward the POSTER (not the claimer), exactly-once on event_claim_bonus:<id>,
  // ONLY for a valid claim.
  let bonusPaid = false
  if (posterId && claimValid) {
    try {
      const { recorded } = await recordEngagementEvent({
        idempotencyKey: `event_claim_bonus:${eventId}`,
        source: 'task',
        eventType: 'event.claim_bonus',
        actorProfileId: posterId,
        context: { eventId, kind: 'event_claim_bonus', claimerProfileId },
      })
      if (recorded) await awardZapsForAction(posterId, 'event_claim_bonus')
      bonusPaid = true
    } catch {
      /* bonus is best-effort */
    }
  }

  // The claimer now owns this event, so bring its images into THEIR Loom to reuse later. Best-effort
  // + idempotent (copyImageToLoom skips a path already filed); a Loom miss never fails the claim.
  await copyEventImagesToLoom(eventId, claimerProfileId)

  // Tell the poster the handshake landed (skip self-claims: no news to deliver).
  // Best-effort + idempotent inside the helper; a notify failure never fails the
  // claim itself.
  if (posterId && posterId !== claimerProfileId) {
    await notifyPosterEventClaimed(posterId, eventId, (ev.title as string) ?? null, bonusPaid)
  }

  // Log the claim itself on the ledger (separate key from the bonus). Record
  // whether it was a VALID claim so the quality math can count only honest
  // claims toward the engaged/claimed signals.
  await recordEngagementEvent({
    idempotencyKey: `event_claimed:${eventId}`,
    source: 'web',
    eventType: 'event.claimed',
    actorProfileId: claimerProfileId,
    context: { eventId, slug, kind: 'event_claim', valid: claimValid, reason: claimReason, claimerProfileId },
  }).catch(() => {})

  // A claimed event is a warm creator lead (LIVE-2651): open it on Frequency's pipeline and tell the
  // team. Best-effort inside the helper; it never fails the claim.
  await onEventClaimed({ eventId, title: (ev.title as string) ?? null, slug, claimerProfileId }).catch(() => {})

  return { slug }
}

// ── Remove + clawback (staff / service) ──────────────────────────────────────

interface RemoveResult {
  removed: boolean
  /** The Zaps clawed back from the poster for this event (0 if none / already done). */
  clawedBack: number
}

/**
 * Staff removes a posted event (spam / abuse). Sets removed_at + reason, cancels
 * it, and CLAWS BACK the poster's event_posted Zaps for THIS event by appending a
 * negative ledger row. The clawback is idempotent on event_posted_reversal:<id>
 * (an engagement_events sentinel), so re-running removal never double-reverses.
 * This is what makes spam unprofitable: the reward is undone when the event is
 * pulled.
 */
export async function reportRemoveEvent(eventId: string, reason: string): Promise<RemoveResult> {
  const admin = db()
  const cleanReason = (reason ?? '').trim().slice(0, 500) || 'Removed by staff.'

  const { data } = await admin
    .from('events')
    .select('id, title, posted_by_profile_id, removed_at')
    .eq('id', eventId)
    .maybeSingle()
  const ev = data as {
    id: string
    title: string | null
    posted_by_profile_id: string | null
    removed_at: string | null
  } | null
  if (!ev) return { removed: false, clawedBack: 0 }

  const alreadyRemoved = !!ev.removed_at
  const removedAt = ev.removed_at ?? new Date().toISOString()
  const { error } = await admin
    .from('events')
    // Removal also flips is_cancelled; stamp the cancel audit trail (H1-3) reusing removedAt
    // so the two timestamps stay consistent. No actor in this signature today → cancelled_by null.
    .update({ removed_at: removedAt, removed_reason: cleanReason, is_cancelled: true, cancelled_at: removedAt, cancelled_by: null, cancellation_reason: cleanReason } as unknown as Database['public']['Tables']['events']['Update'])
    .eq('id', eventId)
  if (error) return { removed: false, clawedBack: 0 }

  // Already removed once: do not re-claw (the reversal key would also block it,
  // but short-circuit to avoid an extra ledger read).
  if (alreadyRemoved) return { removed: true, clawedBack: 0 }

  let clawedBack = 0
  const posterId = ev.posted_by_profile_id
  if (posterId) {
    try {
      // Exactly-once reversal: the sentinel key blocks a second clawback even
      // across retries / repeated removals.
      const { recorded } = await recordEngagementEvent({
        idempotencyKey: `event_posted_reversal:${eventId}`,
        source: 'system',
        eventType: 'event.posted_reversed',
        actorProfileId: posterId,
        context: { eventId, kind: 'event_posted_reversal', reason: cleanReason },
      })
      if (recorded) {
        // Find what was actually granted for this event's post, and reverse it.
        const granted = await grantedPostAmount(eventId)
        if (granted > 0) {
          const { error: revErr } = await admin.from('zap_transactions').insert({
            profile_id: posterId,
            action_type: 'event_posted_reversal',
            amount: -granted,
            metadata: { eventId, reason: cleanReason },
          })
          if (!revErr) clawedBack = granted
        }
      }
    } catch {
      /* clawback is best-effort; removal still stands */
    }

    // Tell the poster what happened (and that the posting Zaps came back, when
    // they did). Best-effort + idempotent inside the helper.
    await notifyPosterEventRemoved(posterId, eventId, ev.title, cleanReason, clawedBack)
  }

  return { removed: true, clawedBack }
}

/** How many event_posted Zaps were actually granted for this event. The publish
 *  path records the scaled amount in the engagement_events context under
 *  event_posted:<id>; that event-keyed ledger row is authoritative, so the
 *  reversal undoes exactly what was paid. */
async function grantedPostAmount(eventId: string): Promise<number> {
  const { data } = await db()
    .from('engagement_events')
    .select('context')
    .eq('idempotency_key', `event_posted:${eventId}`)
    .maybeSingle()
  const ctx = (data as { context?: { amount?: number } } | null)?.context
  const amount = typeof ctx?.amount === 'number' ? ctx.amount : 0
  return amount > 0 ? Math.round(amount) : 0
}

// LIVE-3217 (funnel repair 2026-12-08): "Claim this event" on a found event sends a signed-out organizer to /join with
// ?next=/events/<slug>?claim=<token>. The join card used to read "Join the beta" with no word of the event, right
// after a banner that said claiming takes one tap. This reads the event's title for the card, only when the token
// still names that unclaimed, published event, so a guessed or used token shows the plain card.
const CLAIM_NEXT_RE = /^\/events\/([a-z0-9-]+)\?(?:[^#]*&)?claim=([A-Za-z0-9_-]{8,})(?:[&#]|$)/

export async function claimTitleFor(next: string | undefined): Promise<string | undefined> {
  const m = next ? CLAIM_NEXT_RE.exec(next) : null
  if (!m) return undefined
  try {
    const { data } = await db()
      .from('events')
      .select('title, slug, host_id, claimed_at, removed_at')
      .eq('claim_token', m[2])
      .eq('status', 'published')
      .maybeSingle()
    const ev = data as { title: string | null; slug: string | null; host_id: string | null; claimed_at: string | null; removed_at: string | null } | null
    if (!ev || ev.slug !== m[1] || ev.host_id || ev.claimed_at || ev.removed_at) return undefined
    return ev.title?.trim() || undefined
  } catch {
    return undefined
  }
}

// ── ASK BEFORE LISTING, the IO half (LIVE-3252) ─────────────────────────────────────────────────────
// The organizer answers from the one-time link in our note, with no account: the token is the bearer, exactly
// as the claim link already is. "Yes" records their yes and keeps it public; "Take it down" removes it at once
// (and every unclaimed date of the same series). The pure reading is lib/events/listing-consent.ts.
// authz-delegated: the one-time claim token is the authority, checked against an unclaimed, unremoved,
// published row.
type ListingAnswer = 'yes' | 'no'

/** Answer a preview by its token. Returns the event slug on success, null when the token is not a live,
 *  unclaimed listing (already answered, claimed, removed, or unknown, so a guessed token learns nothing). */
export async function answerListing(token: string, answer: ListingAnswer): Promise<{ slug: string; answer: ListingAnswer } | null> {
  const t = (token ?? '').trim()
  if (t.length < 8) return null
  const admin = db()
  const { data } = await admin
    .from('events')
    .select('id, slug, parent_event_id, details, visibility, source, host_id, claimed_at, posted_by_profile_id, removed_at')
    .eq('claim_token', t)
    .eq('status', 'published')
    .maybeSingle()
  const ev = data as Record<string, unknown> | null
  if (!ev || !ev.slug || ev.removed_at || ev.host_id || ev.claimed_at) return null
  // A private claim draft (LIVE-3263) goes public only by Publish, which is a claim under their account, so
  // a "yes" here never makes one public. Its take-down (delete) works like any other.
  if (answer === 'yes' && readPrivateDraft(ev.details)) return null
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
            // A deleted private draft (LIVE-3263) drops their photos at once; the row itself goes in the
            // nightly delete when its 30 days end, and until then its link says it is deleted.
            details: withListingConsent(withoutPreviewPhotos(r.details), 'declined', now, 'link'),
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

// ── Private claim drafts: the 30-day delete (LIVE-3263) ─────────────────────

/** Delete every private claim draft nobody published before it expired. One bulk statement for the nightly
 *  retention job: private, unclaimed, hostless, and past details.private_draft.expires_at (ISO strings sort
 *  as time). Never throws: a failure is logged and the next night tries again. Returns how many went. */
export async function deleteExpiredPrivateDrafts(now: Date = new Date()): Promise<number> {
  const { data, error } = await db()
    .from('events')
    .delete()
    .eq('visibility', 'private')
    .is('claimed_at', null)
    .is('host_id', null)
    .not('details->private_draft->>expires_at', 'is', null)
    .lt('details->private_draft->>expires_at', now.toISOString())
    .select('id')
  if (error) {
    log.error('events.private_draft_sweep_failed', { error: error.message })
    return 0
  }
  return (data ?? []).length
}
