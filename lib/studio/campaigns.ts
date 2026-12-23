// Studio campaigns: segments (who) + the email body builder. Send orchestration
// lives in the campaigns server action. Server-only; untyped client view until
// types regenerate. v1 targets member contacts (so the profile-based unsubscribe
// works); lead/non-member segments come with a contact-based unsubscribe later.

import { createAdminClient } from '@/lib/supabase/admin'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { resolveSegmentProfileIds, listSegmentChoices } from '@/lib/traits/segments'
import {
  parsePlaceSelector,
  resolvePlaceTreeProfileIds,
  type PlaceType,
} from '@/lib/messaging/place-tree'
import { resolveEventDispatchAudience } from '@/lib/events/dispatch-audience'
import { plainTextEmail } from '@/lib/email-studio/shell'
import { isQuietSegment, quietWindow } from '@/lib/email-studio/quiet'

/** A built-in audience, a trait segment (`seg:<slug>`), a place-tree selector
 *  (`circle:<id>` / `hub:<id>` / `nexus:<id>`, CRM Phase 5), an event RSVP audience
 *  (`event:<id>`), or a direct member/contact selector the Resonance CRM composer uses:
 *  `profile:<id>` / `contact:<id>` (one member) and `profiles:<id,...>` / `contacts:<id,...>`
 *  (an ad-hoc set). */
export type SegmentKey = string

// A hard cap so a malformed / hostile ad-hoc key can never resolve an unbounded id list in one pass.
const MAX_ADHOC_IDS = 5_000

/** Pure: split a comma-separated id list (`a, b, ,c`) into a trimmed, de-duplicated, capped array. */
function parseIdList(raw: string): string[] {
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return [...new Set(ids)].slice(0, MAX_ADHOC_IDS)
}

/** Trait-segment keys are namespaced so they can't collide with built-ins. */
export const TRAIT_SEGMENT_PREFIX = 'seg:'

export const BUILTIN_SEGMENTS: { key: SegmentKey; label: string }[] = [
  { key: 'members', label: 'All members (not unsubscribed)' },
  // EMAIL-100 (2026-12-01): the Founding Year price emails go to members who do not already hold a Founder seat. Same
  // rule as `members`, minus the owner of every Space with an active founding_members row (and a seat's own profile).
  { key: 'members_not_founders', label: 'All members except Founding Members (no active Founder seat)' },
  { key: 'subscribed_members', label: 'Subscribed members only' },
  // Entire contact list — EVERYONE in the root-space contact book: members, site sign-ups, AND the
  // imported list (source='import', which has no Frequency account). Unlike every other builtin, this
  // does NOT require a profile_id, so the imported cold list IS included and reached as ordinary opt-out
  // subscribers (owner directive: "treat them as normal email subscribers who haven't confirmed"). At
  // send time a profile-less contact is gated by the hard suppression list (global OR root-space) plus
  // the not-unsubscribed filter, and unsubscribes via a per-address space-scoped token. Use this for a
  // warm-up series to an owned list; keep `site_signups` for a blast that must EXCLUDE the import.
  // EMAIL-082 (owner, 2026-11-19): the imported list is Daniel Tyack's personal list. A brand campaign to this
  // audience reaches an imported contact only once they opted in (consent_state 'subscribed').
  { key: 'all_contacts', label: 'Entire contact list (members, plus imported contacts who opted in)' },
  // Imported contact list ONLY — just the contacts uploaded from an outside list (source='import'),
  // the mirror image of `site_signups`. Reaches the owned imported list and NOTHING else (no members,
  // no site sign-ups), as opt-out subscribers (same owner directive as all_contacts). Use this to write
  // to just the people you brought over, separately from your on-site audience.
  // EMAIL-082 (owner, 2026-11-19): this list came from Daniel Tyack's personal email list, so it only ever gets
  // mail sent as him (lib/email-studio/personal-list.ts refuses any other From name at schedule and send).
  { key: 'imported_contacts', label: "Daniel Tyack's personal list (sends as Daniel only)" },
  // Site sign-ups only — organic members, with the imported email list (source='import')
  // held out. This is the audience for a blast that should reach people who joined ON the
  // site but NOT contacts we uploaded from an outside list. The hold-out is by SOURCE, so it
  // stays correct even after an imported contact later signs up (their contacts row keeps
  // source='import', which no signup path overwrites). See the import commit (source='import')
  // and the profiles_sync_contact trigger (source='signup'/'backfill').
  { key: 'site_signups', label: 'Site sign-ups only (excludes imported list)' },
  // Beta Command Center audience (additive). Confirmed beta_waitlist contacts that
  // already hold a Frequency profile, so the profile-based unsubscribe still works.
  // Pre-account waitlist folks (no profile_id) are reached transactionally, not here.
  { key: 'beta_waitlist', label: 'Beta waitlist (confirmed, has account)' },
  // Quiet-member re-engagement (LIVE-2265, lib/email-studio/quiet.ts): subscribed members whose last visit is 14,
  // 30 or 60 days back. A campaign to one of these is evergreen: the daily trigger sends it, never the Send button.
  { key: 'quiet_14', label: 'Quiet 14 days (subscribed members, sent daily by the trigger)' },
  { key: 'quiet_30', label: 'Quiet 30 days (subscribed members, sent daily by the trigger)' },
  { key: 'quiet_60', label: 'Quiet 60 days (subscribed members, sent daily by the trigger)' },
]

/** A classified audience key. A place selector is one audience type that spans the place tree
 *  (circles/hubs/nexuses) the same way a trait segment spans the Member Data Platform. */
type ParsedSegmentKey =
  | { kind: 'builtin'; slug: string }
  | { kind: 'trait'; slug: string }
  | { kind: 'place'; place: PlaceType; id: string }
  | { kind: 'event'; id: string }
  | { kind: 'profiles'; ids: string[] }
  | { kind: 'contacts'; ids: string[] }

/** Pure: classify an audience key. A `circle:/hub:/nexus:<id>` string is a place selector; an
 *  `event:<id>` string is an event RSVP audience; `profile:<id>` / `profiles:<id,...>` and
 *  `contact:<id>` / `contacts:<id,...>` are the CRM composer's direct member / contact selectors;
 *  a `seg:<slug>` string is a trait segment; anything else is a built-in audience. Unit-tested.
 *  FAIL-SAFE: a bare prefix (no ids) reads as an EMPTY audience of that kind, never a fall-through
 *  to a built-in, so a malformed selector resolves to nobody rather than everybody. */
export function parseSegmentKey(key: string): ParsedSegmentKey {
  const place = parsePlaceSelector(key)
  if (place) return { kind: 'place', place: place.type, id: place.id }

  const trimmed = key.trim()

  // Direct member / contact selectors (Resonance CRM composer). The plural (ad-hoc set) forms are
  // checked first; `profiles:` never matches `profile:` and vice versa (the 's' precedes the colon).
  if (trimmed.startsWith('profiles:')) return { kind: 'profiles', ids: parseIdList(trimmed.slice('profiles:'.length)) }
  if (trimmed.startsWith('profile:')) return { kind: 'profiles', ids: parseIdList(trimmed.slice('profile:'.length)) }
  if (trimmed.startsWith('contacts:')) return { kind: 'contacts', ids: parseIdList(trimmed.slice('contacts:'.length)) }
  if (trimmed.startsWith('contact:')) return { kind: 'contacts', ids: parseIdList(trimmed.slice('contact:'.length)) }
  if (trimmed.startsWith('event:')) return { kind: 'event', id: trimmed.slice('event:'.length).trim() }

  return key.startsWith(TRAIT_SEGMENT_PREFIX)
    ? { kind: 'trait', slug: key.slice(TRAIT_SEGMENT_PREFIX.length) }
    : { kind: 'builtin', slug: key }
}

/** The send-gate category a broadcast to this audience uses. `subscribed_members` is the strict opt-IN
 *  marketing audience, so it rides the `marketing` scope (email_marketing, opt-in). Every other audience is
 *  the operator's own account-holders (members / site sign-ups / a trait or place segment of members / an
 *  event's guests / a hand-picked set), reached as an opt-OUT `lifecycle` send — a member/product newsletter
 *  a signed-in member can still unsubscribe from. Pure; unit-tested. */
export function sendCategoryForSegment(segment: SegmentKey): 'marketing' | 'lifecycle' {
  return parseSegmentKey(segment).kind === 'builtin' && (segment === 'subscribed_members' || isQuietSegment(segment))
    ? 'marketing'
    : 'lifecycle'
}

/** Built-in audiences + saved trait segments — the activation picker (Phase 4). */
export async function listSegmentOptions(): Promise<{ key: SegmentKey; label: string }[]> {
  const choices = await listSegmentChoices()
  return [
    ...BUILTIN_SEGMENTS,
    ...choices.map((c) => ({ key: `${TRAIT_SEGMENT_PREFIX}${c.slug}`, label: `Segment: ${c.name}` })),
  ]
}

export interface Recipient {
  contactId: string
  email: string
  /** The Frequency profile behind this contact, or null for a profile-less imported lead (only the
   *  `all_contacts` audience yields null). A profile drives the member send-gate + profile unsubscribe
   *  token; a null one is reached as an opt-out subscriber (suppression-gated, space unsubscribe token). */
  profileId: string | null
}

/** Platform campaigns read only Frequency's own contact book. A private contact captured by
 * another Space is not a platform audience, even when it names an existing member. Keep legacy
 * null-scoped platform contacts; a missing root never broadens the query to other tenants. */
function platformContacts(db: ReturnType<typeof createAdminClient>, rootId: string | null) {
  const q = db.from('contacts').select('id, email, profile_id, consent_state, source')
  return rootId ? q.or(`space_id.is.null,space_id.eq.${rootId}`) : q.is('space_id', null)
}

/** Rows PostgREST returns per request: it caps every response at 1,000 whatever the query asks for, so
 *  an unranged `select` over a larger audience silently stops at 1,000 people. */
const PAGE_SIZE = 1000

/** How many ids one `.in()` filter carries. Ids ride in the request URL, and a few thousand of them
 *  overflows it; 100 uuids is ~3.8 KB. */
const IN_CHUNK = 100

/** Read EVERY row a contacts query matches, a page at a time, ordered by id so a page boundary can
 *  neither skip nor repeat a row. This is what lets an audience be larger than 1,000 (a 10,000 person
 *  send used to resolve to its first 1,000 and report success). A read error THROWS: a partial
 *  audience must stop the send, not shrink it. Exported for the test. */
export async function readAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`Could not read the audience: ${error.message}`)
    const rows = data ?? []
    out.push(...rows)
    if (rows.length < PAGE_SIZE) return out
  }
}

/** Map a set of profile ids onto their member contacts (the send-seam shape), excluding
 *  unsubscribed contacts. The SAME query the trait / place / event / ad-hoc-profile paths all
 *  share: a contact must carry both a profile id and an email to be reachable. Fail-safe to []. */
async function recipientsForProfileIds(
  db: ReturnType<typeof createAdminClient>,
  profileIds: string[],
  rootId: string | null,
): Promise<Recipient[]> {
  const rows = await inChunks(profileIds, (chunk) => platformContacts(db, rootId).in('profile_id', chunk).neq('consent_state', 'unsubscribed'))
  return rows
    .filter((c) => c.profile_id && c.email)
    .map((c) => ({ contactId: c.id, email: c.email as string, profileId: c.profile_id as string }))
}

/** The profiles that already hold an active Founder seat: each seat's own profile and the owner of its Space.
 *  A read error THROWS, so a send to `members_not_founders` stops instead of reaching people who already paid. */
async function founderProfileIds(db: ReturnType<typeof createAdminClient>): Promise<Set<string>> {
  const { data: seats, error } = await db.from('founding_members').select('space_id, profile_id').eq('status', 'active')
  if (error) throw new Error(`Could not read Founder seats: ${error.message}`)
  const out = new Set<string>()
  const spaceIds: string[] = []
  for (const seat of seats ?? []) {
    if (seat.profile_id) out.add(seat.profile_id as string)
    if (seat.space_id) spaceIds.push(seat.space_id as string)
  }
  if (spaceIds.length) {
    const { data: spaces, error: spaceErr } = await db.from('spaces').select('owner_profile_id').in('id', spaceIds)
    if (spaceErr) throw new Error(`Could not read Founder Spaces: ${spaceErr.message}`)
    for (const sp of spaces ?? []) if (sp.owner_profile_id) out.add(sp.owner_profile_id as string)
  }
  return out
}

/** Contacts for a long list of ids, asked for in parts short enough for a URL. Any failed part throws. */
async function inChunks(ids: string[], query: (chunk: string[]) => ReturnType<typeof platformContacts>) {
  const rows: Awaited<ReturnType<typeof readContactRows>> = []
  for (let i = 0; i < ids.length; i += IN_CHUNK) rows.push(...(await readContactRows(query(ids.slice(i, i + IN_CHUNK)))))
  return rows
}

/** Every row of a contacts query, paged (see readAllPages). */
function readContactRows(q: ReturnType<typeof platformContacts>) {
  const ordered = q.order('id')
  return readAllPages((from, to) => ordered.range(from, to))
}

/** Member contacts in a segment, excluding unsubscribed (suppression is enforced at
 *  send). Trait segments (`seg:<slug>`) resolve via the Member Data Platform, then map
 *  to member contacts; built-ins query contacts directly. */
export async function resolveSegment(segment: SegmentKey): Promise<Recipient[]> {
  const db = createAdminClient()
  const parsed = parseSegmentKey(segment)
  // A typo or retired built-in must not turn into a broadcast to all members.
  if (parsed.kind === 'builtin' && !BUILTIN_SEGMENTS.some((s) => s.key === parsed.slug)) return []
  const rootId = await loadRootSpaceId()

  // Place-tree selector (CRM Phase 5): a Circle / Hub / Nexus resolves through its memberships to
  // the profile ids of its active members, then maps onto member contacts EXACTLY like a trait
  // segment (same not-unsubscribed rule, same profile-based unsubscribe). One audience type, both
  // worlds. FAIL-SAFE: an empty / unresolvable place is nobody, never everybody.
  if (parsed.kind === 'place') {
    const profileIds = await resolvePlaceTreeProfileIds({ type: parsed.place, id: parsed.id })
    return recipientsForProfileIds(db, profileIds, rootId)
  }

  // Event RSVP audience (Resonance CRM composer): the event's non-muted guests + its hosting Circle,
  // resolved through the SAME fan-out an Event Dispatch push uses (lib/events/dispatch-audience), then
  // mapped onto member contacts exactly like a place / trait segment. The downstream send-gate still
  // applies each member's consent + preferences. FAIL-SAFE: a missing event is nobody, never everybody.
  // A guest list that cannot be read in full throws, like every contacts read here: no half audience.
  if (parsed.kind === 'event') {
    if (!parsed.id) return []
    const profileIds = await resolveEventDispatchAudience(parsed.id, { strict: true })
    return recipientsForProfileIds(db, profileIds, rootId)
  }

  // Direct member set (`profile:<id>` / `profiles:<id,...>`): map the given profile ids onto contacts.
  if (parsed.kind === 'profiles') {
    return recipientsForProfileIds(db, parsed.ids, rootId)
  }

  // Direct contact set (`contact:<id>` / `contacts:<id,...>`): resolve the contacts by id. A contact
  // must still carry a profile id + email to be reachable (the profile drives the unsubscribe link).
  if (parsed.kind === 'contacts') {
    if (!parsed.ids.length) return []
    const rows = await inChunks(parsed.ids, (chunk) => platformContacts(db, rootId).in('id', chunk).neq('consent_state', 'unsubscribed'))
    return rows
      .filter((c) => c.profile_id && c.email)
      .map((c) => ({ contactId: c.id, email: c.email as string, profileId: c.profile_id as string }))
  }

  // Quiet members (LIVE-2265): opted-in members whose last visit falls in the audience's window. Opt-IN only
  // (consent_state 'subscribed'), never a demo profile. A visit moves last_seen_at, so signing in leaves the window.
  if (parsed.kind === 'builtin' && isQuietSegment(parsed.slug)) {
    const w = quietWindow(parsed.slug, new Date())
    const quiet = await readAllPages((from, to) =>
      db.from('profiles').select('id').gte('last_seen_at', w.from).lt('last_seen_at', w.to).order('id').range(from, to))
    const rows = await inChunks(quiet.map((p) => p.id), (chunk) => platformContacts(db, rootId).in('profile_id', chunk).eq('consent_state', 'subscribed'))
    return rows
      .filter((c) => c.profile_id && c.email)
      .map((c) => ({ contactId: c.id, email: c.email as string, profileId: c.profile_id as string }))
  }

  if (parsed.kind === 'trait') {
    const profileIds = await resolveSegmentProfileIds(parsed.slug)
    return recipientsForProfileIds(db, profileIds, rootId)
  }

  // ENTIRE CONTACT LIST (`all_contacts`) — the one builtin that reaches PROFILE-LESS leads. It skips the
  // `.not('profile_id', 'is', null)` filter every other builtin applies, but ONLY for the imported list.
  // CONSENT INVARIANT (ADR-154, critical): a profile-less lead is mailable here ONLY when `source='import'`
  // (the owner's own uploaded list, authorized as opt-out subscribers). Every OTHER profile-less lead is a
  // CAPTURE at `consent_state='unknown'` that has never confirmed an email — an event-QR RSVP (`source='event'`),
  // a scan-invite (`source='scan_invite'`), etc. — and must NOT be blasted (it becomes mailable only on a later
  // confirm/signup, i.e. once it has a profile). So the audience is: (member/account-holder → has a profile_id)
  // OR (the imported list → source='import'). Scoped to the root space, still excludes unsubscribed.
  if (parsed.slug === 'all_contacts') {
    const allq = platformContacts(db, rootId)
      .neq('consent_state', 'unsubscribed')
      // (has an account) OR (an imported contact who has since opted in). EMAIL-082 (owner, 2026-11-19): the
      // imported list is Daniel's personal list; brand campaigns skip it until a person says yes. NEVER a
      // profile-less capture lead.
      .or('profile_id.not.is.null,and(source.eq.import,consent_state.eq.subscribed)')
    const data = await readContactRows(allq)
    return data
      .filter((c) => c.email)
      .map((c) => ({ contactId: c.id, email: c.email as string, profileId: (c.profile_id as string) ?? null }))
  }

  // IMPORTED CONTACT LIST ONLY (`imported_contacts`) — just the uploaded list (source='import'), nothing
  // else. The mirror of `site_signups`. Reached as opt-out subscribers exactly like the all_contacts
  // import rows (suppression-gated at send). Scoped to the root space, excludes unsubscribed.
  // EMAIL-106 (owner, 2026-12-03): this list gets invitations to join, so a person who has joined (their row
  // keeps source='import' and gains a profile_id) leaves it. They hear from Frequency as a member from then on.
  if (parsed.slug === 'imported_contacts') {
    const impq = platformContacts(db, rootId)
      .eq('source', 'import')
      .is('profile_id', null)
      .neq('consent_state', 'unsubscribed')
    const data = await readContactRows(impq)
    return data
      .filter((c) => c.email)
      .map((c) => ({ contactId: c.id, email: c.email as string, profileId: (c.profile_id as string) ?? null }))
  }

  let q = platformContacts(db, rootId)
    .not('profile_id', 'is', null)
    .neq('consent_state', 'unsubscribed')
  // AUDIENCE CONSENT TIERS. `members` and `site_signups` are the operator's OWN account-holders, so they
  // reach every not-unsubscribed member and send under the opt-OUT `lifecycle` category (a legitimate
  // member/product newsletter; each member can still unsubscribe). ONLY `subscribed_members` is the strict
  // opt-IN marketing audience (`consent_state='subscribed'`, i.e. confirmed via the double-opt-in funnel).
  // The imported cold list is NEVER in any of these — it has no profile_id (the `.not('profile_id')` filter
  // above already excludes it), so the marketing-opt-in requirement it needs is enforced elsewhere. Which
  // send-gate category each audience uses is decided by sendCategoryForSegment() below.
  if (parsed.slug === 'subscribed_members') {
    q = q.eq('consent_state', 'subscribed')
  }
  // Site sign-ups: the same profile-bearing, not-unsubscribed rule, with the imported
  // email list held out by SOURCE. `source <> 'import'` alone would also drop rows with a
  // NULL source (SQL three-valued logic), so keep null-source members in with an explicit
  // OR — an organic member without a source stamp is still a site user, never "the list".
  if (parsed.slug === 'site_signups') q = q.or('source.is.null,source.neq.import')
  // Beta waitlist: the same profile-bearing, not-unsubscribed rule, narrowed to the
  // contacts that came in through the Beta waitlist capture (source = 'beta_waitlist').
  if (parsed.slug === 'beta_waitlist') q = q.eq('source', 'beta_waitlist')

  const founders = parsed.slug === 'members_not_founders' ? await founderProfileIds(db) : null
  const data = await readContactRows(q)
  return data
    .filter((c) => c.profile_id && c.email && !founders?.has(c.profile_id as string))
    .map((c) => ({ contactId: c.id, email: c.email as string, profileId: c.profile_id as string }))
}

export interface CampaignRow {
  id: string
  subject: string
  segment: string
  status: string
  recipientCount: number
  sentAt: string | null
  createdAt: string | null
}

export async function listCampaigns(limit = 50): Promise<CampaignRow[]> {
  const db = createAdminClient()
  // The GLOBAL marketing console shows only GLOBAL broadcasts. Scope out the two things that were
  // leaking in (an unscoped select mixed them into the list + counts):
  //   • beta-sequence rows (phase_id set) — they have their own Campaign tab, and
  //   • per-Space campaigns (a non-root space_id) — they belong to that Space's own console.
  // Global rows are root-owned (space_email backfilled legacy rows to the root space) or legacy-null.
  const rootId = await loadRootSpaceId()
  let query = db
    .from('campaigns')
    .select('id, subject, segment, status, recipient_count, sent_at, created_at')
    .is('phase_id', null)
    .order('created_at', { ascending: false })
    .limit(limit)
  query = rootId ? query.or(`space_id.is.null,space_id.eq.${rootId}`) : query.is('space_id', null)
  const { data } = await query
  return (data ?? []).map((c) => ({
    id: c.id,
    subject: c.subject,
    segment: c.segment,
    status: c.status,
    recipientCount: Number(c.recipient_count ?? 0),
    sentAt: c.sent_at ?? null,
    createdAt: c.created_at ?? null,
  }))
}

/** A plain-text campaign body as a branded Frequency email with the unsubscribe footer (EMAIL-024). */
export function campaignEmail(body: string, unsubscribeUrl: string): { html: string; text: string } {
  return plainTextEmail(body, { unsubscribeUrl, audienceLine: 'You are receiving this as a Frequency member.' })
}
