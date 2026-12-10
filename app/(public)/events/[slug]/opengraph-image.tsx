import { createAdminClient } from '@/lib/supabase/admin'
import { eventHostLabel, type HostSpaceEmbed } from '@/lib/events/platform-credit'
import { resolveEventHeroUrl } from '@/lib/events/hero-url'
import { publicVisibleLocation } from '@/lib/events/visible-location'
import { readEventCoverFocus } from '@/lib/events/cover-focus'
import type { EventDetailsWithMedia } from '@/lib/events/details-media'
import { eventCardResponse, eventCardWhen } from '@/lib/og/event-card'
import { repeatChipLabel, repeatFor } from '@/lib/events/repeat-rule'
import { isSeriesAnchor } from '@/lib/events/series'
import { loadSeriesDates } from '@/lib/events/series-dates'
import { stageCardResponse } from '@/lib/og/stage-card'
import { OG_CONTENT_TYPE } from '@/lib/og/content-type'
import { SITE_NAME } from '@/lib/site'

export const runtime = 'nodejs'
export const alt = `An event on ${SITE_NAME}`
export const size = { width: 1200, height: 630 }
// JPEG, not PNG. This card puts the entity's cover across the full 1200x630 canvas, and
// next/og emits lossless PNG: 1,776KB measured, against 151KB as JPEG. cardResponse
// re-encodes and adds the CDN cache headers (lib/og/deliver.ts).
export const contentType = OG_CONTENT_TYPE

// Per-event social share / SEO card for /events/<slug>. When the event has artwork, the card leads
// with THAT image as the background, with the identity lockup (title · when · where · host) over a
// legibility scrim and the Frequency watermark top-right — the SAME visual language as the Space OG
// card (spaces/[slug]/opengraph-image.tsx). When there is none (or the image fails to fetch), it
// falls back to the brand-styled TEXT card, so a crawl can never slow or crash on a missing/broken
// image. Privacy: title, date, the typed location line, and the host display name only. The
// cancelled / online / hybrid chip rides both variants.
//
// ⚠️ THE LAYOUT ITSELF NOW LIVES IN lib/og/event-card.tsx (ADR-1257), because the public twin at
// /discover/events/<slug> renders the same card and a second copy is how ADR-1179 happened. THIS
// FILE STILL OWNS EVERY RULE: the service-role read, the link-readability gate, the redacted
// location line, and the three-tier hero precedence. The shared module reads no database and
// resolves no storage path — it takes strings and one already-resolved cover URL.
//
// 🔴 "HAS ARTWORK" IS THREE SOURCES, NOT ONE, AND THIS ROUTE ONLY EVER ASKED FOR TWO. Until
// 2026-09-01 the select below omitted `cover_image_path` entirely, so every event whose host
// UPLOADED a cover — the ordinary case — resolved null and shared as the text card, while the page
// it links to showed the photo. Nothing caught it: the card renders successfully, and the only
// symptom is a plain card in someone else's message thread. The precedence now lives in
// lib/events/hero-url.ts, `scripts/check-event-hero-parity.test.ts` fails a PR that drops a column
// from this select, and ADR-1179 is the record.
//
// The look is the shared Stage card (lib/og/stage-card.tsx); this route owns only the data and the gate.

// The card a NON-PUBLIC event gets: brand ground, the events accent bar, and the words "An event on
// Frequency" — no title, no date, no venue, no host. Identity-free by construction, so a shared link
// to a private, draft or removed event reveals nothing through its image. Built-in font only, so it
// can never slow or fail a crawl. Mirrors the Space card's private branch.
//
// ⚠️ NOT the shared module's text card: this one must publish NO event strings at all, so it is
// written out here rather than assembled from fields a future edit could start filling in.
function neutralCard() {
  return stageCardResponse({
    kicker: SITE_NAME,
    title: `An event on ${SITE_NAME}`,
    line: 'A community gathering',
  })
}

type Row = {
  id: string
  title: string | null
  starts_at: string | null
  /** Series columns (SCAN-1611): an anchor's stored start is its FIRST meeting, so it names the next one. */
  recurrence_type: string | null
  recurrence_rule: string | null
  parent_event_id: string | null
  attendance_mode: string | null
  is_cancelled: boolean | null
  // The VISIBILITY gate. The admin read below bypasses RLS, so these are the only thing standing
  // between a private/draft/removed row and an anonymous, CDN-cached share card.
  visibility: string | null
  status: string | null
  removed_at: string | null
  // The location inputs `publicVisibleLocation` needs. `location` is the host's free-text line and
  // often carries the street, so it is NEVER read directly here — see the header.
  hide_address: boolean | null
  location: string | null
  venue_name: string | null
  street: string | null
  city: string | null
  region: string | null
  // The three hero sources, in the precedence lib/events/hero-url.ts applies. All three are
  // required: selecting only the poster pair is what made every host-uploaded cover share as the
  // text card.
  cover_image_path: string | null
  poster_path: string | null
  details: EventDetailsWithMedia | null
  /** The presentation bag (events.theme jsonb) — read for its `coverFocus` key only. */
  theme: unknown
  host: { display_name: string | null; handle: string | null } | null
  host_space: HostSpaceEmbed
}

// The Frequency mark is inlined through lib/og/local-image.ts, from lib/og/event-card.tsx (Satori
// needs bytes, not a relative URL). ⚠️ NOT a `readFile` in either file: a path built from a
// variable is unresolvable to @vercel/nft, which then globs the whole of public/ into every
// function under this segment, even though every call site passed a literal. See that module's
// header.

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select(
      'id, title, starts_at, recurrence_type, recurrence_rule, parent_event_id, attendance_mode, is_cancelled, visibility, status, removed_at, hide_address, location, venue_name, street, city, region, cover_image_path, poster_path, details, theme, host:profiles!host_id ( display_name, handle ), host_space:spaces!host_space_id ( name, brand_name, status )',
    )
    .eq('slug', slug)
    .maybeSingle()
  const ev = (data ?? null) as Row | null

  // ── THE VISIBILITY GATE ─────────────────────────────────────────────────────────────────────────
  // The read above is the SERVICE-ROLE client, so RLS is bypassed and `.eq('slug', slug)` is the only
  // predicate. This route is also exempt from the sign-in wall (proxy.ts `isPublicEventView` lets all
  // of /events/* through except /new and /manage), Next emits its <meta og:image> on every event page
  // including the noindexed ones, and lib/og/deliver.ts caches the result on a shared CDN for 24h
  // with a week of stale-while-revalidate. So without this gate a private, circle-only, draft or
  // staff-removed event published its title, date, venue line and host name to anyone who could
  // guess a slug — and kept publishing it for a day after anyone fixed the row.
  //
  // `generateMetadata` in page.tsx has mirrored the page body's gate all along, with a comment
  // saying exactly why ("The admin read bypasses RLS, so mirror the page body's visibility gate
  // here"). The image route, in the same folder, reading the same table with the same client, had
  // none. The Space card does gate (spaces/[slug]/opengraph-image.tsx) and falls back to an
  // identity-free card, which is the pattern copied here.
  //
  // 🔴 THE GATE MIRRORS THE PAGE'S READABILITY RULE, NOT generateMetadata's INDEXABILITY RULE (ADR-1180), and
  // getting that backwards is a regression rather than a fix. `generateMetadata` noindexes anything
  // that is not strictly `public` — correct for a CRAWLER. But this card's question is different: may
  // the person who was SENT this link see it? `unlisted` exists precisely to be shared by link —
  // 20260612000000_events_visibility_rls.sql says so in words, "unlisted → readable by anyone WITH
  // THE LINK", and page.tsx:587 notFound()s only `private` while `circle_only` needs membership.
  // Neutralising the card for `unlisted` would blank the share preview for the exact events whose
  // whole distribution model is someone pasting the link. (Caught by checking production before
  // merge: the event this whole thread began with is `unlisted`, so the first version of this gate
  // would have broken the very card it was written to protect.)
  //
  // ⚪ `is_cancelled` is deliberately NOT part of the gate either. A cancelled public event is still
  // public, people have already shared its link, and the card has a "Cancelled" chip built for
  // precisely that — telling a recipient it is off is the useful answer, not hiding it.
  const linkReadable = ev?.visibility === 'public' || ev?.visibility === 'unlisted'
  const isPublic = linkReadable && (ev?.status ?? 'published') === 'published' && !ev?.removed_at

  if (!ev || !isPublic) {
    return neutralCard()
  }

  const title = ev?.title?.trim() || `An event on ${SITE_NAME}`
  // SCAN-1611: the date AND the time, read as the wall clock it is (starts_at holds Pacific wall-clock
  // time as UTC parts, so it is formatted in UTC, the same rule as lib/utils formatEventDate). It used to
  // print the date alone, and a series anchor printed its FIRST meeting, months past, because that is the
  // row's stored start. An anchor now names the next upcoming date, and says how often it meets.
  const anchor = isSeriesAnchor({ id: ev.id, starts_at: ev.starts_at, recurrence_type: ev.recurrence_type, parent_event_id: ev.parent_event_id })
  const next = anchor
    ? (await loadSeriesDates({ eventId: ev.id, parentEventId: null, recurrenceType: ev.recurrence_type, limit: 1 }))[0]?.startsAt ?? null
    : null
  const startsAt = next ?? ev.starts_at
  const when = startsAt ? eventCardWhen(startsAt, { next: !!next }) : null
  // "Thursdays", "Every 2 weeks", "Third Thursday": the rule's own short label, read from the anchor.
  const cadence = anchor ? repeatChipLabel(repeatFor(ev), ev.starts_at) : null
  // ⚠️ NEVER `ev.location` directly — that is the host's free-text line and it routinely carries the
  // street. `publicVisibleLocation` is the ONE rule (SCAN-209) and it collapses to the city line when
  // the host set `hide_address`. This card cannot prove the reader is attending, so it never gets the
  // attendee exception the page grants.
  const where = publicVisibleLocation(ev ?? {})?.trim() || null
  const hostName = ev ? eventHostLabel(ev.host, ev.host_space) : null
  const mode = ev?.attendance_mode ?? 'in_person'
  const chip = ev?.is_cancelled
    ? 'Cancelled'
    : mode === 'online'
      ? 'Online'
      : mode === 'hybrid'
        ? 'In person + online'
        : null

  // The event's own artwork — the SAME image the page hero renders, resolved through the one
  // precedence (uploaded public cover → full scanned poster → the scanner's cropped cover;
  // lib/events/hero-url.ts). The shared card fetches + inlines it, and any miss (no artwork, no
  // signed URL, a non-image / oversized / slow fetch) yields the text card, so a crawl can never
  // slow or crash on a broken image.
  const heroUrl = await resolveEventHeroUrl(ev)

  return eventCardResponse({
    title,
    when,
    where,
    hostLine: hostName ? `Hosted by ${hostName}` : null,
    // An ongoing series says so in the badge, unless a mode or cancelled chip has more to say.
    chip: chip ?? cadence,
    isCancelled: Boolean(ev?.is_cancelled),
    coverUrl: heroUrl,
    coverFocus: readEventCoverFocus(ev?.theme),
  })
}
