// PER-SPACE AUDIENCES (ENTITY-SPACES-BUILD §C Phase 3, "Audience builder over contacts"). Resolve
// WHO a Space campaign goes to, over the Space's OWN contacts (the `contacts` table carries a
// `space_id` from Phase 2, backfilled to the root space). The output is exactly the shape the send
// seam consumes: { contactId, email }[], so the composer hands `resolveAudience(...)` straight to
// sendSpaceCampaign's `recipients` input.
//
// TENANCY IS THE WHOLE POINT (ADR-246/328/329). Every read here filters `space_id = spaceId` FIRST,
// so a Space A caller can never resolve Space B's contacts. The `contacts` + `network_contact_tags`
// tables are not in the generated DB types, so the reads go through the untyped admin client (the
// repo convention for not-yet-typed tables, cf. lib/crm/pipeline.ts). Service-role; the CALLER gates
// authorization (the composer's actions gate on canEditProfile before resolving), and these reads are
// FAIL-SAFE: any error / missing data yields an EMPTY audience, never a leak and never a throw.
//
// TAG FILTER. A Space's contacts can be filtered by a freeform TAG. Tags live on the owner-scoped
// `network_contact_tags` table (keyed to `network_contacts`, which links to a marketing `contacts`
// row via `network_contacts.linked_contact_id`). So a tag filter resolves: the network_contacts with
// that tag -> their linked_contact_id -> intersect with this Space's contacts. A contact with no
// linked network_contact simply never matches a tag (it only appears under "all contacts"). No tag
// (filter omitted or { tag: null }) = every contact in the Space that has an email.

import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import type { Database } from '@/lib/database.types'
import { AudienceReadError } from '@/lib/audience/read-every-row'
import { parsePlaceSelector, resolvePlaceTreeProfileIds } from '@/lib/messaging/place-tree'
import { normalizeEmailTopic } from '@/lib/spaces/email-topics'
import type { NotificationTopic } from '@/lib/notification-preferences'

/** PostgREST errors on the untyped embed seams below come back as `{}` to tsc, so narrow at the
 *  edge rather than casting each call site. */
const errText = (e: unknown): string =>
  typeof e === 'object' && e && 'message' in e ? String((e as { message?: unknown }).message) : String(e)

/** Every column name on `public.network_contacts`, straight from the generated schema types. */
type NetworkContactColumn = keyof Database['public']['Tables']['network_contacts']['Row']

/**
 * 🔴 TYPE-CHECKED AGAINST THE REAL SCHEMA — the guard #2351 (ADR-1198) put on lib/billing/connect.ts,
 * for the same defect one file over. This module named `network_contacts.space_id` for months; that
 * column has never existed (the real one is `shared_space_id`, 20261171000000:32), PostgREST answered
 * 42703 on every call, and the `as unknown as` cast on the embed result meant tsc never looked while
 * the generated types — byte-identical to production — held the right answer the whole time.
 * `satisfies` makes a phantom column a COMPILE error: re-add `'space_id'` here and `pnpm exec tsc`
 * fails naming it. The `.eq()` / `.not()` paths are pinned to the same union so the filter side
 * cannot drift from the select side.
 */
const NETWORK_CONTACT_EMBED = ['linked_contact_id', 'shared_space_id'] as const satisfies readonly NetworkContactColumn[]
const NC_SPACE_COL = 'network_contacts.shared_space_id' satisfies `network_contacts.${NetworkContactColumn}`
const NC_LINK_COL = 'network_contacts.linked_contact_id' satisfies `network_contacts.${NetworkContactColumn}`

// ── Types ─────────────────────────────────────────────────────────────────────────────────────

/** One resolved recipient. EXACTLY the shape the send seam's `recipients` input consumes
 *  (sendSpaceCampaign(spaceId, { ..., recipients: { contactId?, email }[] })): the marketing
 *  contact id (for suppression / unsubscribe mapping) plus the email to send to. */
interface AudienceRecipient {
  contactId: string
  email: string
}

/** A resonance/engagement-depth facet value (the advanced segment facets, Resonance Engine Phase 6 ·
 *  ADR-387). Each is a coarse, member-traits-derived band a Space can target once it has the advanced
 *  segments lever (`crm.playbooks`). Read off the nightly `member_traits` feature store when the trait
 *  join lands; today they are ACCEPTED + STORED but do not yet narrow (the consent-facet precedent). */

/** How deeply a member is engaged with the Space (the `engagement_depth` trait, banded). */
const ENGAGEMENT_DEPTH_VALUES = ['shallow', 'moderate', 'deep'] as const
export type EngagementDepth = (typeof ENGAGEMENT_DEPTH_VALUES)[number]

/** The member's resonance tier (the Resonance Health roll-up, banded green/amber/red). */
const RESONANCE_TIER_VALUES = ['resonant', 'cooling', 'at_risk'] as const
export type ResonanceTier = (typeof RESONANCE_TIER_VALUES)[number]

/** The member's predicted churn-risk band (from the `churn_risk` prediction). */
const CHURN_RISK_VALUES = ['low', 'medium', 'high'] as const
type ChurnRiskBand = (typeof CHURN_RISK_VALUES)[number]

/** The audience selection. `tag` (when a non-empty string) narrows to contacts carrying that tag;
 *  omitted / null / empty = every contact in the Space. Additive: new facets (a saved segment, a
 *  consent filter, the resonance/engagement-depth facets) become new optional fields, never a
 *  signature change, so every existing resolveAudience / AudienceFilter caller is unchanged. */
export interface AudienceFilter {
  /** A freeform tag to filter by (network_contact_tags). Null / omitted = all of the Space's contacts. */
  tag?: string | null
  /** A saved segment to resolve from (space_segments, ADR-380). When set, resolveAudience loads the
   *  segment's stored AudienceFilter-shaped `definition` and resolves from THAT (fail-safe to
   *  "everyone" if the segment is missing / cross-space). Null / omitted = no segment. */
  segmentId?: string | null
  /** Consent scope (ADR-380). 'subscribed' would narrow to consented contacts; 'all' / omitted keeps
   *  the current behavior (every matching contact). Reserved for a future consent join: today the v1
   *  contacts read carries no per-Space consent column, so this is accepted + stored but does not yet
   *  narrow, keeping the change purely additive. */
  consent?: 'subscribed' | 'all'
  /** ADVANCED FACET (Phase 6 · ADR-387): the member's engagement-depth band, from `member_traits`.
   *  Null / omitted = no depth filter. Surfaced only for Spaces with the advanced-segments lever
   *  (`crm.playbooks`); the grammar always accepts it (additive, never a throw). Reserved for the
   *  member_traits join, like `consent` today. */
  engagementDepth?: EngagementDepth | null
  /** ADVANCED FACET (Phase 6 · ADR-387): the member's resonance tier (resonant / cooling / at_risk),
   *  from the Resonance Health roll-up. Null / omitted = no resonance filter. Reserved for the join. */
  resonanceTier?: ResonanceTier | null
  /** ADVANCED FACET (Phase 6 · ADR-387): the member's predicted churn-risk band. Null / omitted = no
   *  churn-risk filter. The literal "members about to go quiet" target. Activated in Phase 5 by the
   *  member_traits join below. */
  churnRisk?: ChurnRiskBand | null
  /** PLACE-TREE SELECTOR (CRM Phase 5): a `circle:<id>` / `hub:<id>` / `nexus:<id>` string. When set,
   *  narrows to the Space's contacts whose linked member profile belongs to that circle / hub / nexus
   *  (memberships -> profiles -> contacts). One audience type, both worlds. Null / omitted = no place
   *  narrowing. Fail-safe: a malformed selector narrows to nobody, never everybody.
   *
   *  🔴 THIS FACET NARROWS BY `contacts.profile_id`, WHICH IS NULL BY LAW ON A TENANT SPACE (ADR-624),
   *  so on every Space but the root hub it resolves to nobody. `memberSegment` below is the facet that
   *  targets a circle CORRECTLY; do not reach for this one to build a member audience (LIVE-293). */
  place?: string | null
  /** MEMBER SEGMENT (LIVE-293): a broadcast-audience key — `members`, `tier:<id>`, `circle:<id>`, or
   *  `event:<id>` — inherited from the retired Space Message center. When set, narrows to the Space's
   *  contacts who are in that segment, paired BY EMAIL ADDRESS through lib/crm/contact-audience.ts
   *  (never by `profile_id`, see `place` above). Null / omitted = no member narrowing.
   *
   *  🔴 IT ALSO FORCES THE TOPIC. A member-segment audience always sends under `marketing`, the
   *  strictest consent bar, exactly as the retired Message center hard-coded it. That is enforced in
   *  `topicForAudience` and applied by `resolveAudiencePlan`, which is the only resolver the campaign
   *  send paths call, so an operator picking a softer transactional topic in the composer cannot route
   *  around it. */
  memberSegment?: string | null
  /** PICKED BY HAND (LIVE-4960): this Space's contact ids, for a message to chosen people (the CRM's Message
   *  member door). When the key is present the audience is EXACTLY those contacts, never more: an empty or
   *  malformed list narrows to nobody. Kept by definitionToFilter so a stored draft can never widen to the
   *  Space's whole contact book. */
  contacts?: string[] | null
  /** FOLLOW-UP (EMAIL-221, canvas D8c / D8d / P8d / P8e): the people one of this Space's SENT emails reached who
   *  did not click it (`quiet`), or who clicked it (`clicked`, one link when `link` is set). Read from that email's
   *  own delivery ledger at send time, so it never reaches anyone the first email did not. When the key is present
   *  and the email cannot be read, it narrows to nobody, never everybody. Consent and suppression still apply. */
  followUp?: FollowUp | null
}

/** Who a follow-up email goes to (EMAIL-221). 'almost' (EMAIL-235, canvas S6b) = clicked it, then did not say yes,
 *  book, join or buy. */
export interface FollowUp {
  campaign: string
  who: 'quiet' | 'clicked' | 'almost'
  /** One link, in words (linkLabel), for "Email these 38 people" under a link. */
  link?: string | null
}

const FOLLOW_UP_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A follow-up audience, or null when the value is not one. Pure. A follow-up with a bad email id still comes back
 *  (narrowing to nobody), so a malformed stored filter can never widen to the Space's whole list. */
export function normalizeFollowUp(raw: unknown): FollowUp | null {
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Record<string, unknown>
  const campaign = typeof d.campaign === 'string' && FOLLOW_UP_ID_RE.test(d.campaign.trim()) ? d.campaign.trim().toLowerCase() : 'invalid'
  const who = d.who === 'clicked' ? 'clicked' : d.who === 'almost' ? 'almost' : 'quiet'
  const link = who === 'clicked' && typeof d.link === 'string' && d.link.trim() ? d.link.trim().slice(0, 300) : null
  return link ? { campaign, who, link } : { campaign, who }
}

/** The most people one hand-picked message may name. */
export const MAX_PICKED_CONTACTS = 25

const CONTACT_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A hand-picked contact list, or null when the value is not a list at all. Pure. A list with nothing valid in
 *  it comes back EMPTY (narrows to nobody), never null (which would mean everyone). */
export function normalizeContactIds(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null
  const ids = raw.filter((v): v is string => typeof v === 'string' && CONTACT_ID_RE.test(v.trim())).map((v) => v.trim().toLowerCase())
  return [...new Set(ids)].slice(0, MAX_PICKED_CONTACTS)
}

/** The member_traits `trait_key` each advanced facet reads. The enum bands are stored in `value_text`
 *  (lib/traits/registry.ts). Kept in lock-step with the registry so a facet can never reference an
 *  unknown trait. */
const FACET_TRAIT_KEY = {
  engagementDepth: 'engagement_depth',
  resonanceTier: 'resonance_tier',
  churnRisk: 'churn_risk',
} as const

// Hard cap so a malformed/hostile Space can never resolve an unbounded recipient list in one pass.
const MAX_RECIPIENTS = 5000

// ── PURE helpers (no IO, testable) ──────────────────────────────────────────────────────────────

/** A trimmed, non-empty tag, or null. Pure: an empty / whitespace / non-string tag reads as "no
 *  filter" so a blank tag never accidentally narrows to nothing. */
export function normalizeTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  return t ? t : null
}

/** A loose email sanity check (has an @, no spaces, a dot after the @). Pure. Not RFC-perfect by
 *  design: the send pipeline + suppression are the real gate; this just drops obvious junk so an
 *  empty / malformed contact email never becomes a recipient. */
function looksLikeEmail(email: unknown): email is string {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

/** Normalize an arbitrary value to a known member among `allowed`, or null. Pure, fail-safe: any
 *  unknown / non-string value reads as "no filter" (null), so a malformed advanced facet never
 *  narrows to nobody and never throws. Shared by the resonance / engagement-depth normalizers below. */
function normalizeEnum<T extends string>(raw: unknown, allowed: readonly T[]): T | null {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : null
}

/** A normalized engagement-depth facet, or null (no filter). Pure, fail-safe. */
export function normalizeEngagementDepth(raw: unknown): EngagementDepth | null {
  return normalizeEnum(raw, ENGAGEMENT_DEPTH_VALUES)
}

/** A normalized resonance-tier facet, or null (no filter). Pure, fail-safe. */
export function normalizeResonanceTier(raw: unknown): ResonanceTier | null {
  return normalizeEnum(raw, RESONANCE_TIER_VALUES)
}

/** A normalized churn-risk facet, or null (no filter). Pure, fail-safe. */
export function normalizeChurnRisk(raw: unknown): ChurnRiskBand | null {
  return normalizeEnum(raw, CHURN_RISK_VALUES)
}

/** The member-segment keys the audience grammar accepts (LIVE-293), matching the keys
 *  lib/spaces/broadcast-audience.ts emits: the whole membership, one paid tier, one of the Space's own
 *  circles, one upcoming event's RSVPs, or the people enrolled in one of its Journeys. */
const MEMBER_SEGMENT_RE =
  /^(?:members|(?:tier|circle|event):[A-Za-z0-9_-]{1,64}|journey:[A-Za-z0-9_-]{1,64}(?::(?:in_progress|finished))?)$/

/** A valid member-segment key, or null. Pure. Fail-safe in the SAFE direction for a send surface: an
 *  unrecognized key reads as "no member narrowing" here, and `resolveAudience` refuses to resolve one
 *  it cannot recognize, so a malformed key can never quietly widen a tier blast to the whole book. */
export function normalizeMemberSegment(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  return MEMBER_SEGMENT_RE.test(s) ? s : null
}

/** Whether this filter targets a member segment. Pure; the one predicate the consent rule reads. */
export function isMemberSegmentFilter(filter: AudienceFilter): boolean {
  return typeof filter.memberSegment === 'string' && filter.memberSegment.trim().length > 0
}

/** Coerce a stored segment `definition` jsonb into a safe AudienceFilter, reading ONLY the known
 *  facets and DROPPING any nested segmentId (a segment never references another segment, so a stored
 *  definition can never chain into an infinite resolve). Pure: an absent / malformed definition reads
 *  as "everyone" ({}), which is the fail-safe posture. The advanced facets (Phase 6) are read from
 *  BOTH the camelCase (the app shape) and the snake_case (a likely stored shape) key so a definition
 *  saved either way resolves identically. */
export function definitionToFilter(raw: unknown): AudienceFilter {
  if (!raw || typeof raw !== 'object') return {}
  const d = raw as Record<string, unknown>
  const filter: AudienceFilter = {}
  const tag = normalizeTag(d.tag)
  if (tag) filter.tag = tag
  if (d.consent === 'subscribed' || d.consent === 'all') filter.consent = d.consent
  // Advanced resonance / engagement-depth facets (Phase 6 · ADR-387). Each is dropped unless it is a
  // recognized band (fail-safe to no filter), so a garbage stored facet can never narrow to nobody.
  const engagementDepth = normalizeEngagementDepth(d.engagementDepth ?? d.engagement_depth)
  if (engagementDepth) filter.engagementDepth = engagementDepth
  const resonanceTier = normalizeResonanceTier(d.resonanceTier ?? d.resonance_tier)
  if (resonanceTier) filter.resonanceTier = resonanceTier
  const churnRisk = normalizeChurnRisk(d.churnRisk ?? d.churn_risk)
  if (churnRisk) filter.churnRisk = churnRisk
  // Place-tree selector (Phase 5): kept only when it parses to a real circle/hub/nexus selector.
  const place = parsePlaceSelector(d.place)
  if (place) filter.place = `${place.type}:${place.id}`
  // Member segment (LIVE-293): read from BOTH key shapes for the same reason the advanced facets are.
  // It is READ here on purpose: the scheduled-send cron rebuilds a campaign's audience through this
  // function, and dropping the key would resolve a scheduled TIER blast to the Space's whole contact
  // book. Widening a send is the one failure mode worse than refusing it.
  const memberSegment = normalizeMemberSegment(d.memberSegment ?? d.member_segment)
  if (memberSegment) filter.memberSegment = memberSegment
  // Picked by hand (LIVE-4960): kept for the same reason. Dropping it would send a one-person message to everyone.
  const contacts = normalizeContactIds(d.contacts)
  if (contacts) filter.contacts = contacts
  // Follow-up (EMAIL-221): kept for the same reason. Dropping it would send a "did you miss it" to everyone.
  if (d.followUp != null) {
    const followUp = normalizeFollowUp(d.followUp)
    if (followUp) filter.followUp = followUp
  }
  // Intentionally NO segmentId: a segment definition never nests another segment.
  return filter
}

// ── IO: the untyped admin-client seams (tables not in generated types yet, ADR-246) ────────────

/** The contact ids in a Space that carry `tag` (via network_contacts.linked_contact_id). Returns a
 *  Set of contact ids. FAIL-SAFE to an empty set. The tag match is case-insensitive on the stored
 *  tag. */
async function contactIdsWithTag(spaceId: string, tag: string, strict = false): Promise<Set<string>> {
  const ids = new Set<string>()
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            ilike: (
              col: string,
              val: string,
            ) => Promise<{ data: { linked_contact_id: string | null }[] | null; error: unknown }>
          }
        }
      }
    }
    // network_contacts in THIS space that are promoted to a marketing contact (linked_contact_id set)
    // and carry the tag. We read the link table joined shape through PostgREST embedding so the tag
    // filter and the space filter both apply in one query.
    const { data, error } = await db
      .from('network_contact_tags')
      // 🔴 THE COLUMN IS `shared_space_id`, NOT `space_id` (20261171000000:32). This read named a
      // column that has never existed, so PostgREST returned 42703 every time and the fail-safe
      // below turned it into an EMPTY SET. Because the tag is a NARROWING filter at resolveAudience,
      // an empty set means every campaign, automation and drip targeting a tag audience resolved to
      // ZERO recipients and reported success. tsc could not catch it: the row is read through an
      // `as unknown as` cast, so the generated types — which are byte-identical to production — were
      // never consulted on this path.
      .select(`network_contacts!inner(${NETWORK_CONTACT_EMBED.join(', ')})`)
      .eq(NC_SPACE_COL, spaceId)
      .ilike('tag', tag)
    // A fail-safe that returns "no matches" for "I could not look" is indistinguishable from a real
    // empty audience. Say so in the log, per the standing rule that every fail-safe needs something
    // that notices it fired.
    if (error) log.error('spaces.audiences.tag_lookup_failed', { spaceId, tag, error: errText(error) })
    if (error || !data) {
      if (strict) throw new Error('Audience tag unavailable')
      return ids
    }
    for (const row of data as unknown as { network_contacts?: { linked_contact_id?: string | null } }[]) {
      const cid = row.network_contacts?.linked_contact_id
      if (cid) ids.add(cid)
    }
  } catch (error) {
    if (strict) throw error
    // fall through to the empty set (fail-safe)
  }
  return ids
}

/** One of a Space's contacts, in the shape the resolver narrows over: id + email plus the linked
 *  member `profileId` (null for a sealed lead) and the `consentState` (for the consent facet). */
interface SpaceContact {
  id: string
  email: string
  profileId: string | null
  consentState: string | null
}

/** PostgREST hands back at most 1,000 rows per response (supabase/config.toml max_rows and the hosted
 *  default), so the contact read walks pages of this size instead of asking for MAX_RECIPIENTS at once. */
const CONTACT_PAGE = 1000

type ContactRow = { id: string; email: string | null; profile_id?: string | null; consent_state?: string | null }
type ContactPage = { data: ContactRow[] | null; error: unknown; count?: number | null }

/** A Space's contacts, service-role, FAIL-SAFE to []. Filters `space_id = spaceId` so a caller never
 *  reaches another Space's contacts. Drops rows with no usable email. Carries `profile_id` (for the
 *  place-tree + advanced-facet member joins) and `consent_state` (for the consent facet).
 *
 *  SCAN-829: read in id-ordered pages of CONTACT_PAGE up to MAX_RECIPIENTS. One `.limit(5000)` request
 *  came back capped at 1,000 rows, so a strict preview over 1,000 contacts never matched its exact
 *  count and a send quietly reached only the first 1,000. `total` is the Space's exact contact count
 *  (strict only); above MAX_RECIPIENTS the preview reports it as capped. */
async function readSpaceContacts(
  spaceId: string,
  strict = false,
): Promise<{ contacts: SpaceContact[]; total: number | null }> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string, o?: { count: 'exact' }) => {
          eq: (col: string, val: string) => {
            order: (col: string, o: { ascending: boolean }) => {
              range: (from: number, to: number) => Promise<ContactPage>
            }
          }
        }
      }
    }
    const rows: ContactRow[] = []
    let total: number | null = null
    for (let from = 0; from < MAX_RECIPIENTS; from += CONTACT_PAGE) {
      const to = Math.min(from + CONTACT_PAGE, MAX_RECIPIENTS) - 1
      const page = await db
        .from('contacts')
        .select('id, email, profile_id, consent_state', strict && from === 0 ? { count: 'exact' } : undefined)
        .eq('space_id', spaceId)
        .order('id', { ascending: true })
        .range(from, to)
      if (page.error || !page.data) {
        if (strict) throw new Error('Audience contacts unavailable')
        return { contacts: [], total: null }
      }
      if (strict && from === 0) {
        if (typeof page.count !== 'number') throw new Error('Audience preview incomplete')
        total = page.count
      }
      rows.push(...page.data)
      if (page.data.length < to - from + 1) break
    }
    if (strict && rows.length !== Math.min(total ?? -1, MAX_RECIPIENTS)) throw new Error('Audience preview incomplete')
    const out: SpaceContact[] = []
    for (const c of rows) {
      if (c.id) {
        out.push({
          id: c.id,
          email: typeof c.email === 'string' ? c.email.trim() : '',
          profileId: typeof c.profile_id === 'string' && c.profile_id ? c.profile_id : null,
          consentState: typeof c.consent_state === 'string' ? c.consent_state : null,
        })
      }
    }
    return { contacts: out, total }
  } catch (error) {
    if (strict) throw error
    return { contacts: [], total: null }
  }
}

/**
 * The subset of `profileIds` whose member_traits match EVERY requested advanced facet. Reads the
 * `member_traits` feature store (enum bands stored in `value_text`) for the given facets in one query
 * and keeps only the profiles that carry the exact band for each requested facet. A profile with a
 * MISSING traits row simply does not match a demanded facet (it is not in the returned set), which is
 * the fail-safe posture: a requested facet narrows, a missing trait never accidentally over-sends.
 * FAIL-SAFE to an EMPTY set on any error (a demanded facet with no readable traits reaches nobody,
 * never everybody). Returns the input set unchanged when no facet is requested.
 */
async function profileIdsMatchingFacets(
  profileIds: string[],
  facets: { engagementDepth?: EngagementDepth | null; resonanceTier?: ResonanceTier | null; churnRisk?: ChurnRiskBand | null },
  strict = false,
): Promise<Set<string>> {
  const wanted: { key: string; band: string }[] = []
  if (facets.engagementDepth) wanted.push({ key: FACET_TRAIT_KEY.engagementDepth, band: facets.engagementDepth })
  if (facets.resonanceTier) wanted.push({ key: FACET_TRAIT_KEY.resonanceTier, band: facets.resonanceTier })
  if (facets.churnRisk) wanted.push({ key: FACET_TRAIT_KEY.churnRisk, band: facets.churnRisk })

  // No advanced facet requested -> the member_traits store is never consulted (additive: an existing
  // caller is byte-for-byte unchanged, and a missing trait excludes nobody).
  if (wanted.length === 0) return new Set(profileIds)
  if (profileIds.length === 0) return new Set()

  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          in: (
            col: string,
            vals: string[],
          ) => {
            in: (
              col: string,
              vals: string[],
            ) => Promise<{ data: { profile_id: string; trait_key: string; value_text: string | null }[] | null; error: unknown }>
          }
        }
      }
    }
    const { data, error } = await db
      .from('member_traits')
      .select('profile_id, trait_key, value_text')
      .in('profile_id', profileIds)
      .in('trait_key', wanted.map((w) => w.key))
    if (error || !data) {
      if (strict) throw new Error('Audience traits unavailable')
      return new Set()
    }

    // Index the band each profile holds for each requested trait key.
    const held = new Map<string, Map<string, string>>() // profileId -> (traitKey -> band)
    for (const row of data) {
      if (!row.profile_id || !row.trait_key) continue
      const band = typeof row.value_text === 'string' ? row.value_text : ''
      let m = held.get(row.profile_id)
      if (!m) { m = new Map(); held.set(row.profile_id, m) }
      m.set(row.trait_key, band)
    }

    // A profile matches only if it holds the exact band for EVERY requested facet (AND semantics).
    const out = new Set<string>()
    for (const pid of profileIds) {
      const m = held.get(pid)
      if (!m) continue
      if (wanted.every((w) => m.get(w.key) === w.band)) out.add(pid)
    }
    return out
  } catch (error) {
    if (strict) throw error
    return new Set()
  }
}

/** A saved segment's stored `definition` for THIS Space (space_segments, ADR-380), as a safe
 *  AudienceFilter. Reads through the untyped admin client (table not in the generated types yet,
 *  ADR-246), PINNED to space_id so a cross-space segment id resolves to null -> "everyone" (the
 *  fail-safe). Single-row read filters BOTH id AND space_id so a cross-space id leaks nothing.
 *  FAIL-SAFE to {} (everyone) on any error / missing row. */
async function readSegmentFilter(spaceId: string, segmentId: string, strict = false): Promise<AudienceFilter> {
  if (!spaceId || !segmentId) return {}
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (
            col: string,
            val: string,
          ) => {
            eq: (
              col: string,
              val: string,
            ) => {
              maybeSingle: () => Promise<{ data: { definition: unknown } | null; error: unknown }>
            }
          }
        }
      }
    }
    const { data, error } = await db
      .from('space_segments')
      .select('definition')
      .eq('id', segmentId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) {
      if (strict) throw new Error('Saved audience unavailable')
      return {}
    }
    return definitionToFilter(data.definition)
  } catch (error) {
    if (strict) throw error
    return {}
  }
}

// ── PUBLIC: resolve + count (the recipients the send seam consumes) ─────────────────────────────

/**
 * Resolve the recipients for a Space campaign. Over the SPACE'S OWN contacts only (space_id filter),
 * optionally narrowed by a tag (network_contact_tags via the linked marketing contact). The return is
 * EXACTLY the send seam's `recipients` shape: { contactId, email }[]. De-duplicated by lowercased
 * email so a contact is never emailed twice. FAIL-SAFE to [] on any error (never throws, never leaks).
 *
 * THE SEND-SEAM CONTRACT: pass this straight to sendSpaceCampaign(spaceId, { ..., recipients }).
 */
export async function resolveAudience(
  spaceId: string,
  filter: AudienceFilter = {},
  strict = false,
): Promise<AudienceRecipient[]> {
  if (!spaceId) return []

  const effective = await effectiveFilter(spaceId, filter, strict)
  try {
    return await resolveFromEffective(spaceId, effective, strict)
  } catch (error) {
    if (strict || !(error instanceof AudienceReadError)) throw error
    return []
  }
}

/**
 * A saved segment resolves from its STORED definition (ADR-380): load it (fail-safe to "everyone" if
 * the segment is missing / cross-space) and resolve through the existing facet logic. When no
 * segmentId is given this is a pure no-op, so existing call sites are unchanged.
 *
 * Split out so the send path can read the EFFECTIVE filter once and use it for both the recipients and
 * the consent rule (`resolveAudiencePlan`). Without that, a member segment stored inside a saved
 * segment would be invisible to a rule that only looked at the filter the caller passed in.
 */
async function effectiveFilter(spaceId: string, filter: AudienceFilter, strict = false): Promise<AudienceFilter> {
  return filter.segmentId ? await readSegmentFilter(spaceId, filter.segmentId, strict) : filter
}

/** Resolve recipients from an ALREADY-EXPANDED filter (no segmentId indirection left to follow). */
async function resolveCandidatesFromEffective(
  spaceId: string,
  effective: AudienceFilter,
  strict = false,
  meta?: { total: number | null },
): Promise<SpaceContact[]> {
  const tag = normalizeTag(effective.tag)

  const { contacts, total } = await readSpaceContacts(spaceId, strict)
  if (meta) meta.total = total
  if (contacts.length === 0) return []

  // Narrow to the tagged subset when a tag is given. A contact that isn't linked to a tagged
  // network_contact simply doesn't match (it only ever appears under "all contacts").
  let chosen = contacts
  // PICKED BY HAND (LIVE-4960): exactly the named contacts of this Space; an empty list is nobody.
  if (Array.isArray(effective.contacts)) {
    const picked = new Set(normalizeContactIds(effective.contacts) ?? [])
    chosen = chosen.filter((c) => picked.has(c.id.toLowerCase()))
  }
  if (tag) {
    const tagged = await contactIdsWithTag(spaceId, tag, strict)
    chosen = contacts.filter((c) => tagged.has(c.id))
  }
  // FOLLOW-UP (EMAIL-221): only people the first email reached, read from its own ledger (dynamic import: this
  // module is type-imported by client code). An email that cannot be read, or another Space's, is nobody.
  if (effective.followUp != null) {
    const followUp = normalizeFollowUp(effective.followUp)
    if (!followUp) return []
    const { followUpAudienceEmails } = await import('@/lib/spaces/email-analytics')
    const emails = await followUpAudienceEmails(spaceId, followUp)
    if (!emails) {
      if (strict) throw new AudienceReadError('follow-up')
      return []
    }
    chosen = chosen.filter((c) => typeof c.email === 'string' && emails.has(c.email.trim().toLowerCase()))
  }

  // CONSENT FACET (activated Phase 5): 'subscribed' narrows to contacts whose consent_state is
  // 'subscribed'. 'all' / omitted keeps every matching contact (the additive default).
  if (effective.consent === 'subscribed') {
    chosen = chosen.filter((c) => c.consentState === 'subscribed')
  }

  // PLACE-TREE SELECTOR (Phase 5): narrow to the contacts whose linked member profile belongs to the
  // selected circle / hub / nexus. A sealed lead (no profile_id) can never match a place. Fail-safe:
  // a malformed selector -> parse null -> no narrowing skipped below; an unresolvable place -> nobody.
  const place = parsePlaceSelector(effective.place)
  if (place) {
    const placeProfileIds = new Set(await resolvePlaceTreeProfileIds(place))
    chosen = chosen.filter((c) => c.profileId != null && placeProfileIds.has(c.profileId))
  }

  // MEMBER SEGMENT (LIVE-293): narrow to the Space's contacts who are in the chosen segment (the whole
  // membership, one paid tier, one of its circles, one event's RSVPs). The pairing is BY EMAIL, in
  // lib/spaces/member-segment-audience.ts, and NOT by `profile_id` like the `place` facet above: a
  // tenant Space's contacts carry no profile link at all (ADR-624), so a profile_id join here would
  // silently reach nobody. An unrecognized key narrows to NOBODY rather than falling through to
  // everyone, so a malformed segment can never widen a tier blast.
  //
  // The server-only resolver is reached through a DYNAMIC import, the repo's documented mitigation for
  // keeping a server-only dependency out of a module's top level (cf. lib/layout/page-chrome.ts): this
  // module is type-imported by the client composer + picker.
  if (isMemberSegmentFilter(effective)) {
    const segmentKey = normalizeMemberSegment(effective.memberSegment)
    if (!segmentKey) return []
    const { contactIdsInMemberSegment } = await import('@/lib/spaces/member-segment-audience')
    const inSegment = await contactIdsInMemberSegment(
      spaceId,
      segmentKey,
      chosen.map((c) => ({ id: c.id, email: c.email })),
    )
    chosen = chosen.filter((c) => inSegment.has(c.id))
  }

  // ADVANCED FACETS (activated Phase 5): engagement-depth / resonance-tier / churn-risk join to the
  // member_traits feature store. Only consulted when a facet is requested; a contact matches only if
  // its linked profile holds the requested band for every requested facet (a sealed lead with no
  // profile, or a member with no traits row, never matches a demanded facet). Fail-safe.
  const wantsFacet = Boolean(effective.engagementDepth || effective.resonanceTier || effective.churnRisk)
  if (wantsFacet) {
    const candidateProfileIds = chosen
      .map((c) => c.profileId)
      .filter((p): p is string => typeof p === 'string' && p.length > 0)
    const matching = await profileIdsMatchingFacets(candidateProfileIds, {
      engagementDepth: effective.engagementDepth,
      resonanceTier: effective.resonanceTier,
      churnRisk: effective.churnRisk,
    }, strict)
    chosen = chosen.filter((c) => c.profileId != null && matching.has(c.profileId))
  }

  return chosen
}

async function resolveFromEffective(spaceId: string, effective: AudienceFilter, strict = false): Promise<AudienceRecipient[]> {
  const chosen = await resolveCandidatesFromEffective(spaceId, effective, strict)
  // De-dupe by lowercased email (a Space can hold two contact rows for one address); first wins.
  const seen = new Set<string>()
  const out: AudienceRecipient[] = []
  for (const c of chosen) {
    if (!looksLikeEmail(c.email)) continue
    const key = c.email.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ contactId: c.id, email: c.email })
  }
  return out
}

// ── THE CONSENT BAR: a member audience always rides the strictest topic ──────────────────────────
//
// Owner ruling 2026-09-10 (LIVE-293). The retired Message center hard-coded `topic: 'marketing'` on
// its email lane, and said why: a member blast is held to the STRICTEST consent bar (the double-opt-in
// one), not a softer transactional lane. The Email composer, by contrast, lets an operator pick a
// topic per campaign. Porting the targeting without porting that rule would let a tier blast ride a
// transactional topic and skip the mute an operator's own contacts set.
//
// 🔴 SO THE RULE LIVES AT THE RESOLVER, NOT IN THE PICKER. `resolveAudiencePlan` is the only way a
// campaign send path gets its recipients, and it hands back the topic in the same breath. There is no
// order of UI operations that produces recipients without the topic decision attached, and the rule
// reads the EFFECTIVE filter, so a member segment hidden inside a saved segment is caught too.

/** The topic a member-segment audience is pinned to. The strictest of the three consent bars. */
export const MEMBER_SEGMENT_TOPIC: NotificationTopic = 'marketing'

/** The topic a send MUST ride, given the operator's pick and the audience it resolved. PURE.
 *  A member-segment audience is pinned to `marketing`; anything else keeps the operator's choice
 *  (normalized, so a legacy / malformed value behaves exactly as the pre-topic send did). */
export function topicForAudience(picked: unknown, filter: AudienceFilter): NotificationTopic {
  return isMemberSegmentFilter(filter) ? MEMBER_SEGMENT_TOPIC : normalizeEmailTopic(picked)
}

/**
 * THE SEND-PATH RESOLVER: the recipients AND the topic the audience forces, from one pass.
 *
 * Both campaign send paths (the interactive composer in lib/spaces/campaigns.ts and the scheduled-send
 * cron in lib/spaces/campaigns-send-due.ts) go through this instead of calling `resolveAudience` and
 * normalizing the topic separately. That is the whole point: the two decisions cannot drift apart, and
 * a future send path cannot resolve a tier audience and then pick its own topic.
 *
 * FAIL-SAFE exactly like `resolveAudience`: no recipients on any error, never a wider send. When it was
 * the member list that could not be read in full, `unreadable` says so, so the send stops and is tried
 * again rather than being told nobody matched.
 */
export async function resolveAudiencePlan(
  spaceId: string,
  filter: AudienceFilter = {},
  pickedTopic?: unknown,
): Promise<{ recipients: AudienceRecipient[]; topic: NotificationTopic; unreadable?: true }> {
  if (!spaceId) return { recipients: [], topic: topicForAudience(pickedTopic, filter) }
  // A missing or foreign saved segment must never fall back to all contacts
  // on a delivery path. Keep the legacy non-delivery list resolver separate.
  const effective = await effectiveFilter(spaceId, filter, true).catch(() => null)
  if (!effective) return { recipients: [], topic: MEMBER_SEGMENT_TOPIC }
  const topic = topicForAudience(pickedTopic, effective)
  try {
    return { recipients: await resolveFromEffective(spaceId, effective), topic }
  } catch (error) {
    if (!(error instanceof AudienceReadError)) throw error
    log.error('spaces.audiences.member_segment_unreadable', { spaceId, error: errText(error) })
    return { recipients: [], topic, unreadable: true }
  }
}

/** Read-only candidate detail for the authorized campaign eligibility preview. Invalid and
 * duplicate rows remain here so their exclusions can be counted; send resolvers still remove them. */
export async function resolveAudienceCandidatePlan(
  spaceId: string, filter: AudienceFilter = {}, pickedTopic?: unknown,
): Promise<{ contacts: SpaceContact[]; topic: NotificationTopic; cappedAt: number | null; spaceContacts: number | null }> {
  if (!spaceId) throw new Error('Missing Space')
  const effective = await effectiveFilter(spaceId, filter, true)
  const meta: { total: number | null } = { total: null }
  const contacts = await resolveCandidatesFromEffective(spaceId, effective, true, meta)
  // Over the cap, the preview and the send both read the first MAX_RECIPIENTS contacts; say so.
  const over = meta.total != null && meta.total > MAX_RECIPIENTS
  return { contacts, topic: topicForAudience(pickedTopic, effective), cappedAt: over ? MAX_RECIPIENTS : null, spaceContacts: meta.total }
}

/** How many recipients an audience resolves to (the composer's live count). FAIL-SAFE to 0. A thin
 *  wrapper over resolveAudience so the count and the send list can never disagree. */
export async function audienceCount(
  spaceId: string,
  filter: AudienceFilter = {},
): Promise<number> {
  return (await resolveAudience(spaceId, filter)).length
}

/**
 * The distinct tags available to filter a Space's audience by (the picker's tag options). Reads the
 * network_contact_tags for network_contacts in THIS Space that are linked to a marketing contact, so
 * a tag only appears when it can actually narrow the audience. Sorted, de-duplicated (case-insensitive
 * by display). FAIL-SAFE to []. Service-role; the caller gates authorization.
 */
export async function listAudienceTags(spaceId: string): Promise<string[]> {
  if (!spaceId) return []
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (
            col: string,
            val: string,
          ) => {
            not: (
              col: string,
              op: string,
              val: null,
            ) => Promise<{ data: { tag: string | null }[] | null; error: unknown }>
          }
        }
      }
    }
    const { data, error } = await db
      .from('network_contact_tags')
      // Same missing column as contactIdsWithTag above — see the note there. This one fed the tag
      // PICKER, so a Space's own tag list came back empty and an operator could not select the
      // audience that was silently resolving to nobody anyway.
      .select(`tag, network_contacts!inner(${NETWORK_CONTACT_EMBED.join(', ')})`)
      .eq(NC_SPACE_COL, spaceId)
      .not(NC_LINK_COL, 'is', null)
    if (error) log.error('spaces.audiences.tag_list_failed', { spaceId, error: errText(error) })
    if (error || !data) return []
    // De-dupe case-insensitively, keep the first-seen display form.
    const byLower = new Map<string, string>()
    for (const row of data as unknown as { tag?: string | null }[]) {
      const t = typeof row.tag === 'string' ? row.tag.trim() : ''
      if (t && !byLower.has(t.toLowerCase())) byLower.set(t.toLowerCase(), t)
    }
    return [...byLower.values()].sort((a, b) => a.localeCompare(b))
  } catch {
    return []
  }
}

/**
 * EMAIL-179 (screen D7): a few people on an audience, by name, for the Audiences page. Resolves the list the
 * same way a send does (resolveAudience, this Space's own contacts only), then reads the first few names.
 * The caller gates on managing the Space. FAIL-SAFE to [].
 */
export async function sampleAudiencePeople(
  spaceId: string,
  filter: AudienceFilter,
  limit = 4,
): Promise<{ contactId: string; name: string | null; email: string }[]> {
  try {
    const picked = (await resolveAudience(spaceId, filter)).slice(0, Math.max(0, Math.min(limit, 12)))
    if (picked.length === 0) return []
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            in: (col: string, vals: string[]) => Promise<{ data: { id: string; display_name: string | null }[] | null }>
          }
        }
      }
    }
    const { data } = await db
      .from('contacts')
      .select('id, display_name')
      .eq('space_id', spaceId)
      .in('id', picked.map((p) => p.contactId))
    const names = new Map((data ?? []).map((r) => [r.id, r.display_name?.trim() || null]))
    return picked.map((p) => ({ contactId: p.contactId, name: names.get(p.contactId) ?? null, email: p.email }))
  } catch {
    return []
  }
}
