// Member event page. Signed-in visitors reach this file through a proxy rewrite
// from /events/<slug> to /events/<slug>/full (lib/nav/member-event-rewrite.ts).
// The public ISR body lives in ./page.tsx.
import { CohostDoorLink, showCohostDoorLink } from './cohost-door-link'
import { formatDateMedium, formatDateWeekday, formatTimeShort } from '@/lib/format-date'
import type { Metadata } from 'next'
import { Suspense, type ReactNode } from 'react'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ClaimButton } from '@/app/events/claim/[token]/claim-button'
import { ListingAnswerButtons } from '@/app/events/claim/[token]/listing-answer-buttons'
import { ListedForOrganizer } from '@/components/events/listed-for-organizer'
import { UnclaimedListingNotice } from '@/components/events/unclaimed-listing-notice'
import { ListingRemindMe } from '@/components/events/listing-remind-me'
import { originalPageUrl } from '@/lib/events/listing-consent'
import { CLAIM_LINK_COOKIE, rememberedClaimToken } from '@/lib/events/remembered-claim'
import { cookies } from 'next/headers'
import { isLivePrivateDraft, readPrivateDraft } from '@/lib/events/private-draft'
import { PrivateDraftPhotos } from '@/components/events/private-draft-photos'

/** LIVE-3252: what the organizer reads on the link we sent them. Plain about what we did, and every choice is theirs. */
const LISTED_BANNER_TEXT =
  'Frequency listed this so people nearby could find it, with a link back to your page. Nothing runs through us. It is your call: keep it up, claim it to run it here, or take it down. Taking it down is one tap and needs no account.'
/** LIVE-3263: what the organizer reads on their private claim draft. What it is, who sees it, and how it ends. */
const PRIVATE_DRAFT_TEXT =
  'We made this draft of your event from your own page, so you can see how it would look on Frequency. Only you can see it, through this link. Nothing is public until you press Publish, and if you do nothing it deletes itself in 30 days. You can delete it now in one tap, no account needed.'
import { utmFrom, withUtm } from '@/lib/attribution/utm-carry'
import { CREATOR_CALL_LABEL, CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { Button, buttonClasses } from '@/components/ui/button'
import { ClaimRequestCta } from './claim-request-cta'
import { doorNoteFor } from './door-note'
import { HostRequestCta } from './host-request-cta'
import { listSpacesThatCanAskToHost, type HostAskSpace } from '../host-transfer-actions'
import { MapPin, Check, Ticket, Clock, Zap, Video, Globe, Settings } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadSeriesDates } from '@/lib/events/series-dates'
import { isPlatformAccount, showsOrganizerCredit } from '@/lib/events/platform-credit'
import { hostPersonFromProfile } from '@/lib/events/host-person'
import { SERIES_COLUMNS } from '@/lib/events/series'
import { getSeriesDisplayConfig } from '@/lib/events/series-config'
import { seriesRobots, seriesSeoFacts, suppressPastNoindex } from '@/lib/events/series-seo'
import { SeriesDatesRail } from '@/components/events/series-dates-rail'
import { PayoutSetupPrompt } from '@/components/billing/payout-setup-prompt'
import { createClient } from '@/lib/supabase/server'
import { OG_SITE, SITE_NAME, SITE_URL } from '@/lib/site'
import { envFlag } from '@/lib/env/string'
import { TellPeopleSheet } from '@/components/spaces/tell-people-sheet'
import { JsonLd } from '@/components/json-ld'
import { eventSchema, breadcrumbSchema } from '@/lib/jsonld'
import { ticketFromPriceCents, ticketsSoldOut } from '@/lib/commerce/ticket-projection'
import { TICKETS_NOT_READY } from '@/lib/events/ticket-eligibility'
import { toggleRSVP } from '../actions'
import { TicketButton, type TicketTierView } from './ticket-button'
import { getConnectStatus, payoutsLive } from '@/lib/billing/connect'
import { hasTicket, recordTicketFromSessionId } from '@/lib/billing/tickets'
import { deriveTicketOwnership } from '@/lib/events/ticket-ownership'
import { getCapacityInfo } from '@/lib/events/capacity'
import { EventDetailTemplate } from '@/components/templates/event-detail-template'
import { InlineText } from '@/components/admin/inline/inline-text'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { isStaff, asWebRole } from '@/lib/core/roles'
import { isPaidViewer } from '@/lib/core/viewer-hats'
import { updateEventField } from '../admin-actions'
import { RsvpControls } from '@/components/events/rsvp-controls'
import { TicketedRsvpControls } from '@/components/events/ticketed-rsvp-controls'
import { JoinIntentProvider } from '@/components/events/join-intent'
import { readEventCheckInEnabled } from '@/lib/events/checkin-enabled'
import { readEventSpecialInstructions } from '@/lib/events/special-instructions'
import { rsvpWindowStateFromDetails, rsvpWindowNote } from '@/lib/events/rsvp-window'
import { checkInWindowOpen } from '@/lib/events/checkin-window'
import { WarmProof } from '@/components/events/warm-proof'
import { GuestRsvpForm } from '@/components/events/guest-rsvp-form'
import { GuestTicketForm } from '@/components/events/guest-ticket-form'
import { GuestCheckInPrompt } from '@/components/events/guest-check-in-prompt'
import { safeHttpUrl } from '@/lib/safe-url'
import { MembershipCheckoutFold } from '@/components/events/membership-checkout-fold'
import { MembershipJoin } from '@/components/spaces/membership-join'
import { RsvpPaymentFlow, type FlowRate } from '@/components/events/rsvp-payment-flow'
import { buildGoogleCalendarUrl } from '@/components/events/add-to-calendar'
import { HOME_TZ, resolveZone, isEventPast, zoneAbbrev, eventInstant } from '@/lib/time/zone'
import { formatSalesDate, ticketOnSale } from '@/lib/events/sales-window'
import { type ActivityPost } from '@/components/events/event-activity'
import { EventCheckInSurface } from '@/components/events/event-checkin-surface'
import { type FactGuest } from '@/lib/events/fact-types'
import { type RecapPhoto } from '@/components/events/recap-album'
import { EventGallery } from '@/components/events/event-gallery'
import { EventBelonging, EventBelongingSkeleton } from '@/components/events/event-belonging'
import { VenueCredit } from '@/components/events/venue-credit'
import { circleScopeId, hostingSpaceId, venueSpaceId } from '@/lib/events/belonging'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { HostHovercard } from '@/components/events/host-hovercard'
import { EventShareButton } from '@/components/events/event-share-button'
import { ReportLink } from '@/components/report-link'
import { type CohostView } from '@/components/events/cohost-manager'
import { CohostInviteBanner } from '@/components/events/cohost-invite-banner'
import { listCohosts, listCohostInvites, getMyCohostInvite } from '@/lib/events/cohosts'
import { listCollaboratorSpacesForEvent } from '@/lib/events/event-share'
import { posterSignedUrlMap } from '@/lib/events/poster-media'
import { pointFromGeog } from '@/lib/events/geo'
import { readEventCoverFocus } from '@/lib/events/cover-focus'
import { EVENT_MEDIA_BUCKET, eventHeroCandidates } from '@/lib/events/hero-url'
import { readEventHeroHeight } from '@/lib/events/hero-height'
import { detailsMediaPaths, type EventDetailsWithMedia } from '@/lib/events/details-media'
import type { EventMapPin } from '@/components/events/events-map'
import { ZAP_AMOUNTS } from '@/lib/zaps'
// The WHOLE event interior (description · poster · cohosts · sales · activity · recap, PLUS the Join
// box · warm proof · facts · the host "Post an update" composer) renders through the page-settings
// module engine (ADR-270/294/406), so operators arrange every block from Settings → Layout, shared
// across every /events/<slug> via the '/events/*' scope — exactly like the circle page. Only the
// fixed header (cover · title · badges · Edit/Manage) and the mobile action bar stay in the page; the
// page builds the Join/warm-proof/facts data once and stamps it into the event context for the
// modules to render (lib/events/active-event.ts), so no module re-derives the ticketing/RSVP logic.
import { PageModules } from '@/components/widgets/page-modules'
import { setEventContext, type SpaceHostLite } from '@/lib/events/active-event'
import { OpenAdminBarButton } from '@/components/admin/open-admin-bar-button'
import { nextOccurrence, recurrenceLineFor } from '@/lib/events/recurrence'
import { TICKETING_ENABLED } from '@/lib/events/ticketing'
import { mapsSearchUrl, eventMapsQuery } from '@/lib/events/maps-link'
import { canAccessEventOnlineLink, isAdmitted, isPendingApproval } from '@/lib/events/admission'
import { FqEventBody } from '@/components/frequency/members/event/event-body'
import {
  FQ_EVENT_JOIN_ID,
  FqEventActionRow,
  FqEventCover,
  FqEventFact,
  FqEventSeries,
  fqEventPrimaryAction,
} from '@/components/frequency/members/event/event-header'
import { FqEventCountdown } from '@/components/frequency/members/event/event-countdown'
import { FqIcon } from '@/components/frequency/icon'
import { CATEGORY_OPTIONS } from '@/lib/events/options'

/** The Event.html kit anatomy for the event page under Frequency. Off by owner ruling (2026-10-14). */
const FQ_EVENT_KIT_LAYOUT = false

type AttendanceMode = 'in_person' | 'online' | 'hybrid'

type EventDetail = {
  id: string
  title: string
  slug: string
  description: string | null
  location: string | null
  starts_at: string
  ends_at: string | null
  /** The event's IANA zone (`events.time_zone`, not null, default 'America/Los_Angeles').
   *  `starts_at` above is a WALL CLOCK kept as UTC parts, so this is what turns it back into an
   *  instant. Read here for the JSON-LD `startDate` (SCAN-207); the page's own labels format
   *  through lib/time/zone, which resolves the zone the same way. */
  time_zone: string | null
  is_cancelled: boolean
  price_cents: number | null
  /** ISO 4217 as stored (DEFAULT 'usd'). Read only to denominate the JSON-LD Offer — the page's
   *  own price labels format through the commerce helpers, which already carry it. */
  currency: string | null
  visibility: string | null
  scope_id: string
  scope_type: string
  recurrence_type: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
  recurrence_until: string | null
  /** The RRULE value (ADR-1299). Null on every row written before it. */
  recurrence_rule: string | null
  parent_event_id: string | null
  host: {
    id: string
    display_name: string
    handle: string
    avatar_url: string | null
  } | null
}

// Attendance-mode PILL (EVENTS-DESIGN §2.4) — one bordered rounded-pill chip in the
// DetailTemplate `badges` slot, so it reads as a tag beside the title rather than plain
// inline text. DAWN tokens only.
const MODE_CHIP: Record<AttendanceMode, { Icon: typeof Video; cls: string; label: string }> = {
  in_person: { Icon: MapPin, cls: 'border-border bg-surface-elevated text-muted', label: 'In person' },
  online:    { Icon: Video, cls: 'border-broadcast/30 bg-broadcast-bg text-broadcast-strong', label: 'Online' },
  hybrid:    { Icon: Globe, cls: 'border-primary/30 bg-primary-bg text-primary-strong', label: 'In person + online' },
}

// `profile` is NULLABLE, and the null case is a real row rather than a defect: a signed-out guest
// RSVP carries `guest_name`/`guest_email` and no profile_id at all (20270303000000). The embed is a
// LEFT join, so those rows arrive with `profile: null`.
//
// 🔴 This type was declared non-null and reached through unguarded (`r.profile.id`) in four places.
// The row is cast with `as unknown as RSVPRow[]`, so TypeScript believed the lie and the first
// guest RSVP on any event would have thrown `Cannot read properties of null` and 500'd the whole
// detail page. Guard every deref; `goingMembers` below exists so the common case reads cleanly.
type RSVPRow = {
  id: string
  status: string
  plus_ones: number
  /** Null for a signed-out guest seat. */
  profile: {
    id: string
    display_name: string
    handle: string
    avatar_url: string | null
  } | null
  /** What a guest typed, when they typed one. Null for member seats and for anonymous guests. */
  guest_name: string | null
  /** 'pending' while the host has not yet admitted this request (20270303000000). */
  approval_status: string | null
}

// The stored starts_at/ends_at hold the event's wall-clock as UTC parts, so rendering
// them with timeZone:'UTC' shows the event's OWN local time on any server/browser zone
// (without it, a non-UTC runtime silently shifted every event). The zone abbrev is added
// once by the caller via zoneAbbrev(event.time_zone).
function formatFull(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

function formatTime(iso: string) {
  return formatTimeShort(iso, 'UTC')
}

// ── Anonymous share-card metadata (logged-in link unfurls; correct-by-construction
// for any future anon carve). Resolves the event through the admin client only — no
// auth round-trip — reading just the card fields. Visibility is NOT re-checked here:
// metadata never leaks more than the public title/cover, and the page body still
// enforces the ADR-202 gate.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const admin = createAdminClient()
  const { data: ev } = await admin
    .from('events')
    // The three recurrence columns ride along on the read generateMetadata already does, so the
    // series robots rules cost this page ZERO extra round trips for a one-off (see seriesSeoFacts).
    .select(
      `id, title, description, starts_at, ends_at, visibility, status, is_cancelled, ${SERIES_COLUMNS}`,
    )
    .eq('slug', slug)
    .maybeSingle()
  if (!ev) return { title: 'Event not found' }
  const event = ev as {
    id: string
    title: string
    description: string | null
    starts_at: string
    ends_at: string | null
    visibility: string | null
    status: string | null
    is_cancelled: boolean | null
    recurrence_type: string | null
    recurrence_until: string | null
    parent_event_id: string | null
  }

  // The admin read bypasses RLS, so mirror the page body's visibility gate here:
  // only genuinely public, published, live events get rich indexable metadata.
  // Anything private / circle_only / unlisted / draft / cancelled gets a minimal,
  // noindexed head so private event data (title, description, venue) never crosses
  // to crawlers or answer engines for a page the body will 404 or member-gate.
  const isPublic =
    event.visibility === 'public' &&
    event.status === 'published' &&
    !event.is_cancelled
  if (!isPublic) {
    return { title: event.title, robots: { index: false, follow: false } }
  }

  // Never expose events.location in the description (SEO-AEO-PLAN: city/area is the
  // coarsest location an anon sees; the exact venue must not reach crawlers).
  const full =
    event.description ??
    `${event.title}: an event on Frequency. Sign in to RSVP.`
  // Search snippets truncate around 155 chars — keep the meta description tight
  // (matches the discover detail pages).
  const description = full.length > 155 ? `${full.slice(0, 152).trimEnd()}…` : full
  const ogTitle = `${event.title} · ${SITE_NAME}`

  // Past events stay reachable but drop out of the index (they linger in the
  // sitemap comment's promise but were never actually noindexed): thin, stale.
  // Resolve through the event's own zone (default HOME) so the expired-noindex flips at
  // the event's real end, not the server's UTC clock.
  const isPast = isEventPast(event.starts_at, event.ends_at, HOME_TZ)

  // ── Series robots (ADR-897) ───────────────────────────────────────────────
  // Two corrections, in one call that costs a one-off nothing (it short-circuits on the row above
  // before touching the database):
  //   D1 — a long-running series' ANCHOR row keeps its original, now-past starts_at forever, so the
  //        page that IS the series was reading as "ended" and dropping out of the index while its
  //        third date stayed in. suppressPastNoindex cancels that while any date is still ahead.
  //   The occurrence rule — past the operator's allowance, a date goes noindex,follow. It stays
  //        live, RSVP-able and SELF-canonical (a rel=canonical to the series page would tell Google
  //        this URL is a duplicate that should not rank, deleting the "the next dates are indexed"
  //        half of the design), and it keeps passing its links up to the series page.
  // `indexedOccurrences` is the same operator knob the sitemap sizes its fold with. The two must
  // agree: a sitemap advertising date three while this page answers noindex is a contradictory
  // crawl signal, and it is the kind that resolves in Google's favour, not ours.
  const facts = await seriesSeoFacts(event)
  const { indexedOccurrences } = await getSeriesDisplayConfig()
  const pastRobots = isPast && !suppressPastNoindex(facts) ? { index: false, follow: true } as const : undefined
  const robots = pastRobots ?? seriesRobots(facts, indexedOccurrences)

  // The share image is the dynamic OG card (opengraph-image.tsx) — Next injects it into
  // openGraph.images automatically, and Twitter inherits it as a large summary image. So
  // every event gets a card here without a per-event cover lookup.
  return {
    title: event.title,
    description,
    ...(robots ? { robots } : {}),
    // /events/<slug> is the canonical public event URL (the discover detail points here too),
    // so search + AI engines consolidate on this one page.
    alternates: { canonical: `/events/${slug}` },
    openGraph: {
      ...OG_SITE,
      title: ogTitle,
      description,
      type: 'article',
      url: `/events/${slug}`,
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description,
    },
  }
}

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{
    ticket?: string
    session_id?: string
    claimed?: string
    claim?: string
    /** Set on the return from the claim sign-up (LIVE-3237): the claim finishes without a second tap. */
    claim_go?: string
    /** Why the printed-code door could not check the scanner in (app/q/[slug]/route.ts). */
    door?: string
    /** Campaign tags the claim path carries on (LIVE-3181). */
    utm_source?: string
    utm_medium?: string
    utm_campaign?: string
    utm_content?: string
    utm_term?: string
  }>
}) {
  // params, searchParams, and the auth client are mutually independent — resolve
  // them concurrently instead of one-after-another. (createAdminClient is sync.)
  const admin = createAdminClient()
  const [{ slug }, sp, supabase] = await Promise.all([
    params,
    searchParams,
    createClient(),
  ])
  const { ticket, session_id, claimed } = sp
  // LIVE-3533: the claim link this browser opened for this event (remembered by ClaimButton), when the URL lost it.
  const claim = sp.claim ?? rememberedClaimToken(slug, (await cookies()).get(CLAIM_LINK_COOKIE)?.value)
  // LIVE-3237: a signed-out organizer already tapped Claim before the sign-up, so the return finishes it.
  const claimGo = sp.claim_go === '1'
  // LIVE-3181: the outreach link's utm_* tags, carried on through the claim button and the sign-up
  // door so a claim keeps the campaign that earned it.
  const claimUtm = utmFrom(sp)
  // LIVE-157. The QR door has reported its refusal as `?door=<reason>` since SCAN-566 and this
  // page ignored the parameter, so someone standing at the door with the code was told nothing at
  // all. `doorNoteFor` turns the token into one member-facing line (./door-note.ts) and answers
  // null for anything it does not recognise, so a hand-typed value renders nothing.
  const doorNote = doorNoteFor(sp.door)

  // ── Poster Events + presentation + geo fields (newer than the generated types →
  // untyped read, repo convention). Drives the "Posted by" credit, the cover image,
  // the attendance-mode chip, and the online join link. ───────────────────────
  type ExtraMeta = {
    posted_by_profile_id: string | null
    claimed_at: string | null
    /** One-time host claim token (seeded events). Drives the seeder's "Send to host" link. */
    claim_token: string | null
    organizer_name: string | null
    details: EventDetailsWithMedia | null
    poster_path: string | null
    cover_image_path: string | null
    gallery_image_paths: string[] | null
    attendance_mode: AttendanceMode | null
    online_url: string | null
    status: string | null
    /** Set by staff removal (reportRemoveEvent). SCAN-699: every other reader filters it. */
    removed_at?: string | null
    // Structured venue address (feeds the Maps deep link; coarser fields omitted).
    venue_name: string | null
    street: string | null
    city: string | null
    region: string | null
    postal_code: string | null
    // Event's IANA zone (newer than the generated types → untyped read). Drives every
    // is-past / check-in gate and the when-line abbrev via lib/time/zone.
    time_zone: string | null
    // The Space that hosts the event (ADR-800). Set ⇒ the event was posted from a Space and is
    // attributed to it (the Space brand is the displayed host). Newer than the generated types → cast.
    space_id: string | null
    // The explicit HOSTING entity (ADR-819): when set, this Space is the billed + displayed host,
    // regardless of placement. Wins over space_id for attribution. Newer than the generated types.
    host_space_id: string | null
    // Presentation bag (jsonb). Carries the host-picked hero height (heroHeight key).
    theme: unknown
    // PostgREST returns a PostGIS `geography` as an EWKB hex string (or, in some setups, a
    // GeoJSON object) — decode it with pointFromGeog, never read `.coordinates` directly.
    geog: unknown
    // ADR-825: hide the exact address until the viewer registers (going/waitlist RSVP or ticket).
    hide_address: boolean | null
    /** 20270303000000. When true an RSVP lands as a REQUEST and the host admits it. */
    rsvp_requires_approval: boolean | null
    // ADR-826: how people join — 'auto' derives from pricing; 'rsvp' = first come first served
    // (prices informational); 'tickets' = buying is attending (no RSVP switch).
    join_mode: 'auto' | 'rsvp' | 'tickets' | null
    /** What the event is (lib/events/options.ts CATEGORY_OPTIONS). The Frequency header's kicker. */
    category: string | null
  }

  // ONE events read (ADR-1237). This page used to select the typed header columns here and then
  // select the ExtraMeta columns from the SAME row by id in a second, serial round trip, only
  // because those columns are newer than the generated types. The cast below already discards the
  // generated row type, so the newer columns ride on the same select at zero extra cost and every
  // wave after this one starts a round trip earlier. `time_zone` is named once, because EventDetail
  // and ExtraMeta both declare it and one column serves both.
  //
  // ⚠️ Keep this ONE single-quoted literal. scripts/check-event-hero-parity.test.ts reads the
  // select strings of this file to prove the hero columns are all fetched, and it only sees
  // `.select('…')`; a template literal here would make that guard blind to this page.
  const { data: rawEvent } = await admin
    .from('events')
    .select(
      'id, title, slug, description, location, starts_at, ends_at, time_zone, is_cancelled, price_cents, currency, visibility, scope_id, scope_type, recurrence_type, recurrence_until, recurrence_rule, parent_event_id, posted_by_profile_id, claimed_at, claim_token, organizer_name, details, poster_path, cover_image_path, gallery_image_paths, attendance_mode, online_url, status, venue_name, street, city, region, postal_code, space_id, host_space_id, theme, geog, hide_address, join_mode, category, rsvp_requires_approval, removed_at, host:profiles!host_id ( id, display_name, handle, avatar_url )',
    )
    .eq('slug', slug)
    .maybeSingle()

  if (!rawEvent) notFound()
  const event = rawEvent as unknown as EventDetail & ExtraMeta
  // The same row, under the name every gate and credit below reads it by. Non-null now that it is
  // the row the page just 404'd on when absent; the optional chains that follow are kept because
  // they cost nothing and each of them is quoted by a wiring test.
  const extra: ExtraMeta = event

  // PLACEMENT, read honestly (ADR-883). `scope_id` names an entity for exactly ONE value of
  // `scope_type`: Circle. A 'public' event's scope_id is a shared SENTINEL region uuid and the
  // legacy 'standalone' row's scope_id is a PROFILE id, so both resolve to null here and can
  // never be looked up as a Circle, gated as a Circle, or rendered as a link. The helper also
  // accepts the pre-rename 'group' value the older rows still carry, which the two hand-rolled
  // `=== 'circle'` checks below used to miss (the circle_only membership gate among them).
  const circleId = circleScopeId({ scopeType: event.scope_type, scopeId: event.scope_id })

  // These three only depend on already-resolved values (event.id / session_id) and
  // not on each other, so resolve them concurrently: the Stripe redirect reconcile
  // (when present), the viewer's event capabilities, and the root Space id.
  const [ticketedCentsResolved, eventCaps, rootSpaceId] = await Promise.all([
    // Webhook-independent reconcile when Stripe redirects back from a paid ticket.
    // Never fatal to the buyer: a DB refusal throws out of the settle (SCAN-764) so the webhook
    // redelivers, and this page must still render for someone who has just paid.
    ticket === 'success' && session_id
      ? recordTicketFromSessionId(session_id).catch((e: unknown) => {
          console.error('[tickets] redirect settle failed; the webhook is now the only path', e)
          return null
        })
      : Promise.resolve(null),
    getEventCapabilities(event.id),
    // The root Space is the single-tenant default an event inherits (a personal Circle derives
    // it), so it has to be excluded before space_id can be read as a real placement.
    loadRootSpaceId(),
  ])
  // The event's IANA zone (default HOME). Every is-past / check-in gate + when-line
  // resolves through this so an event geolocated to another city reads in ITS zone.
  const eventTz = resolveZone(extra?.time_zone)
  const postedById = extra?.posted_by_profile_id ?? null
  const isPostedEvent = !!postedById
  const attendanceMode: AttendanceMode = extra?.attendance_mode ?? 'in_person'
  const isOnline = attendanceMode === 'online'
  const onlineUrl = extra?.online_url ?? null
  const ticketedCents: number | null = ticketedCentsResolved
  const canManage = eventCaps.has('event.editSettings')

  // SPACE ATTRIBUTION (ADR-800/819): the explicit HOSTING entity (events.host_space_id) wins; else the
  // placement Space (events.space_id) is the displayed host — its brand + logo, linking to the Space
  // page. The person in host_id stays the operational organizer (edit rights, rewards, cohost
  // management). Best-effort: a missing or non-active Space just falls back to the person host, so
  // attribution never breaks the page.
  //
  // The ROOT Space is excluded: every event inherits it (a personal Circle's events derive it,
  // lib/circles/store.ts spaceIdForCircle), so treating it as a placement attributed those events
  // to the platform's own brand instead of their person host, and pointed the membership-tier +
  // payout lookups at the root tenant. The edit page already made this exact check.
  const spaceAxes = { spaceId: extra?.space_id, hostSpaceId: extra?.host_space_id }
  // THE HOST: billed, displayed, accountable. Drives attribution, the membership-tier lookup and
  // the payout-readiness check below.
  const eventSpaceId = hostingSpaceId(spaceAxes, rootSpaceId)
  // THE VENUE: where the event lives, and ONLY when that is a different Space from the host — so
  // the page can never name one Space twice (lib/events/belonging.ts).
  const eventVenueSpaceId = venueSpaceId(spaceAxes, rootSpaceId)
  let spaceHost: SpaceHostLite | null = null
  // The hosting Space's Mega Theme ground (Midnight), so its event page reads in the same room.
  // The HOSTING space's owner: for an explicitly space-hosted event (host_space_id set) this is
  // the payee whose Connect account tickets pay into (ADR-819) — the payout-readiness check below
  // must key on it, not on the personal organizer.
  let hostSpaceOwnerId: string | null = null
  // THE VENUE Space, when a DIFFERENT Space hosts (ADR-911). Name + slug only: a venue is a
  // context credit on the host line, not an identity with a logo, and it carries no money and no
  // rights. `venueSpaceId` already returned null when the venue IS the host, so the venue only ever
  // resolves on an event that genuinely has two Spaces to name.
  let venueSpace: { slug: string; name: string } | null = null
  // ONE spaces read (ADR-1237). Host and venue were two serial round trips on ids derived together
  // above; they are one `.in('id', …)` now, and each row is picked back by ITS id, so the host can
  // never be credited as the venue or the venue as the host. Both are gated on `status === 'active'`
  // exactly as before: a suspended or archived Space silently drops out (the host falls back to the
  // person host; the venue drops to "Hosted by <host>") rather than linking a dead Space page.
  const spaceIds = [eventSpaceId, eventVenueSpaceId].filter((id): id is string => !!id)
  if (spaceIds.length > 0) {
    const { data: rawSpaces } = await admin
      .from('spaces')
      .select('id, slug, name, brand_name, brand_logo_url, status, owner_profile_id, preferences')
      .in('id', spaceIds)
    type SpaceRow = {
      id: string; slug: string; name: string | null
      brand_name: string | null; brand_logo_url: string | null; status: string | null
      owner_profile_id: string | null; preferences: unknown
    }
    const rows = (rawSpaces ?? []) as unknown as SpaceRow[]
    const activeSpace = (id: string | null) =>
      id ? rows.find((r) => r.id === id && r.status === 'active') ?? null : null
    const s = activeSpace(eventSpaceId)
    if (s) {
      spaceHost = { id: s.id, slug: s.slug, name: s.brand_name ?? s.name ?? 'Space', logoUrl: s.brand_logo_url }
      if (extra?.host_space_id === s.id) hostSpaceOwnerId = s.owner_profile_id
    }
    const v = activeSpace(eventVenueSpaceId)
    if (v) venueSpace = { slug: v.slug, name: v.brand_name ?? v.name ?? 'Space' }
  }

  // Draft guard (ADR poster-events): an unpublished draft must never render on its
  // public slug. The admin read above bypasses RLS, so re-apply the status gate the
  // migration assumes server reads carry — only a manager may preview a draft.
  if ((extra?.status ?? 'published') !== 'published' && !canManage) notFound()
  // SCAN-699: an event staff removed for abuse stays published and public in the row, so it passed
  // the two gates above and rendered in full for every signed-in member. The public RPC, the share
  // card, the calendar and the feeds all filter removal; this page does too. Only a manager (the
  // host, a cohost, staff) can still open it, to see what was removed.
  if (extra?.removed_at && !canManage) notFound()

  // An unclaimed event posted on an organizer's behalf: it has a poster credit, no
  // host, and was never claimed. Drives the "this is not my event / claim it" UI.
  //
  // A SPACE host counts as claimed (owner report, seeded-listing handoff): once an operator
  // places a seeded listing under the organizer's real Space, that Space owns the event even
  // though host_id is still null (nobody claimed it as a person). Without the spaceHost term
  // the page kept the seeded posture — prominent "Posted by Frequency" with the Zap credit,
  // plus the claim banner — under a real host's brand.
  const isUnclaimedPosted = isPostedEvent && !extra?.claimed_at && !event.host && !spaceHost

  // CLAIMABLE — the exact guard `resendClaimInvite` applies server-side (lib/events/event-drafts.ts:
  // published · no host_id · no claimed_at · a claim_token exists), expressed in this page's own
  // terms so the CTA can never offer a send the action would refuse. `isUnclaimedPosted` already
  // carries the host_id/claimed_at halves plus the Space-host rule; `status` and `claim_token` are
  // the two the page didn't yet name. Status matters here because a manager may PREVIEW a draft
  // (the notFound() guard above lets them through) and a draft is not claimable.
  const isClaimable =
    isUnclaimedPosted && !!extra?.claim_token && (extra?.status ?? 'published') === 'published'
  // The visitor opened the one-time claim link for this listing (?claim=<token> matching the row).
  // On that path Claim is the page's first and primary action (LIVE-3181), so it renders ahead of the
  // header and its RSVP row, not under them.
  const claimViaToken = !!claim && isUnclaimedPosted && !!extra?.claim_token && claim === extra.claim_token
  // LIVE-3252: listed by Frequency for an organizer who has not claimed it. Its join box runs nothing here (no
  // RSVP, no guest form, no ticket) and sends people to the organizer's own page instead, so nobody thinks a
  // Frequency RSVP reserved them a spot at someone else's (often paid) event. Their "keep it up" is a yes to
  // the listing, not to us taking RSVPs, so only a claim brings the normal join box back.
  const listedForOrganizer = isUnclaimedPosted
  // LIVE-3263: a FlowWeb private claim draft. Private, so the visibility gate below lets ONLY its own claim
  // link through (and only until it expires). Its banner offers Publish (the claim) and Delete, nothing else.
  const privateDraftView = claimViaToken && isLivePrivateDraft(extra?.details, event.visibility)
  const privateDraftPhotos = privateDraftView ? (readPrivateDraft(extra?.details)?.images ?? []) : []
  const listedSourceName =
    extra?.details && typeof extra.details === 'object' && typeof (extra.details as Record<string, unknown>).source_name === 'string'
      ? String((extra.details as Record<string, unknown>).source_name)
      : null
  // A function, not an element: the viewer (myProfileId) is read further down, and the Remind me step needs it.
  const listedJoinFor = (signedIn: boolean) => (
    <ListedForOrganizer
      organizerName={extra?.organizer_name ?? null}
      sourceName={listedSourceName}
      sourceUrl={originalPageUrl(extra?.details)}
      privateDraft={privateDraftView}
      remind={hasEnded ? null : <ListingRemindMe eventId={event.id} signedIn={signedIn} />}
    />
  )
  // LIVE-3500: every visitor to an unclaimed listing reads that the organizer has not claimed it and should be
  // asked for details. Not on the organizer's own claim link (its banner already speaks to them). The claim door
  // points at the page's own claim box (ClaimRequestCta, id="claim"), which only emails the address on file.
  const unclaimedNotice =
    isUnclaimedPosted && !claimViaToken ? (
      <UnclaimedListingNotice
        organizerName={extra?.organizer_name ?? null}
        sourceName={listedSourceName}
        sourceUrl={originalPageUrl(extra?.details)}
        claimHref={isClaimable && !canManage ? '#claim' : null}
      />
    ) : null
  // Signed out, the claim goes through the host sign-up, which returns here with claim_go=1 and finishes
  // by itself (LIVE-3237): the tap on Claim before the sign-up was the decision. The utm tags
  // ride both the /join URL (first-touch capture reads it) and the return path.
  const claimJoinHref = extra?.claim_token
    ? withUtm(
        `/join?seq=event-experience-hosts-copy&next=${encodeURIComponent(
          withUtm(`/events/${event.slug}?claim=${encodeURIComponent(extra.claim_token)}&claim_go=1`, claimUtm),
        )}`,
        claimUtm,
      )
    : null

  // Both of these depend only on `extra` (not on each other): the "Posted by" credit
  // lookup and the signed URLs for the poster's media — resolve concurrently. We sign
  // the poster's crops (details.media) AND the full poster (poster_path) in one batch,
  // so a scanned poster can serve as the header + gallery below.
  const posterDetails: EventDetailsWithMedia =
    extra?.details && typeof extra.details === 'object' ? extra.details : {}
  // Resolve the poster's own profile (with web_role, to tell an operator from a member) and the
  // @frequency brand profile in parallel; we pick the credit between them below. The brand row is
  // only needed for a posted event, so it's skipped otherwise. @frequency is resolved by its handle
  // so the byline stays correct if the brand profile changes; a missing row falls back to the stable
  // Frequency name/handle.
  const [posterRow, posterCropEntries] = await Promise.all([
    postedById && postedById !== (event.host?.id ?? null)
      ? admin
          .from('profiles')
          .select('display_name, handle, web_role')
          .eq('id', postedById)
          .maybeSingle()
          .then(
            ({ data }) =>
              data as { display_name: string; handle: string; web_role: string | null } | null,
          )
      : Promise.resolve(null),
    posterSignedUrlMap(
      [...detailsMediaPaths(posterDetails), extra?.poster_path].filter((p): p is string => !!p),
    ),
  ])
  // The public "Posted by" credit. It reads as the @frequency BRAND account, not the human, in two
  // cases: (a) a SEEDED, still-unclaimed listing (isUnclaimedPosted) — seeded content stays attributed
  // to Frequency until its real host claims it; and (b) whenever the poster is a Frequency OPERATOR
  // (staff), in BOTH the unclaimed and claimed states — an event an operator posts on an organizer's
  // behalf is Frequency putting it on the map, so it never carries the individual operator's name.
  // This overrides only the DISPLAY: the underlying posted_by_profile_id (postedById) is untouched, so
  // the send-to-host + claim + reward flows below still key off it. A regular member who posts a town
  // event keeps their own byline (and their Zaps credit).
  // 🔴 THE PLATFORM IS NOT A BYLINE (owner, 2026-09-10). This used to resolve to the @frequency
  // brand row in two cases — a seeded unclaimed listing, and any operator-posted event — and print
  // "Posted by Frequency" under the host line. The site a reader is already on is not a credit, so
  // both now render NOTHING and the only surviving byline is the one the owner asked to keep: a
  // real member who posted a gathering that a host then took over. `posterRow` is only fetched when
  // `postedById !== host.id`, so "handed off to a host" is already the condition it is fetched
  // under; the operator test is what remains to strip.
  //
  // `isUnclaimedPosted` no longer decides WHETHER a credit renders, only how prominent it is (the
  // Zap line vs the quiet one), which keeps a member's posting reward visible before a host claims.
  // Display only: posted_by_profile_id is untouched, so claim, hand-off and reward still key off it.
  const posterIsOperator = isStaff(asWebRole(posterRow?.web_role))
  const postedBy: { display_name: string; handle: string } | null =
    posterRow && !posterIsOperator && !isPlatformAccount(posterRow.handle)
      ? { display_name: posterRow.display_name, handle: posterRow.handle }
      : null
  const posterCropUrls = Object.fromEntries(posterCropEntries)

  // Header image: the ORIGINAL poster leads for a scanned event. The order — uploaded
  // cover → full poster (the original flyer) → the scanner's cropped cover — is
  // `eventHeroCandidates` (lib/events/hero-url.ts), the ONE authority the share card and
  // the claim card resolve through too, so a shared card can never crop or lead
  // differently from this page. (The cropped cover/region crops are NOT shown as separate
  // images anymore — they just duplicate the poster.)
  //
  // This page walks the candidates itself rather than calling `resolveEventHeroUrl` because
  // its poster URLs are already signed: `posterCropUrls` batch-signed the whole gallery in one
  // storage call above, and re-signing the hero would be a second round trip for a URL we hold.
  const heroCandidates = eventHeroCandidates({
    cover_image_path: extra?.cover_image_path,
    poster_path: extra?.poster_path,
    details: posterDetails,
  })
  let heroUrl: string | null = null
  // The hero is PUBLIC only when the winning candidate came from the public bucket; a signed
  // poster URL must stay unoptimized (next/image cannot re-fetch an expiring URL).
  let heroIsPublic = false
  // Whether the hero IS the uploaded cover (events.cover_image_path), which is the only image the
  // stored aspect below describes. A scanned poster leading the band carries no measurement.
  for (const c of heroCandidates) {
    const url =
      c.bucket === EVENT_MEDIA_BUCKET
        ? admin.storage.from(EVENT_MEDIA_BUCKET).getPublicUrl(c.path).data.publicUrl
        : posterCropUrls[c.path] ?? null
    if (url) {
      heroUrl = url
      heroIsPublic = c.bucket === EVENT_MEDIA_BUCKET
      break
    }
  }
  // Host-picked cover FOCAL POINT (object-position), stored on events.theme.coverFocus. Applied to
  // the cover <img> so the important part of the photo survives the crop; defaults centered.
  const coverFocus = readEventCoverFocus(extra?.theme)

  // Gallery: the header image leads (clickable → full-screen), then any host-UPLOADED
  // extras. The scanner's crops are intentionally excluded: the original poster is the
  // header, and the lineup/region crops already render under "From the poster". So a
  // plain scanned event shows just its original poster, with no duplicate crops.
  // Unified gallery: cover_image_path == gallery_image_paths[0], so the hero and the first gallery
  // path resolve to the SAME url. Dedupe by url so the header photo shows once, not twice.
  const galleryUrls: string[] = [...new Set(
    [
      heroUrl,
      ...(extra?.gallery_image_paths ?? []).map(
        (p) => admin.storage.from('event-media').getPublicUrl(p).data.publicUrl,
      ),
    ].filter((u): u is string => !!u),
  )]

  // Visibility gate (ADR-202). This page reads through the admin client, which
  // bypasses RLS — so the same rules the RLS policy enforces are re-applied here:
  // public/unlisted are link-readable; private is host/manager-only; circle_only
  // requires active membership of the hosting circle. notFound() (not a 403) so a
  // private slug doesn't confirm the event exists.
  if (!canManage) {
    const vis = event.visibility ?? 'circle_only'
    if (vis === 'private' && !privateDraftView) notFound()
    if (vis === 'circle_only' && circleId) {
      const { getMyProfileId } = await import('@/lib/auth')
      const myId = await getMyProfileId()
      if (!myId) notFound()
      const { data: member } = await admin
        .from('memberships')
        .select('id')
        .eq('profile_id', myId)
        .eq('circle_id', circleId)
        .eq('status', 'active')
        .maybeSingle()
      if (!member) notFound()
    }
  }

  // The RSVP roster, capacity/waitlist info, the hosting circle's public area, the
  // auth user, and the active ticket tiers are mutually independent (each depends only on
  // event fields or the already-built supabase client) — resolve them concurrently.
  const [{ data: rawRsvps }, capacityInfo, circleRow, {
    data: { user },
  }, { data: rawTiers }] = await Promise.all([
    admin
      .from('event_rsvps')
      .select('id, status, plus_ones, guest_name, approval_status, profile:profiles!profile_id ( id, display_name, handle, avatar_url )')
      .eq('event_id', event.id)
      .order('created_at', { ascending: true }),
    // Real capacity / waitlist info (lib/events/capacity) — drives the waitlist CTA
    // and the "filling up" line. Never invented.
    getCapacityInfo(event.id),
    // The circle's PUBLIC city-level coordinates (the mini map rides the hosting
    // circle's area, never the exact venue — ADR-186 privacy).
    circleId
      ? admin
          .from('circles')
          .select('name, slug, latitude, longitude')
          .eq('id', circleId)
          .maybeSingle()
          .then(({ data }) => data as { name: string; slug: string; latitude: number | null; longitude: number | null } | null)
      : Promise.resolve(null),
    supabase.auth.getUser(),
    // ACTIVE TICKET TIERS (ADR-177 + tiers, EVENTS-SYSTEM §2.2). Keyed on `event.id` alone,
    // which has been resolved since the first read — so it rides this wave instead of costing
    // its own serial round trip after it. Nothing between here and the ticketing block below
    // feeds this query; the rows are shaped and typed there, where they are read.
    admin
      .from('event_ticket_types')
      .select(
        'id, name, description, pricing_mode, price_cents, min_cents, suggested_cents, quantity, sold, member_only, space_members_only, space_tier_id, sales_start_at, sales_starts_days_before, sales_end_at, active, sort_order, created_at',
      )
      .eq('event_id', event.id)
      .eq('active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ])

  const rsvps = (rawRsvps ?? []) as unknown as RSVPRow[]
  // EVERY going seat, member or guest. This is the headcount, and it is deliberately
  // identity-blind so it agrees with lib/events/capacity.ts — the capacity trigger counts guests
  // because they occupy the room, so a "going" number that skipped them would contradict the
  // waitlist the same page renders.
  //
  // ⚠️ AND FOR THE SAME REASON IT SKIPS PENDING REQUESTS (SCAN-512, ADR-1152). That sentence above
  // states the invariant, and SCAN-105 broke it from the other side: `getCapacityInfo` learned that
  // a request awaiting the host is not a seat, and this line did not. The two numbers render
  // TOGETHER — `spotsLeft={capacityInfo.spotsLeft}` sits beside this count — so the page could say
  // "20 going · 1 spot left" about the same room. Identity-blind, approval-aware: both dimensions
  // are the same question, which is whether the person is actually in the room.
  //
  // It also decides who appears in public: `goingMembers` below feeds the avatar pile and the guest
  // facts, and an unapproved requester's face and handle do not belong there before the host has
  // said yes.
  const goingRsvps = rsvps.filter(
    (r) => r.status === 'going' && r.approval_status !== 'pending',
  )
  // The subset with an account. Anything that needs a profile — a face, a handle, a shared-circle
  // lookup — reads THIS list, never `goingRsvps`. A guest has no avatar to show and no circles to
  // overlap with, so they are absent here by definition rather than by oversight.
  const goingMembers = goingRsvps.filter(
    (r): r is RSVPRow & { profile: NonNullable<RSVPRow['profile']> } => r.profile != null,
  )
  const maybeCount = rsvps.filter((r) => r.status === 'maybe').length
  // Plus-ones are an informational headcount for the host (they do NOT consume
  // capacity — the trigger counts 'going' rows). Sum across confirmed attendees.
  const guestCount = goingRsvps.reduce((sum, r) => sum + Math.max(0, r.plus_ones ?? 0), 0)

  // Resolve scope name + the circle's PUBLIC city-level coordinates.
  let scopeName: string | null = null
  let scopeSlug: string | null = null
  let circleCoords: { lat: number; lng: number } | null = null
  if (circleRow) {
    scopeName = circleRow.name ?? null
    scopeSlug = circleRow.slug ?? null
    if (circleRow.latitude != null && circleRow.longitude != null) {
      circleCoords = { lat: Number(circleRow.latitude), lng: Number(circleRow.longitude) }
    }
  }

  let myProfileId: string | null = null
  let myRsvpStatus: string | null = null
  let myApprovalStatus: 'none' | 'pending' | 'approved' = 'none'
  let myPlusOnes = 0
  let isHost = false
  let isCrew = false
  // Warm proof: going attendees who share an active circle with the viewer.
  let fromYourCircles = 0

  if (user) {
    const { data: profile } = await admin
      .from('profiles')
      .select('id, community_role')
      .eq('auth_user_id', user.id)
      .maybeSingle()

    if (profile) {
      myProfileId = profile.id
      isHost = event.host?.id === myProfileId
      const myRsvp = rsvps.find((r) => r.profile?.id === myProfileId)
      myRsvpStatus = myRsvp?.status ?? null
      myApprovalStatus = (myRsvp?.approval_status as 'none' | 'pending' | 'approved' | null) ?? 'none'
      myPlusOnes = myRsvp?.plus_ones ?? 0

      // "From your circles" = going attendees (excluding me) who share at least
      // one active circle with me. Two cheap membership reads + a set overlap;
      // mirrors the shared-circle pattern in lib/connections/welcomes.ts. This
      // is warm proof, never scarcity — it's only ever additive. The Crew check
      // is independent of the membership reads, so they all run concurrently.
      const otherGoingIds = goingMembers
        .map((r) => r.profile.id)
        .filter((id) => id !== myProfileId)
      const [paidViewer, mineRes, theirsRes] = await Promise.all([
        isPaidViewer(),
        otherGoingIds.length > 0
          ? admin
              .from('memberships')
              .select('circle_id')
              .eq('profile_id', myProfileId)
              .eq('status', 'active')
          : Promise.resolve(null),
        otherGoingIds.length > 0
          ? admin
              .from('memberships')
              .select('profile_id, circle_id')
              .in('profile_id', otherGoingIds)
              .eq('status', 'active')
          : Promise.resolve(null),
      ])
      isCrew = paidViewer
      if (mineRes && theirsRes) {
        const myCircleIds = new Set(
          (mineRes.data ?? []).map((m) => (m as { circle_id: string }).circle_id)
        )
        if (myCircleIds.size > 0) {
          const sharers = new Set<string>()
          for (const m of (theirsRes.data ?? []) as { profile_id: string; circle_id: string }[]) {
            if (myCircleIds.has(m.circle_id)) sharers.add(m.profile_id)
          }
          fromYourCircles = sharers.size
        }
      }
    }
  }

  // Ticketing (ADR-177 + tiers, EVENTS-SYSTEM §2.2): a priced event needs a
  // payouts-ready host. An event sells tickets when it has either a flat
  // `events.price_cents` OR one or more active ticket tiers. Tiers add named
  // pricing modes (fixed/free/pwyc/sliding_scale/donation) + inventory. The whole
  // block hides for free events with no priced tiers.
  //
  // `event_ticket_types` is read through the typed client; the cast below narrows the
  // DB's plain-string pricing_mode to the view's union.
  type TierRow = {
    id: string
    name: string
    description: string | null
    pricing_mode: TicketTierView['pricingMode']
    price_cents: number | null
    min_cents: number | null
    suggested_cents: number | null
    quantity: number | null
    sold: number
    member_only: boolean
    space_members_only: boolean
    space_tier_id: string | null
    /** ADR-1373: the sales window columns. Three NULLs = no window, which is every legacy row. */
    sales_start_at: string | null
    sales_starts_days_before: number | null
    sales_end_at: string | null
  }
  // `rawTiers` was fetched in the RSVP wave above (it needs only `event.id`), so this block
  // spends no round trip of its own. Its select carries the ADR-1373 sales-window columns.
  const tierRows = ((rawTiers ?? []) as unknown as (TierRow & { active: boolean })[]).filter(
    (t) => t.active,
  )

  // SALES WINDOW (ADR-1373): resolved ONCE here, server-side, against the event's TRUE start
  // instant and rendered in the event's own zone. The buy panel shows a closed tier as "Opens to
  // guests on <date>" rather than a dead button, so a members-first window reads as a schedule
  // instead of as something broken. The checkout re-decides authoritatively; this is the honest
  // preview of that decision, the same way the ADR-823 lock previews the membership gate.
  const eventStartInstant = eventInstant(event.starts_at, eventTz)
  const salesNow = new Date()

  const tiers: TicketTierView[] = tierRows.map((t) => {
    const spotsLeft = t.quantity == null ? null : Math.max(0, t.quantity - (t.sold ?? 0))
    const sale = ticketOnSale(t, eventStartInstant, salesNow)
    return {
      id: t.id,
      name: t.name,
      description: t.description,
      pricingMode: t.pricing_mode,
      priceCents: t.price_cents,
      minCents: t.min_cents,
      suggestedCents: t.suggested_cents,
      spotsLeft,
      soldOut: spotsLeft != null && spotsLeft <= 0,
      memberOnly: t.member_only,
      spaceMembersOnly: t.space_members_only || t.space_tier_id != null,
      spaceTierId: t.space_tier_id,
      membershipPriceLabel: null as string | null,
      notYetOnSale: sale.reason === 'not_yet',
      salesClosed: sale.reason === 'closed',
      opensOnLabel: sale.opensAt ? formatSalesDate(sale.opensAt, eventTz) : null,
    }
  })
  const hasTiers = tiers.length > 0

  // MEMBERSHIP PRICE on a gated tier (ADR-823 polish): a non-member sees what the membership
  // costs instead of a bare "Free" — the named tier's price when the ticket names one, else the
  // cheapest active tier. Members see the ticket's own price (Free) via the unlocked state.
  // The tier LIST + billing state also feed the tap-to-join popup on the membership row.
  let hostMembershipTiers: import('@/lib/spaces/memberships').MembershipTier[] = []
  let membershipBillingOn = false
  if (tiers.some((t) => t.spaceMembersOnly) && eventSpaceId) {
    const [{ listMembershipTiers }, { billingLive }] = await Promise.all([
      import('@/lib/spaces/memberships'),
      import('@/lib/pricing/settings'),
    ])
    ;[hostMembershipTiers, membershipBillingOn] = await Promise.all([
      listMembershipTiers(eventSpaceId),
      billingLive(),
    ])
    const membershipTiers = hostMembershipTiers
    const fmt = (cents: number, interval: 'month' | 'year' | 'once') => {
      if (cents <= 0) return 'Free membership'
      const dollars = cents / 100
      const amount = Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`
      return interval === 'month' ? `${amount}/mo` : interval === 'year' ? `${amount}/yr` : amount
    }
    for (const t of tiers) {
      if (!t.spaceMembersOnly) continue
      const named = t.spaceTierId ? membershipTiers.find((mt) => mt.id === t.spaceTierId) : null
      const cheapest =
        named ??
        [...membershipTiers].sort((a, b) => a.priceCents - b.priceCents)[0] ??
        null
      t.membershipPriceLabel = cheapest ? fmt(cheapest.priceCents, cheapest.interval) : null
    }
  }

  // SPACE-MEMBERSHIP tickets (ADR-823): when a tier is restricted to the hosting Space's members,
  // read the viewer's active membership there so the buy panel can show an honest lock + a join
  // pointer instead of a surprise refusal at checkout (the server gate stays authoritative).
  // space_memberships isn't in the generated types yet (ADR-246) — narrow untyped read.
  let viewerIsSpaceMember = false
  let viewerSpaceTierId: string | null = null
  if (tiers.some((t) => t.spaceMembersOnly) && eventSpaceId && myProfileId) {
    const mdb = admin as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            eq: (col: string, val: string) => {
              eq: (col: string, val: string) => {
                maybeSingle: () => Promise<{ data: { tier_id: string } | null }>
              }
            }
          }
        }
      }
    }
    const { data: myMembership } = await mdb
      .from('space_memberships')
      .select('tier_id')
      .eq('space_id', eventSpaceId)
      .eq('member_profile_id', myProfileId)
      .eq('status', 'active')
      .maybeSingle()
    viewerIsSpaceMember = !!myMembership
    viewerSpaceTierId = myMembership?.tier_id ?? null
  }

  const flatPriceCents = event.price_cents ?? 0
  // The event "sells tickets" when it has active tiers (paid or free-claim) OR a
  // flat price. Tiers win when present; otherwise fall back to the flat price
  // (backward compat — an implicit single fixed tier).
  const isPaidEvent = hasTiers || flatPriceCents > 0
  let hostPayoutReady = false
  let holdsTicketRow = false
  // PAYEE (ADR-819): a space-hosted event pays the hosting space's owner; a personal event pays
  // the host. Readiness must check the SAME account createTicketCheckout charges into — checking
  // the personal organizer would keep the buy panel hidden after the space owner connects Stripe
  // (and vice versa).
  const payoutProfileId = hostSpaceOwnerId ?? event.host?.id
  if (isPaidEvent && payoutProfileId) {
    // The payout chain (payoutsLive → getConnectStatus) is sequential within itself,
    // but it's independent of the viewer's hasTicket lookup — run them concurrently.
    const [payoutReady, owns] = await Promise.all([
      (async () => ((await payoutsLive()) ? (await getConnectStatus(payoutProfileId)).ready : false))(),
      myProfileId ? hasTicket(event.id, myProfileId) : Promise.resolve(false),
    ])
    hostPayoutReady = payoutReady
    holdsTicketRow = owns
  }
  // OWNERSHIP vs CONFIRMATION (LIVE-322; the rule of ADR-854 one gate over). `ownsTicket` comes
  // from the viewer's OWN ticket row and nothing else; the `?ticket=success&session_id=` redirect
  // only ever yields `purchaseConfirmed`, which is banner copy. This line used to promote
  // ownsTicket whenever the reconcile returned a priced amount, for ANY reader, signed in or not,
  // and ownsTicket unhides a hidden venue below — so a guest's forwarded receipt link disclosed the
  // address the receipt email withholds on purpose. A signed-in buyer loses nothing: the reconcile
  // above is awaited before hasTicket runs, so their row is already there.
  const { ownsTicket, purchaseConfirmed } = deriveTicketOwnership({
    viewerProfileId: myProfileId,
    holdsTicketRow,
    reconciledCents: ticketedCents,
  })
  const priceLabel = `$${(flatPriceCents / 100).toFixed(2)}`
  // Routed through the shared tier authority rather than re-derived here. The old inline form
  // (`hasTiers && tiers.every((t) => t.soldOut)`) computed exactly this, and it stayed correct —
  // but the JSON-LD needs the same answer, and two expressions of one predicate is how the page
  // and its structured data drifted into contradicting each other in the first place.
  const allTiersSoldOut = ticketsSoldOut(tierRows)
  // Checkout is live for this event only when the platform switch is on AND the event
  // is priced. While ticketing is off (lib/events/ticketing) a priced event keeps its
  // price header but behaves like a free event everywhere else: RSVP stays open and
  // no buy/closed/sold-out states render.
  const ticketingActive = TICKETING_ENABLED && isPaidEvent
  // JOIN MODE (ADR-826): ONE join function per event, never both. 'rsvp' = first come first
  // served (the answer switch for everyone; prices render as information); 'tickets' = buying is
  // attending (the ticket cascade, no answer switch); 'auto' keeps the pre-existing derivation.
  const joinMode = extra?.join_mode ?? 'auto'
  const ticketsMode = ticketingActive && joinMode !== 'rsvp'

  // Host sales + refunds (EVENTS-SYSTEM §7). The host (anyone who can manage this
  // event) sees the succeeded tickets and can refund them. RLS lets the host read
  // tickets for their events, but we keep the admin client for the buyer join.
  type SoldTicketRow = {
    id: string
    amount_cents: number
    qty: number
    status: string
    buyer: { display_name: string | null; handle: string | null } | null
    guest_email: string | null
  }
  let soldTickets: SoldTicketRow[] = []
  if (canManage && isPaidEvent) {
    // guest_email rides beside the buyer join (LIVE-319): a signed-out buyer has no profile to join,
    // and the address is the only handle the host has on them for a refund or a door check.
    const { data: rawSold } = await (admin)
      .from('event_tickets')
      .select('id, amount_cents, qty, status, guest_email, buyer:profiles!buyer_profile_id ( display_name, handle )')
      .eq('event_id', event.id)
      .eq('status', 'succeeded')
      .order('succeeded_at', { ascending: false })
    soldTickets = (rawSold ?? []) as unknown as SoldTicketRow[]
  }

  // Total tickets sold — folded onto the RSVP ticket card, replacing the retired rail Pricing/Sales
  // boxes. Tiers carry a public `sold` count (the same column that drives spotsLeft/sold-out), so
  // every viewer sees a real tally; a flat-price event falls back to the host-visible ticket rows.
  const ticketsSold = hasTiers
    ? tierRows.reduce((sum, t) => sum + Math.max(0, t.sold ?? 0), 0)
    : soldTickets.length

  // Resolve the event's real instant through its own zone — never compare the raw
  // wall-clock to now (that flipped a 7pm PT event "past" at noon, hiding RSVP and
  // unlocking check-in ~7h early). isPast = has started; hasEnded = past ends_at.
  const isPast = isEventPast(event.starts_at, null, eventTz)
  // RSVP stays changeable until the event actually ENDS (not merely starts), so a
  // member can still un-RSVP during a live session. Falls back to starts_at when
  // no end time is set.
  const hasEnded = isEventPast(event.starts_at, event.ends_at, eventTz)
  // The listed-for-organizer join box (LIVE-3252) with its Remind me step (LIVE-3546), once the viewer is known.
  const listedJoin = listedJoinFor(!!myProfileId)
  // The host's CHECK-IN switch (events.theme.checkInEnabled, no migration — see
  // lib/events/checkin-enabled.ts). Defaults ON, so every event that exists today is unchanged.
  // Off closes the door everywhere: this page's check-in branches, the movable `event-checkin`
  // block, and the `checkInEvent` action itself.
  const checkInEnabled = readEventCheckInEnabled(extra?.theme)
  // The host's BOOKING WINDOW (events.details.rsvpWindow — lib/events/rsvp-window.ts). It was
  // written by event settings and printed by the when/where card, and gated nothing at all: a host
  // who closed RSVPs a week early kept taking them. 'open' for every event without a window, which
  // is nearly all of them. The server actions enforce the same rule, so this hides a control that
  // would refuse rather than hiding a control that would work.
  const rsvpWindow = rsvpWindowStateFromDetails(extra?.details, eventTz)
  const rsvpWindowOpen = rsvpWindow === 'open'
  const rsvpWindowLine = rsvpWindowNote(rsvpWindow)
  // The CHECK-IN window (lib/events/checkin-window.ts): open from the start, shut four hours past
  // the end. There used to be no upper bound at all, so every event a member had ever said yes to
  // stayed checkable, and checking in to one that ended in March still paid Zaps (ADR-1175).
  const checkInWindow = checkInEnabled && checkInWindowOpen(event.starts_at, event.ends_at, eventTz)
  // THE GUEST DOOR'S GRACE (PROG-GD4). capture_guest_rsvp (20270345004300) takes a guest seat until
  // four hours past the end, the check-in door's own window, so a guest who scans the printed QR in
  // the room can say they are there and the host can mark the seat attended from the roster. Read
  // WITHOUT the host's check-in switch: that switch gates Zaps, not whether the roster may grow.
  const guestDoorGrace = checkInWindowOpen(event.starts_at, event.ends_at, eventTz)
  // Arrived from the printed QR while signed out (app/q/[slug]/route.ts sends `?door=guest`): the
  // guest form IS the door, so the sign-in note that used to stand beside it steps aside.
  const fromGuestDoor = sp.door === 'guest'

  // For a recurring anchor whose start has passed, compute the next upcoming date so the
  // page surfaces "Next: ..." instead of looking like a one-off that already happened
  // (pure helper, lib/events/recurrence). Null when not recurring or the series has ended.
  // (The series-date rail moved into the social wave below — see `seriesRailDates` there. It
  // depends only on the event's own recurrence columns, which have been in hand since the first
  // read, so it had no reason to hold the page open on its own.)

  const nextRecurrence =
    event.recurrence_type !== 'none' && isPast
      ? nextOccurrence(
          {
            startsAt: event.starts_at,
            recurrenceType: event.recurrence_type,
            recurrenceUntil: event.recurrence_until,
            recurrenceRule: event.recurrence_rule,
          },
          new Date(),
        )
      : null

  // A request the host has not answered is stored as `going` + pending. It is not a seat (LIVE-4707).
  const isRequested = isPendingApproval({ status: myRsvpStatus, approval_status: myApprovalStatus })
  const isGoing = myRsvpStatus === 'going' && !isRequested
  const isWaitlisted = myRsvpStatus === 'waitlist'

  // "Filling up" only when GENUINELY near-full: real capacity, seats remain, and
  // ≤20% of capacity is left (EVENTS-SYSTEM §4, Law 1 — care, never manufactured
  // urgency). Min 1 so a tiny capacity still qualifies on its last seat.
  const nearFull =
    capacityInfo.capacity != null &&
    capacityInfo.spotsLeft != null &&
    capacityInfo.spotsLeft > 0 &&
    capacityInfo.spotsLeft <= Math.max(1, Math.ceil(capacityInfo.capacity * 0.2))

  // Calendar links (built once; reused by the AddToCalendar control).
  const icsHref = `/events/${event.slug}/event.ics`
  const googleUrl = buildGoogleCalendarUrl({
    title: event.title,
    startsAt: event.starts_at,
    endsAt: event.ends_at,
    description: event.description,
    location: event.location,
    timeZone: eventTz,
  })

  // ── Post-event social loop (slice B-2, EVENTS-SYSTEM §2.5) ──────────────────
  // The check-in lookup, cohosts, the activity feed, the host's Event Dispatches,
  // and the recap album are all independent of each other (each keyed only on
  // event.id / myProfileId) — resolve them in one concurrent batch.
  type RawActivityPost = {
    id: string
    body: string | null
    image_url: string | null
    created_at: string
    // 'rsvp' = a system "<Name> RSVP'd" entry; anything else = a guest comment.
    kind: string | null
    author: { id: string; display_name: string; handle: string; avatar_url: string | null } | null
  }
  // Host Event Dispatches (ADR-255) — page updates the host posted. They render in
  // the same activity stream with an event badge.
  type RawDispatch = {
    id: string
    title: string | null
    body: string
    created_at: string
    author: { id: string; display_name: string; handle: string; avatar_url: string | null } | null
  }
  type RawMedia = { id: string; image_url: string; caption: string | null; profile_id: string }

  // event_posts (incl. `kind`) is in the generated types now — typed read; the cast
  // only reshapes the joined author embed onto RawActivityPost.
  const loadActivityPosts = async (): Promise<{ data: RawActivityPost[] }> => {
    const res = await admin
      .from('event_posts')
      .select('id, body, image_url, created_at, kind, author:profiles!profile_id ( id, display_name, handle, avatar_url )')
      .eq('event_id', event.id)
      .order('created_at', { ascending: false })
      .limit(100)
    return { data: (res.data ?? []) as unknown as RawActivityPost[] }
  }

  // Practice check-in availability + whether the viewer already checked in.
  //
  // A TICKET IS A SEAT (LIVE-317). `claim_guest_tickets()` sets `buyer_profile_id` and mints no
  // RSVP row, and a member who pays on a tickets-mode event has no RSVP row either, so reading
  // `isGoing` alone shut the door on everyone who had actually bought their way in. A succeeded
  // ticket admits in the same window a going RSVP does; `checkInEvent` applies the same rule
  // server-side, so the surface and the action agree.
  const canCheckIn = !!myProfileId && (isGoing || ownsTicket) && checkInWindow && !event.is_cancelled

  const [
    ciRes,
    cohostsRaw,
    cohostInvitesRaw,
    myCohostInvite,
    collaboratorSpaces,
    { data: rawActivity },
    { data: rawDispatches },
    rawMediaRes,
    seriesRailDates,
    hostAskSpaces,
  ] =
    await Promise.all([
      canCheckIn && myProfileId
        ? admin
            .from('engagement_events')
            .select('id')
            .eq('idempotency_key', `event_checkin:${event.id}:${myProfileId}`)
            .maybeSingle()
        : Promise.resolve(null),
      listCohosts(event.id),
      // Pending cohost invites — only the host needs them (their manager lists them).
      isHost ? listCohostInvites(event.id) : Promise.resolve([]),
      // The viewer's own pending invite, if any — drives the Accept/Decline banner.
      myProfileId ? getMyCohostInvite(event.id, myProfileId) : Promise.resolve(null),
      // COLLABORATORS (ADR-834): Spaces co-hosting via an ACCEPTED share (EC3) — public credit under
      // the Host box + the "with …" mention on the hosted-by line. Accepted-only by contract.
      listCollaboratorSpacesForEvent(event.id),
      loadActivityPosts(),
      admin
        .from('event_dispatches')
        .select('id, title, body, created_at, author:profiles!author_id ( id, display_name, handle, avatar_url )')
        .eq('event_id', event.id)
        .order('created_at', { ascending: false })
        .limit(50),
      // Recap album only matters once the event is over.
      hasEnded
        ? (admin)
            .from('event_media')
            .select('id, image_url, caption, profile_id')
            .eq('event_id', event.id)
            .order('created_at', { ascending: false })
            .limit(200)
        : Promise.resolve(null),
      // The next real dates of this series, for the date rail under the header (ADR-897). Every
      // occurrence keeps its own live page; the rail is how a member reaches the dates the browse
      // index no longer lists separately. Fail-safe: [] on any error, and the rail renders nothing.
      //
      // How many dates it offers is the operator knob (/admin/events > Repeating events), read HERE
      // and passed in rather than resolved inside loadSeriesDates: the surface owns the number, so
      // it is read once per page and the fetch helper stays a helper. Zero configuration is
      // DEFAULT_RAIL_DATES = 5, which is also what a failed settings read returns. The settings
      // read still sizes the query, so the pair stays sequential WITH RESPECT TO EACH OTHER — but
      // inside this wave, not in front of it, and getSeriesDisplayConfig is React-cache()d and
      // already resolved by generateMetadata, so in practice only loadSeriesDates costs a trip.
      (async () => {
        const { railDates } = await getSeriesDisplayConfig()
        return loadSeriesDates({
          eventId: event.id,
          parentEventId: event.parent_event_id,
          recurrenceType: event.recurrence_type,
          limit: railDates,
        })
      })(),
      // The SPACE side of the ADR-911 host handshake: the Spaces this viewer could ask to host
      // from. Resolved only for a signed-in viewer who does NOT manage the event — a manager has
      // the rail's "Hand hosting to another Space" control (event-host-offer-field), and offering
      // both would put the two sides of one handshake in one pair of hands. The loader mirrors
      // `requestEventHost`'s own gate (runs the Space, active Business / Non Profit, not already
      // the host, no money block, nothing pending), so the CTA below never offers an ask the
      // action would refuse. Both gate inputs (`myProfileId`, `canManage`) were resolved well
      // above this wave, and the loader needs nothing else — so it rides here instead of holding
      // the page open on its own just before the return.
      myProfileId && !canManage
        ? listSpacesThatCanAskToHost(event.id)
        : Promise.resolve([] as HostAskSpace[]),
    ])

  const alreadyCheckedIn = !!ciRes?.data

  const cohosts = cohostsRaw as CohostView[]
  const cohostInvites = cohostInvitesRaw as CohostView[]
  const isCohost = myProfileId != null && cohosts.some((c) => c.profileId === myProfileId)
  // An accepted cohost runs the door and has no Manage page, so their link to the scanner is here.
  const cohostDoor = showCohostDoorLink({ isCohost, canManage, isCancelled: event.is_cancelled })

  // The minimal "with …" mention for the hosted-by line: up to two Collaborator names, then a count.
  // The full featured credit (logo cards) is the Collaborators box in the host column.
  const collaboratorNames =
    collaboratorSpaces.length === 0
      ? null
      : collaboratorSpaces.length <= 2
        ? collaboratorSpaces.map((s) => s.name).join(' and ')
        : `${collaboratorSpaces[0].name}, ${collaboratorSpaces[1].name} and ${collaboratorSpaces.length - 2} more`
  // Who may add a comment / photo: ANY signed-in member (the old RSVP-holder
  // requirement was dropped so the event wall reads as open conversation; the
  // server action createEventPost applies the same gate). Dispatches stay
  // host/cohost-only below.
  const canContribute = !!myProfileId
  const canDispatch = isHost || isCohost
  // Report (LIVE-2389): any signed-in member except the people running the event (its host, a
  // cohost, a manager). The same dialog and action the post menu opens, beside Share.
  const canReportEvent = !!myProfileId && !isHost && !isCohost && !canManage

  const commentPosts: ActivityPost[] = ((rawActivity ?? []) as unknown as RawActivityPost[]).map((p) => ({
    id: p.id,
    body: p.body ?? '',
    imageUrl: p.image_url,
    createdAt: p.created_at,
    kind: p.kind === 'rsvp' ? 'rsvp' : 'comment',
    author: p.author
      ? { id: p.author.id, displayName: p.author.display_name, handle: p.author.handle, avatarUrl: p.author.avatar_url }
      : null,
  }))
  const dispatchPosts: ActivityPost[] = ((rawDispatches ?? []) as unknown as RawDispatch[]).map((d) => ({
    id: `dispatch:${d.id}`,
    body: d.body,
    title: d.title,
    isDispatch: true,
    imageUrl: null,
    createdAt: d.created_at,
    author: d.author
      ? { id: d.author.id, displayName: d.author.display_name, handle: d.author.handle, avatarUrl: d.author.avatar_url }
      : null,
  }))
  // The viewer's OWN RSVP note (their kind='rsvp' activity entry): the note box starts
  // COLLAPSED ("Shared with the group") when one already exists, instead of re-offering the
  // composer on every load; Edit reopens it prefilled.
  const myRsvpNote =
    (myProfileId &&
      commentPosts.find((p) => p.kind === 'rsvp' && p.author?.id === myProfileId)?.body?.trim()) ||
    ''

  // Merge comments + Dispatches into one newest-first stream.
  const activityPosts: ActivityPost[] = [...dispatchPosts, ...commentPosts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  // Recap album only matters once the event is over (query ran in the batch above).
  const recapPhotos: RecapPhoto[] = ((rawMediaRes?.data ?? []) as unknown as RawMedia[]).map((m) => ({
    id: m.id,
    imageUrl: m.image_url,
    caption: m.caption,
    profileId: m.profile_id,
  }))

  // Warm-proof faces (shared by the reward strip + fact panel).
  // Members only: a face needs an avatar and a profile to link to. The pile therefore shows fewer
  // faces than `going` counts when guests are present, which is correct — WarmProof already renders
  // a count alongside the pile, so the room still reads as full.
  const faces = goingMembers.map(({ profile }) => ({
    id: profile.id,
    displayName: profile.display_name,
    avatarUrl: profile.avatar_url,
  }))
  // Guest roster for the fact panel — Crew see names; others see a count.
  const factGuests: FactGuest[] = goingMembers.map(({ profile }) => ({
    id: profile.id,
    displayName: profile.display_name,
    avatarUrl: profile.avatar_url,
    handle: profile.handle,
  }))

  // HIDDEN ADDRESS (ADR-825): when the host hides the address, the exact venue (venue name,
  // street, postal, precise pin, maps link, and the free-text location line, which often carries
  // the street) renders only for a REGISTERED viewer — a going/waitlist RSVP or a ticket — or a
  // manager. Everyone else gets city-level location plus an honest share-after-RSVP note.
  // 🔴 A PENDING REQUEST IS NOT REGISTRATION. This read was `myRsvpStatus === 'going' || ... ` and
  // ignored `myApprovalStatus`, resolved 500 lines above — so on an approval-gated event, tapping
  // "Request to join" disclosed the hidden venue instantly, before the host decided, and a decline
  // could not take it back. The rule now lives in lib/events/admission.ts beside the four query-layer
  // readers that already applied it (capacity, connectors, going-counts).
  const viewerRegistered = isAdmitted({ status: myRsvpStatus, approval_status: myApprovalStatus }) || ownsTicket
  const addressHidden = extra?.hide_address === true && !canManage && !viewerRegistered
  const canViewOnlineJoinLink = canAccessEventOnlineLink(
    { status: myRsvpStatus, approval_status: myApprovalStatus },
    ownsTicket,
    canManage,
  )
  // Keep the private URL out of the request-local event context for viewers who have not been
  // admitted or ticketed. Managers retain access so they can host the event.
  const visibleOnlineUrl = canViewOnlineJoinLink ? onlineUrl : null

  // Exact-venue point (§5): the event's OWN geog, shown as a precise mini-map. Only
  // for a PUBLISHED, in-person event that actually has a geocoded point — drafts and
  // online events never get it, and without a point we render nothing (no regression).
  // `geog` comes back from PostgREST as an EWKB hex STRING (not GeoJSON), so it must be
  // decoded — `pointFromGeog` handles both forms. This is why the map was never showing.
  const isPublished = (extra?.status ?? 'published') === 'published'
  const venuePoint: { lat: number; lng: number } | null =
    !isOnline && isPublished && !addressHidden ? pointFromGeog(extra?.geog) : null

  // Mini-map pin (city-level circle area). Only in-person events with a circle that
  // has public coordinates get a map.
  const mapPin: EventMapPin | null =
    !isOnline && circleCoords
      ? {
          id: event.id,
          slug: event.slug,
          title: event.title,
          whenLabel: `${formatFull(event.starts_at)} at ${formatTime(event.starts_at)} ${zoneAbbrev(event.starts_at, eventTz)}`.trim(),
          cityLabel: scopeName,
          lat: circleCoords.lat,
          lng: circleCoords.lng,
        }
      : null

  const whenLine = `${formatFull(event.starts_at)} at ${formatTime(event.starts_at)}${
    event.ends_at ? ` to ${formatTime(event.ends_at)}` : ''
  } ${zoneAbbrev(event.starts_at, eventTz)}`.trim()

  // TELL YOUR PEOPLE (EMAIL-144, screen S3): for whoever runs the hosting Space, one sheet to email the Space's
  // list (consent-filtered, scheduled for a good morning), post on its page and copy the link. Behind its switch.
  const tellPeople =
    envFlag('SPACE_TELL_PEOPLE_ENABLED') &&
    canManage &&
    !!extra?.host_space_id &&
    spaceHost?.id === extra.host_space_id &&
    !event.is_cancelled &&
    !!eventStartInstant &&
    eventStartInstant.getTime() > salesNow.getTime()
      ? await (await import('@/lib/spaces/tell-people')).loadTellPeople({
          spaceId: extra.host_space_id,
          eventId: event.id,
          title: event.title,
          when: whenLine,
          place: isOnline ? null : (extra?.venue_name ?? event.location ?? null),
          url: `${SITE_URL}/events/${event.slug}`,
          startsAt: eventStartInstant,
          eventTimeZone: eventTz,
        })
      : null

  // Maps deep link for the venue: the structured address when the host entered one,
  // else the free-text location line. One https URL opens native Maps on a phone and
  // the map site on desktop. Null for online events or when there is no address.
  const mapsHref = isOnline || addressHidden
    ? null
    : mapsSearchUrl(
        eventMapsQuery({
          venueName: extra?.venue_name,
          street: extra?.street,
          city: extra?.city,
          region: extra?.region,
          postalCode: extra?.postal_code,
          location: event.location,
        }),
      )

  // Header location line — the VENUE name first, then the street/city/region address (Event page
// overhaul, items 1 + 4). Composed from the same structured fields the location picker saves
// (venue_name / street / city / region), so the header stays in sync with the pin the moment the
// picker writes them. Falls back to the free-text `location` line when no structured address is set.
  const venueName = extra?.venue_name?.trim() || null
  const addressLine = [extra?.street, extra?.city, extra?.region]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ')
  // Hidden address (ADR-825): city-level only — no venue name, no street, no free-text line.
  const cityLine = [extra?.city, extra?.region].map((p) => p?.trim()).filter(Boolean).join(', ')
  const headerLocation = addressHidden
    ? cityLine || null
    : venueName && addressLine
      ? `${venueName} · ${addressLine}`
      : venueName || addressLine || (event.location?.trim() || null)

  const mode = MODE_CHIP[attendanceMode]

  // UNIFIED RSVP BOX (ADR-826): ONE dynamic card, ONE join function. TICKETS mode carries the
  // checkout cascade (your ticket is your answer; a members-only tier prices the member rate).
  // RSVP mode is first come, first served: the answer switch for everyone, with any pricing
  // rendered as information (paid at the door / included with membership), never a buy button.
  // The who's-coming pile grows in place in both modes. Guests change their answer any time.
  const memberUnlocks = (t: (typeof tiers)[number]) =>
    !!viewerIsSpaceMember && (t.spaceTierId == null || t.spaceTierId === viewerSpaceTierId)
  // The price row that APPLIES to this viewer (RSVP-mode info list): their included member
  // tier when their membership covers one, else the general rate.
  const appliedTierId =
    tiers.find((t) => t.spaceMembersOnly && memberUnlocks(t))?.id ??
    tiers.find((t) => !t.spaceMembersOnly)?.id ??
    null

  // RSVP + PAYMENT FLOW inputs (ADR-826): the selectable rates, the membership fold context,
  // and whether checkout can actually charge. Drives the progressive flow on a live RSVP-mode
  // priced event; past events keep the static informational list.
  const flowRates: FlowRate[] = tiers.map((t) => ({
    id: t.id,
    name: t.name,
    // A rate outside its window (ADR-1373) keeps its row and trades its price for the date it
    // opens, so a guest can see that a public rate is coming rather than finding nothing.
    priceLabel: t.notYetOnSale
      ? t.opensOnLabel
        ? `Opens to ${t.spaceMembersOnly ? 'members' : 'guests'} on ${t.opensOnLabel}`
        : 'Not on sale yet'
      : t.salesClosed
        ? 'Sales closed'
        : t.spaceMembersOnly
          ? memberUnlocks(t)
            ? 'Included'
            : t.membershipPriceLabel ?? 'Members'
          : t.pricingMode === 'fixed'
            ? `$${((t.priceCents ?? 0) / 100).toFixed(2)}`
            : t.pricingMode === 'free'
              ? 'Free'
              : 'Pay what you can',
    kind: t.spaceMembersOnly ? ('membership' as const) : ('general' as const),
    ticketTypeId: t.id,
    covered: t.spaceMembersOnly ? memberUnlocks(t) : t.pricingMode === 'free',
    tag: t.spaceMembersOnly ? (memberUnlocks(t) ? ('member' as const) : ('membership' as const)) : null,
    offSale: t.notYetOnSale || t.salesClosed,
  }))

  // ONE MEMBERSHIP LINE, NAMED AFTER THE SPACE (owner spec 2026-09-16).
  //
  // A host who wires a members ticket per membership tier turns this list into a price list for
  // the membership: MELD had SIX members-only rows (three tiers, each with an annual twin) above a
  // single $22 day pass, so the question "what does it cost to come on Wednesday" was answered by
  // six numbers, none of which was the answer. The owner's instruction is to stop pricing the
  // membership here and say what the membership DOES: "Royal Temple — Included".
  //
  // 🔴 IT IS ONE ROW WHETHER OR NOT THE VIEWER IS A MEMBER, and the chip carries the difference:
  // `member` (warm check) when their membership already covers the event, `membership` (green
  // lock) when it does not. Two rows would put the same sentence on screen twice, and the price
  // the collapsed row no longer shows is one tap away in the dialog it opens, where it sits beside
  // what the tier actually includes. The tier's own name is not lost either -- it is the heading of
  // the card the dialog opens on.
  //
  // The row stays selectable unless EVERY membership rate is off sale; one closed tier does not
  // close the door when another is open.
  const membershipRates = flowRates.filter((r) => r.kind === 'membership')
  const collapsedRates: FlowRate[] =
    spaceHost && membershipRates.length > 0
      ? [
          ...flowRates.filter((r) => r.kind === 'general'),
          {
            id: `membership:${eventSpaceId ?? spaceHost.slug}`,
            name: spaceHost.name,
            priceLabel: 'Included',
            kind: 'membership' as const,
            // Nothing to buy per event on this row: joining is what it does, and that happens in
            // the dialog. A null ticket type keeps `startTicket` from ever being handed it.
            ticketTypeId: null,
            covered: membershipRates.some((r) => r.covered),
            tag: membershipRates.some((r) => r.covered) ? ('member' as const) : ('membership' as const),
            offSale: membershipRates.every((r) => r.offSale),
          },
        ]
      : flowRates

  const gatedNamedTierId = tiers.find((t) => t.spaceMembersOnly)?.spaceTierId ?? null
  const membershipFold =
    spaceHost && eventSpaceId && hostMembershipTiers.length > 0
      ? {
          spaceId: eventSpaceId,
          spaceName: spaceHost.name,
          tiers: gatedNamedTierId
            ? hostMembershipTiers.filter((mt) => mt.id === gatedNamedTierId)
            : hostMembershipTiers,
          includedEvent: { slug: event.slug, title: event.title },
          billingOn: membershipBillingOn,
        }
      : null
  const paymentsReady = TICKETING_ENABLED && hostPayoutReady

  // The Join column's primary action — reused in the aside AND the mobile sheet.
  const joinActions = (
    /* ONE PROVIDER OVER BOTH DOORS (owner report 2026-09-16). The ticket cascade and the answer
       switch below are two client islands; this is what lets the switch open the checkout without
       either importing the other. It wraps the whole box rather than one branch because which
       branch renders is decided several ternaries down. A free event mounts it and no door ever
       registers, which is exactly the null case the context is built to survive. */
    <JoinIntentProvider>
    {/* Under Frequency the header's primary action jumps here (SCAN-903). DAWN keeps no id. */}
    <div className="space-y-4" id={FQ_EVENT_JOIN_ID}>
      <div className="space-y-4 rounded-card border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <Ticket className="h-4 w-4 text-primary" aria-hidden />
          {/* NAME WHAT IS IN THE BOX. In tickets mode the ticket IS the answer and the RSVP switch
              deliberately does not render (ADR-826's join-model addendum), so heading this "RSVP"
              described a control that was not there. The price moved to the button with the verb
              (`Get tickets - $44`), so printing it again two lines above is the same number
              twice. */}
          <span className="text-body-sm font-bold text-text">{ticketsMode ? 'Tickets' : 'RSVP'}</span>
          {!ticketsMode && isPaidEvent && !hasTiers && (
            <span className="text-body-sm font-medium text-muted">· {priceLabel} ticket</span>
          )}
        </div>

        {/* The door's answer (LIVE-157). Sits at the top of the RSVP box, directly above whichever
            control this viewer gets, because the sentence is only useful next to the thing they
            can do about it. Rendered for every branch (member, guest, tickets mode) since the
            scanner could be any of them, and self-hiding when there is no `?door=` to explain. */}
        {doorNote && (
          <p role="status" className="rounded-card bg-warning-bg px-3 py-2 text-body-sm text-warning">
            {doorNote}
          </p>
        )}

        {/* SHOW MY TICKET (LIVE-4170): the QR the host scans at the door. Only for someone with a seat: the
            door turns a waitlisted pass away, so offering one there promised a place (LIVE-4706). */}
        {myProfileId && viewerRegistered && (myRsvpStatus !== 'waitlist' || ownsTicket) && !hasEnded && !event.is_cancelled && (
          <Link
            href={`/events/${event.slug}/ticket`}
            className="inline-flex items-center gap-2 text-body-sm font-bold text-primary-strong hover:underline"
          >
            <Ticket className="h-4 w-4" aria-hidden /> Show my ticket
          </Link>
        )}

        {/* The when-line + calendar links moved OUT of this box into the Event Details card
            (the `event-when-where` module) — owner spec. Only the online join link stays here:
            it's the action a remote guest needs at RSVP time (the venue line + map stay in the
            event-location block). */}
        {isOnline && (
          <p className="flex items-start gap-2 text-body-sm text-text">
            <Video className="mt-0.5 h-4 w-4 shrink-0 text-subtle" />
            {safeHttpUrl(visibleOnlineUrl) ? (
              <a
                href={visibleOnlineUrl ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-primary-strong hover:underline"
              >
                Join link
              </a>
            ) : (
              <span className="text-muted">Online. Link shows once you RSVP.</span>
            )}
          </p>
        )}

        {/* RSVP + PAYMENT FLOW (live RSVP-mode priced event): the progressive experience —
            pick a rate, answer, and the payment area slides open under Going when the rate
            costs something. Maybe funnels to follow-up; Can't go just files. */}
        {!ticketsMode && isPaidEvent && hasTiers && !isPast && !event.is_cancelled && (
          <RsvpPaymentFlow
            eventId={event.id}
            slug={event.slug}
            rates={collapsedRates}
            /* THE PLANS SURFACE ITSELF, in the dialog the collapsed membership row opens (owner
               spec 2026-09-16). `MembershipJoin` is the same server component the Space's plans
               tab renders, so the dialog shows the real tiers, the cadence toggle, the included
               events and the spots-left lines, and a viewer who is already a member sees their
               membership rather than an offer -- none of which this page has to know about. */
            membershipDialog={
              spaceHost && eventSpaceId ? (
                <MembershipJoin
                  spaceId={eventSpaceId}
                  slug={spaceHost.slug}
                  ownerProfileId={hostSpaceOwnerId}
                />
              ) : null
            }
            status={myRsvpStatus as 'going' | 'maybe' | 'waitlist' | 'not_going' | null}
            plusOnes={myPlusOnes}
            isFull={capacityInfo.isFull}
            needsApproval={extra?.rsvp_requires_approval === true}
            initialNote={myRsvpNote}
            membership={membershipFold}
            paymentsReady={paymentsReady}
            signedIn={!!myProfileId}
            signInHref={`/sign-in?next=/events/${event.slug}`}
            guestTiers={tiers}
            mode="rsvp"
            rsvpWindowOpen={rsvpWindowOpen}
            rsvpWindowLine={rsvpWindowLine ?? undefined}
          />
        )}

        {/* Past RSVP-mode priced event: the rates as plain INFORMATION. */}
        {!ticketsMode && isPaidEvent && hasTiers && isPast && (
          <div className="space-y-2">
            {tiers.map((t) => {
              // A membership row a non-member can act on: selecting the package folds the full
              // checkout experience open right here in the column (ADR-826, owner spec).
              const unlocking = t.spaceTierId
                ? hostMembershipTiers.filter((mt) => mt.id === t.spaceTierId)
                : hostMembershipTiers
              if (
                t.spaceMembersOnly &&
                !memberUnlocks(t) &&
                eventSpaceId &&
                spaceHost &&
                unlocking.length > 0
              ) {
                return (
                  <MembershipCheckoutFold
                    key={t.id}
                    rowName={t.name}
                    priceLabel={t.membershipPriceLabel ?? 'Members'}
                    spaceId={eventSpaceId}
                    spaceName={spaceHost.name}
                    tiers={unlocking}
                    includedEvent={{ slug: event.slug, title: event.title }}
                    billingOn={membershipBillingOn}
                    signedIn={!!myProfileId}
                    signInHref={`/sign-in?next=/events/${event.slug}`}
                  />
                )
              }
              return (
              <div
                key={t.id}
                className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                  t.id === appliedTierId ? 'border-primary bg-primary-bg/40' : 'border-border'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-semibold text-text">{t.name}</p>
                  {t.spaceMembersOnly && (
                    <div className="mt-1">
                      {memberUnlocks(t) ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-primary-bg px-1.5 py-0.5 text-2xs font-medium text-primary-strong">
                          <Check className="h-2.5 w-2.5" /> Member
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-success-bg px-1.5 py-0.5 text-2xs font-medium text-success">
                          Membership
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <span className="shrink-0 text-body-sm font-semibold text-text">
                  {t.spaceMembersOnly
                    ? memberUnlocks(t)
                      ? 'Included'
                      : t.membershipPriceLabel ?? 'Members'
                    : t.pricingMode === 'fixed'
                      ? `$${((t.priceCents ?? 0) / 100).toFixed(2)}`
                      : t.pricingMode === 'free'
                        ? 'Free'
                        : 'Pay what you can'}
                </span>
              </div>
              )
            })}
          </div>
        )}

        {/* TICKETS mode: the full checkout cascade — buying is how you attend. */}
        {ticketsMode && (
          <div>
              {ownsTicket || purchaseConfirmed ? (
                /* Message-grade only: a guest who just paid sees their confirmation here instead
                   of a second buy button. purchaseConfirmed grants nothing else on this page. */
                <p className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-success">
                  <Check className="h-4 w-4" /> Ticket confirmed
                </p>
              ) : hasEnded ? (
                <p className="text-body-sm text-muted">Ticket sales have closed.</p>
              ) : allTiersSoldOut ? (
                <p className="text-body-sm text-muted">Sold out.</p>
              ) : !myProfileId ? (
                /* SIGNED OUT. "Sign in to get your ticket." stood here, which is a wall in front
                   of the one thing this page exists to do: on 14 of 15 upcoming events it was the
                   entire signed-out path. A visitor buys as a guest, and the account is offered
                   afterwards in the ticket email. When there is no payee connected there is still
                   nothing to sell, so that branch keeps its own sentence. */
                hostPayoutReady ? (
                  <GuestTicketForm
                    eventId={event.id}
                    priceLabel={priceLabel}
                    tiers={hasTiers ? tiers : undefined}
                    signInHref={`/sign-in?next=/events/${event.slug}`}
                  />
                ) : (
                  /* THE ONE BUYER SENTENCE (EVT-PRICE-HONESTY). This read "The host hasn't opened
                     ticket sales yet", which is a different sentence from the one the buy path
                     returns AND it attributes the state to the host -- a stranger is never told
                     anything about the host's account, and "hasn't opened" reads as a choice the
                     host made rather than a setup step nobody has finished. TICKETS_NOT_READY is
                     the constant lib/billing/tickets.ts refuses with, so the page and the checkout
                     now say the same words. */
                  <p className="text-body-sm text-muted">{TICKETS_NOT_READY}</p>
                )
              ) : isHost && !hostSpaceOwnerId ? (
                /* PERSONAL event only: the host IS the payee, so "no ticket needed" / "connect
                   YOUR payouts" both address the right person. A SPACE-hosted event's organizer
                   falls through to the buyer chain instead: the payee is the space owner, the
                   organizer may buy a ticket (ADR-819), and the payout prompt would have pointed
                   them at the wrong Stripe account. */
                hostPayoutReady ? (
                  <p className="text-body-sm text-muted">You&rsquo;re hosting. No ticket needed.</p>
                ) : (
                  /* The buy path is gated on the HOST's Stripe Connect account being
                     charges + payouts ready (getConnectStatus.ready). When it isn't, the
                     old copy read "Tickets aren't available for this event yet" to
                     everyone with no way forward.

                     LIVE-233: this was one of four hand-written payout prompts, and like the other
                     three its only action was a LINK to /settings/billing. It is now THE shared
                     prompt (components/billing/payout-setup-prompt), which starts Stripe's hosted
                     onboarding inline on the page the host is already standing on. Same component,
                     same sentence, as memberships, bookings, orders and donations. */
                  <Suspense fallback={null}>
                    <PayoutSetupPrompt
                      payeeProfileId={myProfileId}
                      viewerProfileId={myProfileId}
                      channels={['tickets']}
                    />
                  </Suspense>
                )
              ) : myProfileId === hostSpaceOwnerId ? (
                /* The hosting space's OWNER is the payee — the server's self-purchase guard would
                   refuse their checkout, so say so instead of showing a button that errors.
                   LIVE-233: unless the payout account is the thing missing, in which case saying
                   "no ticket needed" hides the ONE reason nobody else can buy one either. */
                hostPayoutReady ? (
                  <p className="text-body-sm text-muted">Your space is hosting. No ticket needed.</p>
                ) : (
                  <Suspense fallback={null}>
                    <PayoutSetupPrompt
                      payeeProfileId={hostSpaceOwnerId}
                      viewerProfileId={myProfileId}
                      channels={['tickets']}
                    />
                  </Suspense>
                )
              ) : hostPayoutReady ? (
                <TicketButton
                  eventId={event.id}
                  priceLabel={priceLabel}
                  tiers={hasTiers ? tiers : undefined}
                  membershipSpace={
                    spaceHost ? { name: spaceHost.name, slug: spaceHost.slug } : null
                  }
                  viewerIsSpaceMember={viewerIsSpaceMember}
                  viewerSpaceTierId={viewerSpaceTierId}
                  eventSlug={event.slug}
                />
              ) : canManage ? (
                /* PAYMENTS PREVIEW (manager-only): payouts aren't connected, so checkout is off —
                   but the manager sees exactly what buyers will see once it is, instead of a blank.
                   The real TicketButton renders with the CTA disabled; nothing can reach Stripe. */
                <div className="space-y-2">
                  <span className="inline-flex items-center rounded-md bg-surface-elevated px-2 py-0.5 text-2xs font-semibold uppercase tracking-wide text-muted">
                    Payments preview
                  </span>
                  <TicketButton
                    eventId={event.id}
                    priceLabel={priceLabel}
                    tiers={hasTiers ? tiers : undefined}
                    membershipSpace={
                      spaceHost ? { name: spaceHost.name, slug: spaceHost.slug } : null
                    }
                    viewerIsSpaceMember={viewerIsSpaceMember}
                    viewerSpaceTierId={viewerSpaceTierId}
                    eventSlug={event.slug}
                    previewMode
                  />
                  <p className="text-meta text-muted">
                    Only you and your team see this. Buyers see it live once{' '}
                    {spaceHost ? `${spaceHost.name}'s owner connects` : 'you connect'} payouts in
                    Settings → Billing.
                  </p>
                </div>
              ) : (
                /* The payee has not finished payout setup, so there is no one to pay yet. The SAME
                   sentence the buy path refuses with (EVT-PRICE-HONESTY), and it says nothing about
                   whose account is missing: this branch is reached by ordinary signed-in buyers. */
                <p className="text-body-sm text-muted">{TICKETS_NOT_READY}</p>
              )}
          </div>
        )}

        {/* Your answer — RSVP mode only (first come, first served; never Crew-gated; a host
            counts themselves in like anyone else). In TICKETS mode the ticket IS the answer, so
            the switch doesn't render; on a priced RSVP event the FLOW above already carries it.
            Answers change any time. The add-to-calendar buttons moved to the Event Details card
            (the `event-when-where` module), where they're available regardless of RSVP state —
            so the going / ticket-holder branches here carry no calendar row anymore. */}
        {myProfileId && isGoing && isPast && checkInEnabled && (checkInWindow || alreadyCheckedIn) ? (
          /* Event time, going, check-in ON: Check in is the primary action; Cancel RSVP is quiet.
             This branch moved ABOVE the RsvpControls branch when RSVP stopped closing at the start
             (see below) — otherwise the widened RSVP branch would swallow it and check-in would
             never render. When the host has check-in OFF it falls through to the answer switch,
             which is the whole point of the toggle. */
          <div className="flex flex-wrap items-center gap-4">
            {/* THE SECOND CHECK-IN CONTROL IS GONE (ADR-1315). A button and a "Checked In" chip
                stood here, duplicating the header surface for one idempotent action. Two live
                doors for one room is the scatter this change removes, and the header one is above
                the fold on every viewport. What stays is the quiet Cancel RSVP, which has no
                counterpart up there and is the reason this branch still exists. */}
            {!hasEnded && (
              <form action={toggleRSVP.bind(null, event.id)}>
                <button
                  type="submit"
                  className="text-meta text-subtle hover:text-danger underline underline-offset-2 transition-colors"
                >
                  Cancel RSVP
                </button>
              </form>
            )}
          </div>
        ) : !ticketsMode && myProfileId && !hasEnded && !isRequested && !rsvpWindowOpen && !isGoing && !isWaitlisted ? (
          /* The host's booking window is shut and this member holds no seat, so there is nothing to
             change. Say which side of the window we are on rather than rendering a control the
             action would refuse. Anyone who ALREADY answered falls through to the ordinary controls
             below: closing RSVPs stops new answers, it does not lock people in. */
          <p className="text-body-sm text-muted">{rsvpWindowLine}</p>
        ) : ticketsMode && myProfileId && !hasEnded ? (
          /* 🔴 THE ANSWER SWITCH IS ON A TICKETED EVENT NOW (owner report 2026-09-16), reversing
             the half of ADR-826 that said an event has ONE join function. This branch used to be
             `ticketsMode && ownsTicket && !isPast ? null` -- an explicit nothing for a ticket
             holder -- and every branch around it was guarded `!ticketsMode &&`, so on a ticketed
             event NO member ever saw an RSVP control. The owner's ruling: "RSVP buttons should
             always be visible", and a press with no ticket "goes grey and opens the ticket
             payment section".

             It sits ABOVE the RSVP-mode branches because those are all written `!ticketsMode &&`
             and would otherwise fall through to `null` exactly as before.

             A TICKET HOLDER gets the ordinary switch and their Going segment is already lit,
             because the settle path now mints their seat (migration 20270345005100) -- that is
             the same change that stopped this page telling a paying buyer to "Be the first to
             RSVP". They can still answer Maybe or Can't go, which is real information for the
             host and does not touch the ticket they hold.

             ANYONE ELSE gets the intercepted switch, and only while a ticket door is actually
             mounted to intercept INTO -- TicketedRsvpControls reads that from the join-intent
             context and falls back to an ordinary RSVP when there is nothing to buy (sold out,
             sales closed, no payout account). `isFull` is passed for symmetry only: the wrapper
             suppresses the waitlist relabel on a ticketed event, where the seat count that
             matters is the tier's quantity rather than `events.capacity`. */
          <TicketedRsvpControls
            holdsTicket={ownsTicket}
            rsvpWindowOpen={rsvpWindowOpen}
            eventId={event.id}
            slug={event.slug}
            status={myRsvpStatus as 'going' | 'maybe' | 'waitlist' | 'not_going' | null}
            plusOnes={myPlusOnes}
            isFull={capacityInfo.isFull}
            initialNote={myRsvpNote}
            requiresApproval={extra?.rsvp_requires_approval === true}
            approvalStatus={myApprovalStatus}
          />
        ) : !ticketsMode && myProfileId && !hasEnded ? (
          !(isPaidEvent && hasTiers) ? (
            <RsvpControls
              eventId={event.id}
              slug={event.slug}
              status={myRsvpStatus as 'going' | 'maybe' | 'waitlist' | 'not_going' | null}
              plusOnes={myPlusOnes}
              isFull={capacityInfo.isFull}
              initialNote={myRsvpNote}
              // The host's approval gate. RsvpControls has accepted these two props since
              // EVENTS-REWORK A1 and NOTHING has ever passed them, so "Request to join" and the
              // pending state were unreachable UI for the whole life of the feature.
              requiresApproval={extra?.rsvp_requires_approval === true}
              approvalStatus={myApprovalStatus}
            />
          ) : null
        ) : myProfileId && isWaitlisted ? (
          <form action={toggleRSVP.bind(null, event.id)}>
            <Button
              type="submit"
              variant="secondary" size="sm"
            >
              <Clock className="w-4 h-4" />
              On waitlist · tap to leave
            </Button>
          </form>
        ) : !myProfileId && (!hasEnded || guestDoorGrace) && !ticketsMode && !(isPaidEvent && hasTiers) ? (
          /* Signed-out visitor on a FREE RSVP-mode event that has not ended, or has ended within
             the guest door's grace (PROG-GD4): RSVP is for everyone, so offer the one step that
             unlocks it. (A priced RSVP event's flow above carries its own sign-in step;
             tickets-mode events carry theirs in the cascade.) */
          /* One field instead of a detour through /sign-in. Someone who follows a shared link and
             wants to come can say so here; the account is offered afterwards, in the confirmation
             email, once there is a reason to make one. Signing in is still available below for
             anyone who already has an account. */
          <div className="space-y-3">
            {/* The host's booking window gates the guest door too — the SQL behind the form refuses
                outside it (capture_guest_rsvp), so showing the form would be showing a form that
                silently does nothing, which is exactly the failure ADR-1150 found here. */}
            {rsvpWindowOpen ? (
              <GuestRsvpForm slug={event.slug} eventId={event.id} isFull={capacityInfo.isFull} needsApproval={extra?.rsvp_requires_approval === true} />
            ) : (
              <p className="text-body-sm text-muted">{rsvpWindowLine}</p>
            )}
            {/* Once it has STARTED, the check-in door sits BESIDE the RSVP form instead of
                replacing it (ADR-1033 kept, its exclusivity dropped): a guest arriving on a
                shared link mid-event can still say they are coming. Only when the host has
                check-in on, and not for the scanner the QR door just sent to the form (PROG-GD4):
                for them the form is the door, and a note about signing in would be the thing
                standing in front of it. */}
            {isPast && checkInWindow && !fromGuestDoor && <GuestCheckInPrompt slug={event.slug} />}
            <p className="text-meta text-muted">
              Already a member?{' '}
              <Link
                href={`/sign-in?next=/events/${event.slug}`}
                className="font-semibold text-text underline underline-offset-2 hover:text-primary"
              >
                Sign in
              </Link>{' '}
              to RSVP with your account.
            </p>
          </div>
        ) : null}
        {/* The branch that stood here, a signed-out visitor after the event ENDED but inside the
            check-in window (ADR-1033, rescoped) meeting the sign-in door alone, is folded into the
            branch above as of PROG-GD4: the guest door's grace is the check-in window, so that
            visitor now gets the guest form with the sign-in door beside it. */}

        {/* Who's coming — the avatar pile grows in place as guests answer (warm proof, in-box). */}
        <WarmProof
          embedded
          going={goingRsvps.length}
          fromYourCircles={fromYourCircles}
          maybe={maybeCount}
          guests={guestCount}
          faces={faces}
          nearFull={nearFull}
          spotsLeft={capacityInfo.spotsLeft}
        />

        {/* Tickets sold — quiet, factual (tickets mode only). */}
        {ticketsMode && (
          <p className="text-meta text-subtle">
            {ticketsSold > 0 ? `${ticketsSold} sold` : 'No tickets sold yet'}
          </p>
        )}
      </div>
    </div>
    </JoinIntentProvider>
  )

  // Stamp the resolved per-viewer context into the request-scoped holder so EVERY event interior
  // module (components/widgets/events/*) reads it without prop-drilling — then the single
  // <PageModules> renders them in the operator-arranged layout. The whole interior is module-driven
  // now (only the fixed header + the mobile action bar read the locals directly): the Join box,
  // warm proof, and facts that used to be a hardcoded aside are stamped here as `joinActions` /
  // `warmProof` / `facts`, each already gated/computed by the page so the modules render verbatim.
  setEventContext({
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      description: event.description,
      is_cancelled: event.is_cancelled,
    },
    // The host's public profile for the `event-lineup` Host profile box (null → the module self-hides).
    host: event.host
      ? {
          id: event.host.id,
          display_name: event.host.display_name,
          handle: event.host.handle,
          avatar_url: event.host.avatar_url,
        }
      : null,
    // The Space that hosts the event (posted from a Space) → attributed to the Space (null for a personal
    // / circle / standalone event, where the person host above is shown as today).
    spaceHost,
    venueSpace,
    // Spaces co-hosting via an accepted share (ADR-834) — the featured Collaborators credit.
    collaboratorSpaces,
    myProfileId,
    canManage,
    isHost,
    isCohost,
    canDispatch,
    canContribute,
    isPast,
    hasEnded,
    checkInOpen: checkInWindow,
    posterDetails,
    posterCropUrls,
    cohosts,
    cohostInvites,
    isPaidEvent,
    soldTickets,
    activityPosts,
    recapPhotos,
    // The Join box, fully built + gated above; null on a cancelled event so the `event-join`
    // module renders nothing there (the old aside guarded it the same way).
    joinActions: event.is_cancelled ? null : listedForOrganizer ? listedJoin : joinActions,
    joinListed: listedForOrganizer,
    warmProof: {
      going: goingRsvps.length,
      fromYourCircles,
      maybe: maybeCount,
      guests: guestCount,
      faces,
      nearFull,
      spotsLeft: capacityInfo.spotsLeft,
    },
    facts: {
      whenLine,
      isOnline,
      hasOnlineAttendance: attendanceMode !== 'in_person',
      // Hidden address (ADR-825): the free-text location line often carries the street.
      location: addressHidden ? cityLine || null : event.location,
      mapsHref,
      onlineUrl: visibleOnlineUrl,
      mapPin,
      venuePoint,
      going: goingRsvps.length,
      nearFull,
      spotsLeft: capacityInfo.spotsLeft,
      guests: factGuests,
      guestsAreVisible: isCrew,
      viewerSignedIn: !!myProfileId,
      signInHref: `/sign-in?next=/events/${event.slug}`,
    },
    // The Event Details card (the `event-when-where` module): the date/time facts plus the SAME
    // calendar links the RSVP box used to carry (built once above), relocated so the calendar
    // affordance is available regardless of RSVP state.
    schedule: {
      startsAt: event.starts_at,
      endsAt: event.ends_at,
      tzAbbrev: zoneAbbrev(event.starts_at, eventTz),
      recurrenceType: event.recurrence_type,
      recurrenceUntil: event.recurrence_until,
      recurrenceRule: event.recurrence_rule,
      partOfSeries: !!event.parent_event_id,
      nextOccurrenceIso: nextRecurrence ? nextRecurrence.toISOString() : null,
      icsHref,
      googleUrl,
    },
  })

  // Event structured data (schema.org) for SEO + AI answer engines, built from the shared
  // eventSchema helper so the canonical /events/<slug> page emits the same schema as the public
  // page. The exact venue rides along ONLY when the HOST left the address visible (ADR-1743): the
  // event's own `hide_address` flag decides, never this viewer's registration, so a registered
  // member's copy of the page publishes exactly what an anonymous one does.
  // The person host (SCAN-1563): organizer when no Circle names one, and the performer. Same resolver
  // as the public page (lib/events/host-person.ts), so both copies of the schema agree.
  const hostPerson = await hostPersonFromProfile(event.host)
  const eventJsonLd = eventSchema({
    id: event.id,
    host_person: hostPerson,
    organizer_name: extra?.organizer_name ?? null,
    slug: event.slug,
    title: event.title,
    description: event.description,
    starts_at: event.starts_at,
    ends_at: event.ends_at,
    // The event's OWN zone, so the published startDate carries the right offset. `starts_at` is a
    // wall clock kept as UTC parts, so passing it without the zone tells Google the local time is a
    // UTC instant — seven or eight hours early here (SCAN-207). Same convention as every other
    // reader on this page.
    time_zone: event.time_zone,
    city: extra?.city ?? null,
    // The Circle only, never the raw scope id: a public event's scope_id is the shared sentinel
    // region, which is not an organizer and must not be published as one.
    circle_id: circleId,
    circle_name: scopeName,
    price_cents: event.price_cents,
    // A ticketed event prices on its ACTIVE TIERS, not events.price_cents (null for them), so
    // passing only the column published "free" for every tier-priced event. Supplied only when
    // the event actually has tiers: `undefined` keeps the price_cents fallback for untiered
    // events, while an explicit null here correctly means "tiered and genuinely free".
    ...(hasTiers ? { ticket_from_cents: ticketFromPriceCents(tierRows) } : {}),
    attendance_mode: attendanceMode,
    is_cancelled: event.is_cancelled,
    region: extra?.region ?? null,
    // The Offer's own currency, not a hardcoded USD.
    currency: event.currency,
    // SOLD OUT, from the two authorities this page already holds — so the structured data can no
    // longer say InStock while the page renders "Sold out." / the full-capacity waitlist CTA.
    // These are the SAME values those two branches render from: `allTiersSoldOut` is what prints
    // "Sold out." and hides the ticket bar, and `capacityInfo.isFull` is what turns the RSVP CTA
    // into "Join waitlist". Reusing them is the point — the schema cannot disagree with the page
    // unless the page disagrees with itself.
    is_sold_out: capacityInfo.isFull || allTiersSoldOut,
    // NOBODY CAN BE PAID -> NO OFFER (EVT-PRICE-HONESTY). `hostPayoutReady` is the same value that
    // decides whether this page renders a buy control at all, so the rich result and the page can
    // no longer disagree: where the reader is told tickets are not on sale, the schema publishes no
    // price either. Supplied only for a TICKETS-mode event -- in RSVP mode the money is collected
    // at the door (LIVE-314), so the price is a fact about the event rather than an offer we make,
    // and `undefined` there leaves the Offer exactly as it was.
    ...(ticketsMode ? { payouts_ready: hostPayoutReady } : {}),
    hide_address: extra?.hide_address ?? null,
    venue:
      extra && extra.hide_address === false && attendanceMode !== 'online'
        ? (() => {
            const point = pointFromGeog(extra.geog)
            return {
              name: extra.venue_name,
              street: extra.street,
              postal_code: extra.postal_code,
              lat: point?.lat ?? null,
              lng: point?.lng ?? null,
            }
          })()
        : null,
  })

  // (`hostAskSpaces` — the ADR-911 host handshake's Space side — is resolved in the social wave
  // above, under the same `myProfileId && !canManage` gate. See the comment there.)

  // THE FREQUENCY BODY (ADR-1737 switch, templates/members/Event.html). Same reads, same gates, same
  // join box: only the placement changes. Build-time constant, so the DAWN return below is untouched.
  //
  // OFF (owner, 2026-10-14): "very similar layout to the original in the repo". Under Frequency the
  // event page keeps the original EventDetailTemplate layout below, styled by the Frequency primitives
  // and app/themes/frequency/event-detail.css, instead of the Event.html kit anatomy. The kit body is
  // kept, switched off, so the decision can be reversed in one line.
  // A host Space's website theme never styles this member page (Daniel, 2026-10-27).
  const themed = (page: ReactNode) => page

  if (FQ_EVENT_KIT_LAYOUT) {
    const cadenceLine =
      event.recurrence_type !== 'none' || event.parent_event_id
        ? [
            recurrenceLineFor(event) ?? 'Part of a recurring series',
            nextRecurrence
              ? `Next: ${formatDateWeekday(nextRecurrence, 'UTC')}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : null
    return themed(
      <FqEventBody
        structuredData={
          <JsonLd
            data={[
              eventJsonLd,
              breadcrumbSchema([
                { name: 'Events', path: '/events' },
                { name: event.title, path: `/events/${event.slug}` },
              ]),
            ]}
          />
        }
        notices={
          <>
            {event.is_cancelled && (
              <div className="panel" role="status">
                <span className="t1">This event has been cancelled.</span>
              </div>
            )}
            {ticketedCents !== null && (
              <div className="panel" role="status">
                <span className="t1">
                  You&rsquo;re in. ${(ticketedCents / 100).toFixed(2)} ticket confirmed. See you there.
                </span>
              </div>
            )}
            {myCohostInvite && !isHost && (
              <CohostInviteBanner eventId={event.id} slug={event.slug} eventTitle={event.title} />
            )}
          </>
        }
        bodyLead={
          claimed === '1' && isHost ? (
            <div className="soft row wrap" role="status">
              <span className="grow stack">
                <span className="h3">It is yours. Now let&rsquo;s fill it.</span>
                <span className="t2">
                  You are the host now, so you can edit anything on this page. Your event is live where people
                  nearby look for things to do. Book a free 15-minute walkthrough and we will help you set up the rest.
                </span>
              </span>
              <a className="btn pa lg" href={CREATOR_CALL_URL}>
                {CREATOR_CALL_LABEL}
              </a>
            </div>
          ) : claimViaToken && extra?.claim_token && claim === extra.claim_token ? (
            // Rendered above the hero card and its join box, so on a phone Claim is the first action.
            <div className="soft row wrap">
              <span className="grow stack">
                <span className="h3">{privateDraftView ? 'Your private draft' : 'Is this your event?'}</span>
                <span className="t2">{privateDraftView ? PRIVATE_DRAFT_TEXT : LISTED_BANNER_TEXT}</span>
                <PrivateDraftPhotos urls={privateDraftPhotos} />
                <ListingAnswerButtons token={extra.claim_token}
                  showKeep={!privateDraftView}
                  downLabel={privateDraftView ? 'Delete it' : undefined}
                />
              </span>
              {myProfileId ? (
                <ClaimButton token={extra.claim_token} size="lg" utm={claimUtm} auto={claimGo} label={privateDraftView ? 'Publish it' : undefined} />
              ) : (
                // LIVE-3501: one tap. Signs the organizer in as the address we mailed this link to and claims;
                // when that cannot be proven it takes the sign-up door (claimJoinHref) as before.
                <ClaimButton token={extra.claim_token} size="lg" utm={claimUtm} auto={claimGo} label={privateDraftView ? 'Publish it' : undefined} oneTapFallbackHref={claimJoinHref ?? '/join'} rememberSlug={event.slug} />
              )}
            </div>
          ) : isClaimable && !canManage ? (
            <ClaimRequestCta eventId={event.id} organizerName={extra?.organizer_name ?? null} />
          ) : hostAskSpaces.length > 0 ? (
            <HostRequestCta eventId={event.id} spaces={hostAskSpaces} />
          ) : null
        }
        heroUrl={heroUrl}
        modeLabel={mode.label}
        kicker={
          [spaceHost?.name ?? event.host?.display_name ?? extra?.organizer_name, scopeName].filter(Boolean).join(' · ') ||
          'Event'
        }
        title={
          canManage ? (
            <InlineText
              value={event.title}
              save={updateEventField.bind(null, event.id, slug, 'title')}
              inputClassName="w-full rounded-lg border border-border-strong bg-surface px-2 py-0.5 text-page-title-lg font-bold text-text outline-none focus:ring-2 focus:ring-border-strong/30"
            />
          ) : (
            event.title
          )
        }
        whenLine={whenLine}
        where={
          isOnline ? (
            'Online'
          ) : headerLocation ? (
            <>
              {mapsHref ? (
                <a href={mapsHref} target="_blank" rel="noopener noreferrer">
                  {headerLocation}
                </a>
              ) : (
                headerLocation
              )}
              {addressHidden && ' · Exact address shared after you RSVP'}
            </>
          ) : null
        }
        cadence={cadenceLine}
        hostedBy={
          spaceHost ? (
            <>
              Hosted by <Link href={`/spaces/${spaceHost.slug}`}>{spaceHost.name}</Link>
              {collaboratorNames ? ` with ${collaboratorNames}` : null}
              <VenueCredit venue={venueSpace} />
              {showsOrganizerCredit(event.host) ? ` · organized by ${event.host!.display_name}` : null}
            </>
          ) : event.host ? (
            <>
              Hosted by <HostHovercard host={event.host} />
              {collaboratorNames ? ` with ${collaboratorNames}` : null}
              <VenueCredit venue={venueSpace} />
            </>
          ) : isPostedEvent ? (
            `${extra?.organizer_name ? `By ${extra.organizer_name} · ` : ''}Organizer not on Frequency yet`
          ) : null
        }
        postedBy={
          postedBy ? (
            <>
              Posted by <Link href={`/people/${postedBy.handle}`}>{postedBy.display_name}</Link>
            </>
          ) : null
        }
        going={goingRsvps.length}
        goingPeople={goingMembers.map(({ profile }) => ({
          id: profile.id,
          name: profile.display_name,
          handle: profile.handle,
          avatarUrl: profile.avatar_url,
        }))}
        namesVisible={isCrew}
        fromYourCircles={fromYourCircles}
        checkInZaps={checkInEnabled && !event.is_cancelled ? ZAP_AMOUNTS.event_attend : null}
        joinBox={
          // LIVE-3530: the unclaimed line follows the RSVP (owner card 2026-12-11), never above the title.
          <>
            {event.is_cancelled ? null : listedForOrganizer ? listedJoin : joinActions}
            {unclaimedNotice}
          </>
        }
        checkIn={
          <EventCheckInSurface
            eventId={event.id}
            cancelled={!!event.is_cancelled}
            checkInEnabled={checkInEnabled}
            startsAtMs={eventInstant(event.starts_at, eventTz)?.getTime() ?? null}
            windowOpen={checkInWindow}
            signedIn={!!myProfileId}
            isGoing={isGoing || ownsTicket}
            alreadyCheckedIn={alreadyCheckedIn}
            zaps={ZAP_AMOUNTS.event_attend}
            doorNote={readEventSpecialInstructions(extra?.details)}
          />
        }
        controls={
          <>
            <EventShareButton
              slug={event.slug}
              title={event.title}
              sharerProfileId={myProfileId}
              hostClaimUrl={
                isUnclaimedPosted && myProfileId && myProfileId === postedById && extra?.claim_token
                  ? `${SITE_URL}/events/claim/${extra.claim_token}`
                  : null
              }
            />
            {canReportEvent && <ReportLink targetType="event" targetId={event.id} className="btn sm" />}
            {cohostDoor && <CohostDoorLink slug={event.slug} className="btn sm" />}
            {canManage && (
              <>
                {tellPeople && <TellPeopleSheet plan={tellPeople} />}
                <Link className="btn sm" href={`/events/${event.slug}/manage`}>
                  Manage
                </Link>
                <OpenAdminBarButton
                  scope={{ kind: 'event', id: event.id }}
                  caps={Array.from(eventCaps)}
                  label="Edit"
                  icon={<Settings className="h-4 w-4" />}
                  className="btn sm"
                />
              </>
            )}
          </>
        }
        description={event.description}
        canManage={canManage}
        seriesRail={
          <>
            <SeriesDatesRail dates={seriesRailDates} timeZone={eventTz} />
            <EventGallery images={galleryUrls.slice(1)} />
          </>
        }
        belonging={
          <Suspense fallback={<EventBelongingSkeleton />}>
            <EventBelonging
              eventId={event.id}
              circle={scopeSlug ? { name: scopeName, slug: scopeSlug } : null}
              canManage={canManage}
            />
          </Suspense>
        }
      />
    )
  }

  // The host line under Frequency is a small byline (SCAN-955); DAWN keeps the bare line.
  const fqHostFact = (line: ReactNode) => (line ? <div className="fqm-evh-by">{line}</div> : line)

  // ── THE FREQUENCY HEADER (SCAN-903) ────────────────────────────────────────────────────────────
  // Owner, 2026-10-14: "I feel like we can do better on the event listing header and title area.
  // Also, the countdown timers don't seem like they are a part of the theme." The layout stays the
  // original one (FQ_EVENT_KIT_LAYOUT above); only what fills its slots changes, reading top to bottom:
  // the cover shown whole, a kicker (category · Circle), the title at the kit's heading size, the
  // facts as calm text lines in the DAWN order (SCAN-955: the date and time on one line, the venue
  // with its address and Directions on one line, the host as a byline, the Circle / Space / Journey
  // as small links, the series folded into one line with a "More dates" disclosure), the countdown
  // beside them on the page, then ONE action row with the RSVP / ticket action first. Every value
  // below is one the DAWN header already reads.
  const checkInGates = {
    eventId: event.id,
    cancelled: !!event.is_cancelled,
    checkInEnabled,
    startsAtMs: eventInstant(event.starts_at, eventTz)?.getTime() ?? null,
    endsAtMs: eventInstant(event.ends_at, eventTz)?.getTime() ?? null,
    renderedAtMs: salesNow.getTime(),
    windowOpen: checkInWindow,
    signedIn: !!myProfileId,
    // The gate the surface names `isGoing` is "holds a seat", and a succeeded ticket is one
    // (LIVE-317) — the same admission `canCheckIn` above and `checkInEvent` apply.
    isGoing: isGoing || ownsTicket,
    alreadyCheckedIn,
    zaps: ZAP_AMOUNTS.event_attend,
    doorNote: readEventSpecialInstructions(extra?.details),
  }
  const fqKicker =
    [CATEGORY_OPTIONS.find((o) => o.value === extra?.category)?.label, scopeName].filter(Boolean).join(' · ') ||
    'Event'
  const fqTimeLine = `${formatTime(event.starts_at)}${event.ends_at ? ` to ${formatTime(event.ends_at)}` : ''} ${zoneAbbrev(
    event.starts_at,
    eventTz,
  )}`.trim()
  // The place as two lines: the venue, then its address (or the city and the RSVP note when hidden).
  const fqPlace = addressHidden
    ? { name: headerLocation, sub: 'Exact address shared after you RSVP' }
    : venueName && addressLine
      ? { name: venueName, sub: addressLine }
      : { name: headerLocation, sub: null }
  // The series as one sentence: the cadence, when it ends, and (for an anchor whose own date has
  // passed) the next date. The DAWN header gives each of these its own line.
  const fqSeries = event.recurrence_type !== 'none' || !!event.parent_event_id
  const fqNext = nextRecurrence
    ? nextRecurrence.toLocaleDateString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
      })
    : null
  const fqSeriesLine = [
    recurrenceLineFor(event) ?? 'Part of a recurring series',
    event.recurrence_until
      ? `until ${formatDateMedium(event.recurrence_until)}`
      : null,
    fqNext ? `next ${fqNext}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const fqPrimary = fqEventPrimaryAction({
    cancelled: !!event.is_cancelled,
    ended: hasEnded,
    ticketsMode,
    ownsTicket,
    soldOut: allTiersSoldOut,
    going: isGoing,
    requested: isRequested,
    needsApproval: extra?.rsvp_requires_approval === true,
    waitlisted: isWaitlisted,
    full: capacityInfo.isFull,
    listed: listedForOrganizer,
  })
  const shareButton = (
    <EventShareButton
      slug={event.slug}
      title={event.title}
      sharerProfileId={myProfileId}
      // "Send to host": only the SEEDER (the poster) of an unclaimed event gets the claim link, so
      // they can hand it to its real organizer. Everyone else gets null (no block shown).
      hostClaimUrl={
        isUnclaimedPosted && myProfileId && myProfileId === postedById && extra?.claim_token
          ? `${SITE_URL}/events/claim/${extra.claim_token}`
          : null
      }
      className={'btn'}
    />
  )

  const eventPage = (
    <EventDetailTemplate
      structuredData={
        <JsonLd
          data={[
            eventJsonLd,
            breadcrumbSchema([
              { name: 'Events', path: '/events' },
              { name: event.title, path: `/events/${event.slug}` },
            ]),
          ]}
        />
      }
      notices={
        <>
          {/* Claim banner (LIVE-3181: first on the page). Shown only when an UNCLAIMED posted event is
              opened via its claim link (?claim=<token>, matching the event's one-time token), so it
              publishes nothing to other visitors. The claim landing redirects here, so the real public
              listing IS the claim page: opening it never claims (the accidental-claim fix), and
              claiming is a deliberate button. It sits above the cover and the RSVP action row so a
              phone sees Claim first. Signed in: one-tap claim. Signed out: the host setup funnel,
              which returns here to finish. Both carry the visitor's utm tags. */}
          {claimViaToken && extra?.claim_token && claim === extra.claim_token && (
            <div className="mb-4 flex flex-col gap-4 rounded-card border border-primary/40 bg-primary-bg/60 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-body-lg font-bold text-text">
                  <Zap className="h-5 w-5 shrink-0 text-primary" aria-hidden />{' '}
                  {privateDraftView ? 'Your private draft' : 'Is this your event?'}
                </p>
                <p className="mt-1 text-body-sm text-muted">{privateDraftView ? PRIVATE_DRAFT_TEXT : LISTED_BANNER_TEXT}</p>
                {privateDraftPhotos.length > 0 && (
                  <div className="mt-3">
                    <PrivateDraftPhotos urls={privateDraftPhotos} />
                  </div>
                )}
                <div className="mt-3">
                  <ListingAnswerButtons token={extra.claim_token}
                    showKeep={!privateDraftView}
                    downLabel={privateDraftView ? 'Delete it' : undefined}
                  />
                </div>
              </div>
              <div className="shrink-0 sm:w-64">
                {myProfileId ? (
                  <ClaimButton token={extra.claim_token} size="lg" utm={claimUtm} auto={claimGo} label={privateDraftView ? 'Publish it' : undefined} />
                ) : (
                  <ClaimButton token={extra.claim_token} size="lg" utm={claimUtm} auto={claimGo} label={privateDraftView ? 'Publish it' : undefined} oneTapFallbackHref={claimJoinHref ?? '/join'} rememberSlug={event.slug} />
                )}
              </div>
            </div>
          )}

          {event.is_cancelled && (
            <div className="mb-4 rounded-2xl bg-danger-bg border border-danger px-3 py-2">
              <p className="text-body-sm font-medium text-danger">This event has been cancelled.</p>
            </div>
          )}

          {claimed === '1' && isHost && (
            <div className="mb-4 rounded-2xl border border-success bg-success-bg/40 px-4 py-3" role="status">
              <p className="inline-flex items-center gap-2 text-body-sm font-semibold text-success">
                <Check className="h-4 w-4" />
                It is yours. You are the host now, so you can edit anything on this page.
              </p>
              <p className="mt-1 text-body-sm text-text">
                Your event is live where people nearby look for things to do. Book a free 15-minute walkthrough
                and we will help you set up the rest.
              </p>
              <a className={`mt-3 ${buttonClasses('primary', 'sm')}`} href={CREATOR_CALL_URL}>
                {CREATOR_CALL_LABEL}
              </a>
            </div>
          )}

          {ticketedCents !== null && (
            <div className="mb-4 inline-flex items-center gap-2 rounded-2xl border border-success bg-success-bg/40 px-4 py-2.5 text-body-sm font-semibold text-success">
              <Ticket className="h-4 w-4" />
              You&rsquo;re in. ${(ticketedCents / 100).toFixed(2)} ticket confirmed. See you there.
            </div>
          )}

          {/* Pending cohost invite — the signed-in viewer was invited to cohost this event.
              Accept to join as a cohost, or decline. Hidden for the host (they can't invite
              themselves) and once the invite is answered. */}
          {myCohostInvite && !isHost && (
            <CohostInviteBanner eventId={event.id} slug={event.slug} eventTitle={event.title} />
          )}

          {/* No PUBLIC claim banner in NOTICES (the token-gated one above shows only to the holder of
              the one-time link). The banner that lived here was retired on 2026-07-13 (#1751)
              because it surfaced the claim PATH to every visitor; the seeder hands the listing off
              privately via "Send to host" in the QR and Share popup, and that is unchanged.
              What an unclaimed listing shows instead is <ClaimRequestCta> in `bodyLead` below: it
              carries no token, and pressing it only re-sends the one-time link to the organizer
              contact already on the row. See the bodyLead comment. */}
        </>
      }
      // [A1] header image — the one big visual win. Uploaded cover, else the scanned
      // poster's cropped cover / full flyer (heroUrl); token placeholder when none.
      cover={
        (
          <FqEventCover
            src={heroUrl}
            alt={event.title}
            focus={coverFocus}
            height={readEventHeroHeight(extra?.theme)}
            unoptimized={!heroIsPublic}
            dateDay={new Date(event.starts_at).toLocaleDateString('en-US', { day: 'numeric', timeZone: 'UTC' })}
            dateMonth={new Date(event.starts_at).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })}
          />
        )
      }
      // The page's OWN breadcrumb, carrying the event's real TITLE. The shell's generic trail
      // titleizes the pathname, and an event slug freezes at creation — so a renamed event was
      // announced under its old name directly above the h1 giving the new one (LIVE-132). The
      // shell stands down for this route via ownsBreadcrumb() in lib/layout/page-chrome.ts.
      breadcrumb={[
        { href: '/events', label: 'Events' },
        { href: `/events/${event.slug}`, label: event.title },
      ]}
      // The event title renders at the DISPLAY scale (a step up from the default Detail h1) —
      // this is the page's marquee fact, so it leads at destination-page stature.
      titleScale="display"
      kicker={fqKicker}
      title={
        canManage ? (
          /* 🔴 The size here MIRRORS DetailTemplate's `titleScale="display"` h1, so the input
             matches the title it replaces. Change one and you must change both — an input gets
             the browser's own form-control font, so it cannot simply inherit the h1 it sits in.
             Converted with that h1 to the single fluid role (ADR-947's "fourth decision"): the mirror is now
             one token rather than a three-step ramp across two breakpoints, which is a smaller
             coupling but the same one. See the note at components/templates/detail-template.tsx. */
          <InlineText
            value={event.title}
            save={updateEventField.bind(null, event.id, slug, 'title')}
            inputClassName="w-full rounded-lg border border-border-strong bg-surface px-2 py-0.5 text-page-title-lg font-bold text-text outline-none focus:ring-2 focus:ring-border-strong/30"
          />
        ) : (
          event.title
        )
      }
      // THE COMPACT HEADER ROW (owner, 2026-09-10): "Change QR, edit and mange buttons to be more
      // compact show the icon with one word each. Share | Manage | Edit". That order, those words.
      //
      // 🔴 THE ONE WORD IS WHAT LETS THE BREAKPOINT FORK GO. This row used to render FIVE controls
      // to paint three: at "QR & Share" / "Edit event" / "Manage event" the labelled trio measured
      // ~127 + ~125 + ~143px plus gaps against a 359px content column at 393px, so the two
      // owner-only tools shipped twice — an icon-only render below `sm` and a labelled one above,
      // because `iconOnly` decides the accessible name and cannot be a media query. One word each
      // is ~72 + ~85 + ~62px, which fits that column with room, so every viewer now gets the same
      // three labelled buttons and the duplication is gone with the words that forced it.
      //
      // 🔴 THE CHECK-IN SURFACE IS NOT IN HERE, AND THAT IS THE WHOLE POINT (owner, 2026-09-11).
      // It sat under these three buttons for four passes, and every one fought the same losing
      // battle: `DetailTemplate` lays the band out as `title (min-w-0) | actions (sm:shrink-0)`, so
      // this column takes whatever its WIDEST child needs and the H1 absorbs the rest. A box here
      // big enough to hold the clock and its two fact lines on ONE ROW is wider than these three
      // buttons, so it became the widest child and wrapped the title. Capping the box only traded a
      // wrapped title for a four-deep stack; the box was never the problem, its PARENT was.
      //
      // The surface now goes through `identity.aside`, which renders in the FULL-WIDTH region below
      // this lockup, beside the info lines. There it sits at its natural width and costs the title
      // nothing. Do not move it back into this slot to "keep it near the buttons".
      actions={
        undefined
      }
      // THE ONE ACTION ROW (SCAN-903), under the facts rather than beside the title: the RSVP or
      // ticket action first, then Share, then a manager's Manage and Edit as quiet kit buttons.
      actionRow={
        (
          <>
          <FqEventActionRow
            primary={fqPrimary}
            share={
              <>
                {shareButton}
                {canReportEvent && (
                  <ReportLink targetType="event" targetId={event.id} icon={<FqIcon name="flag" />} className="btn txt" />
                )}
              </>
            }
            manage={
              canManage ? (
                <>
                  {tellPeople && <TellPeopleSheet plan={tellPeople} />}
                  <Link className="btn txt" href={`/events/${event.slug}/manage`}>
                    <FqIcon name="chart" />
                    Manage
                  </Link>
                  <OpenAdminBarButton
                    scope={{ kind: 'event', id: event.id }}
                    caps={Array.from(eventCaps)}
                    label="Edit"
                    icon={<FqIcon name="edit" />}
                    className="btn txt"
                  />
                </>
              ) : cohostDoor ? (
                <CohostDoorLink slug={event.slug} className="btn txt" />
              ) : null
            }
          />
          {/* LIVE-3530: one quiet line under the date and RSVP (owner card 2026-12-11), not a box above the title. */}
          {unclaimedNotice ? <div className="mt-3">{unclaimedNotice}</div> : null}
          </>
        )
      }
      // [A2] attendance-mode pill.
      badges={
        (
          <span className="tag glass">
            <FqIcon name={isOnline ? 'globe' : 'pin'} /> {mode.label}
          </span>
        )
      }
      identity={{
        // THE CHECK-IN SURFACE (ADR-1315) — one box that counts down to the doors and then
        // becomes them. It replaced three scattered surfaces: the reward line that used to float in
        // this very region promising Zaps without ever reading the host's switch, the movable
        // `event-checkin` block that was an empty slot for 99% of an event's life, and the Join box
        // button that was the only thing that could actually check you in and lived below the fold.
        // Every gate below is resolved HERE, on the server; the client half renders a state.
        //
        // It is the FIRST key so the countdown reads as the region's leading object, but placement
        // is `aside`'s job, not declaration order's: it renders as the column beside the info lines
        // (and beneath them on a small screen), never inline with them.
        //
        // 🔴 `startsAtMs` GOES THROUGH `eventInstant`. `starts_at` carries the host's wall clock in
        // UTC parts, so `new Date(starts_at)` counts down to the wrong moment by the zone's whole
        // offset (ADR-1150).
        aside: (
          <FqEventCountdown {...checkInGates} />
        ),
        // The when-line is the key fact under the title — it renders a step stronger
        // (size, weight, and full text color) than the rest of the subtitle stack.
        when: (
          <FqEventFact icon="event" className="is-when">
            <span>{formatFull(event.starts_at)}</span>
            <span className="fqm-evh-q">{fqTimeLine}</span>
          </FqEventFact>
        ),

        where: (
          isOnline ? (
            <FqEventFact icon="globe">Online</FqEventFact>
          ) : (
            fqPlace.name && (
              // One line: the venue, its address as a quiet link into Maps, and Directions.
              <FqEventFact icon="pin" className="is-where">
                <span className="fqm-evh-venue">{fqPlace.name}</span>
                {fqPlace.sub &&
                  (mapsHref ? (
                    <a className="fqm-evh-q fqm-evh-addr" href={mapsHref} target="_blank" rel="noopener noreferrer">
                      {fqPlace.sub}
                    </a>
                  ) : (
                    <span className="fqm-evh-q">{fqPlace.sub}</span>
                  ))}
                {mapsHref && (
                  <a className="fqm-evh-dir" href={mapsHref} target="_blank" rel="noopener noreferrer">
                    Directions
                  </a>
                )}
              </FqEventFact>
            )
          )
        ),

        // The cadence line reads the RULE, not the coarse column (ADR-1299), so a series that lands
        // every other Wednesday says so instead of "Repeats weekly". A row with no rule falls back
        // to what its legacy cadence means, resolved against its own start.
        cadence: (event.recurrence_type !== 'none' || event.parent_event_id) && ((
          // With other dates to offer, the line rides the rail's "More dates" disclosure (seriesRail
          // below) instead of standing here as well.
          seriesRailDates.length >= 2 ? null : <FqEventFact className="is-series">{fqSeriesLine}</FqEventFact>
        )),

        // Recurring anchor whose date has passed: surface the next upcoming date so the
        // series never reads as a one-off that already happened.
        // Under Frequency the next date rides the series line above; it only stands alone on the rare
        // row that has a next date but no series facts.
        nextDate: nextRecurrence && ((
          fqSeries ? null : <FqEventFact className="is-series">Next: {fqNext}</FqEventFact>
        )),

        // WHERE THIS EVENT BELONGS: its Circle, its Space, and its Journey, each a link.
        // This replaces the bare unlabeled Circle name that used to sit here, which said
        // nothing about what it was and left the Space and Journey ties invisible. The
        // Circle ref is null unless `scope_type` genuinely names one, so a public event's
        // sentinel scope_id and the legacy standalone row's profile id cannot reach it.
        // Its Journey needs a read the header must not wait on, so it streams in behind
        // its own <Suspense> (PAGE-FRAMEWORK §5).
        belonging: (() => {
          const strip = (
            <Suspense fallback={<EventBelongingSkeleton />}>
              <EventBelonging
                eventId={event.id}
                circle={scopeSlug ? { name: scopeName, slug: scopeSlug } : null}
                canManage={canManage}
              />
            </Suspense>
          )
          // Under Frequency the chips read as small text links (SCAN-955, members-b.css).
          return <div className="fqm-evh-belong">{strip}</div>
        })(),

        hostedBy: fqHostFact(
          spaceHost ? (
            // Space-hosted event: the Space is the attribution — its brand links to the Space page. The
            // person in host_id stays the organizer, shown as a subtle secondary credit so they're still
            // visible without being the headline host. Collaborating Spaces (accepted shares, ADR-834)
            // get a minimal "with …" mention here; their featured credit is the Collaborators box.
            <p>
              Hosted by{' '}
              <Link href={`/spaces/${spaceHost.slug}`} className="font-semibold hover:underline">
                {spaceHost.name}
              </Link>
              {collaboratorNames ? <span> with {collaboratorNames}</span> : null}
              <VenueCredit venue={venueSpace} />
              {showsOrganizerCredit(event.host) ? (
                <span className="text-subtle"> · organized by {event.host!.display_name}</span>
              ) : null}
            </p>
          ) : event.host ? (
            // In-network host: bold, clickable, with a hover/focus profile-preview popover
            // (items 2 + 3). An out-of-network organizer stays plain text below.
            // The venue rides here too: a PERSON can host at a Space's venue, and before ADR-911 that
            // combination silently dropped the Space (the belonging strip resolved the host axis).
            <p>
              Hosted by <HostHovercard host={event.host} />
              {collaboratorNames ? <span> with {collaboratorNames}</span> : null}
              <VenueCredit venue={venueSpace} />
            </p>
          ) : isPostedEvent ? (
            <p className="text-subtle">
              {extra?.organizer_name ? `By ${extra.organizer_name} · ` : ''}
              Organizer not on Frequency yet
            </p>
          ) : null,
        ),

        credit:
          postedBy &&
          (isUnclaimedPosted ? (
            // Still unclaimed: the poster credit IS the attribution, so it stays prominent
            // (Zap icon + accent link) next to the claim/organizer lines.
            <p className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary shrink-0" />
              <span>
                Posted by{' '}
                <Link href={`/people/${postedBy.handle}`} className="text-primary-strong hover:underline">
                  {postedBy.display_name}
                </Link>
              </span>
            </p>
          ) : (
            // Once a host has claimed the event, the original poster is just a small, unobtrusive
            // credit under the host line — no accent, no icon.
            <p className="text-2xs text-muted">
              Posted by{' '}
              <Link
                href={`/people/${postedBy.handle}`}
                className="underline-offset-2 hover:text-text hover:underline"
              >
                {postedBy.display_name}
              </Link>
            </p>
          )),

        // The series date rail: the next real dates, each linking to that date's own live
        // page (ADR-897). Renders nothing for a one-off or a single-date series. It sits FULL
        // WIDTH under both identity lanes (EventIdentitySlots) — it is a row of date chips, and
        // in the narrow column it used to live in they wrapped into three rows.
        // Under Frequency the series line is the summary of a "More dates" disclosure around the rail.
        seriesRail: <SeriesDatesRail
          dates={seriesRailDates}
          timeZone={eventTz}
          wrap={fqSeries ? (rail) => <FqEventSeries line={fqSeriesLine} dates={rail} /> : undefined}
        />,

        // [A3] THE REWARD LINE MOVED, AND THE SLOT IS DELIBERATELY LEFT EMPTY (ADR-1315).
        //
        // It used to render `EventRewardStrip` here: "Check in at the door to earn +25 Zaps", on
        // every event that was not cancelled. It never read the host's check-in switch, so an
        // event with the door deliberately shut still advertised a reward the action would refuse
        // — and it sat a column away from the only control that could collect it.
        //
        // Both facts are now one surface in the header's action column, gated on the same reads.
        // The slot itself stays in `EventIdentitySlots` (it is part of the documented identity
        // order, stubbed by the template's own equivalence test); it simply has no filler on this
        // page, and a future one that wants a line here can have it.
      }}
      // The token claim banner renders in `notices` (LIVE-3181), ahead of the cover and the RSVP
      // action row. This slot keeps the no-token doors.
      bodyLead={
        claimViaToken ? null : isClaimable && !canManage ? (
          // No token in the URL, but this listing is genuinely unclaimed: offer to SEND the claim
          // link to the organizer contact on file. This is the render path for `requestClaimLink`,
          // which had none. It is not the banner that was retired on 2026-07-13 (#1751): that one
          // published the claim path itself, this one publishes nothing and mails the one-time
          // token to the address already on the row. Hidden from anyone who can already manage the
          // event (the seeder and staff use "Send to host" in QR & Share instead).
          <ClaimRequestCta eventId={event.id} organizerName={extra?.organizer_name ?? null} />
        ) : hostAskSpaces.length > 0 ? (
          // The Space-side "ask to host" (ADR-911): shown only to a signed-in non-manager whose own
          // Space passes requestEventHost's gate (see hostAskSpaces above). The claim branches win
          // when the listing is unclaimed — claiming settles who runs it before hosting can move.
          <HostRequestCta eventId={event.id} spaces={hostAskSpaces} />
        ) : null
      }
      // Photo gallery (item 5) — the FIRST gallery image is the header/cover, already rendered
      // full-width above at its host-picked hero height (the cover band). So the gallery below
      // shows only the REST of the photos as thumbnails (no duplicate of the header), each
      // clickable into a full-screen lightbox. It stays in the page (not a module): it's built
      // from the gallery URLs the header already resolved, and self-hides with no extras. It
      // leads the interior, above the arrangeable blocks.
      gallery={<EventGallery images={galleryUrls.slice(1)} />}
      // ── The FULL interior is one templated <PageModules> now: no hardcoded aside, no bespoke
      //    two-column grid. The '/events/*' layout owns the arrangement — its default Main + side
      //    grid reproduces the old two-column page (post area in MAIN; the Join box, warm proof,
      //    facts, and the host "Post an update" composer in SIDE), and every block is movable from
      //    the on-page Layout editor. On a phone the SIDE column stacks above MAIN (the grid's
      //    order-first), so a guest still sees who's going + the facts before the conversation —
      //    the old mobile-only duplicate is gone (no double-render). ──
      interior={<PageModules route={`/events/${event.slug}`} />}
      // No mobile sticky action bar. It was a duplicate of the Join box the interior already
      // renders — the SIDE column stacks first on a phone, so the RSVP control is the first thing
      // under the header — and the bar cost the fixed lane plus a pb-24 reservation on every
      // event page to say the same thing twice (owner, 2026-08-31).
    />
  )

  // `fqm-evh` scopes the Frequency header rules (members-b.css): the title size, the facts lines, the
  // countdown. DAWN renders the template bare, exactly as before.
  return themed(<div className="fqm-evh">{eventPage}</div>)
}
