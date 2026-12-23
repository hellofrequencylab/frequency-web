// The /circles index data layer. Everything the Circles index needs — operator
// content, the faceted + sorted card list, the map inputs, the browse rails, the
// Starter injection, and the flywheel/empty-state flags — assembled in ONE place so
// the page (and, next, the editable block layout) just renders it. Pure server read;
// extracted verbatim from app/(main)/circles/page.tsx so behavior is unchanged.

import { aboutBesideName } from '@/lib/circles/about-line'
import { createClient } from '@/lib/supabase/server'
import { activeBoostIds } from '@/lib/crew/boost'
import { resolvePageContent } from '@/lib/page-content'
import { getActiveTemplates, templatesEnabled } from '@/lib/circles/templates-data'
import type { StarterSeed } from '@/lib/circles/starter-projection'
import type { CircleCardData } from '@/components/circles/circle-card'
import type { CircleBase } from '@/lib/types/circle'
import type { PillarSlug } from '@/lib/pillars'
import { circleKind, isProgramRoom } from '@/lib/circles/kind'
import { isListedCircle, LISTABLE_CIRCLE_STATUS } from '@/lib/circles/visibility'
import { carriesChannel, circleChannelIds, type CircleChannelLink } from '@/lib/circles/channels'
import { honestCircleOrder, hostFirstName } from '@/lib/circles/index-order'
import { wholeRead } from '@/lib/analytics/whole-read'
import { loadCirclePulse, type CirclePulse } from '@/lib/circles/index-pulse'
import { meetupWhen } from '@/lib/circles/meetup-when'
import { milesBetween } from '@/lib/feed/home-rank'

// Coded defaults for the operator-editable content (ADR-180) — shared by the page
// header and the SEO metadata (generateMetadata).
export const CONTENT_FALLBACK = {
  title: 'Circles near you',
  description:
    'This is where it gets real. Find a circle near you, dive into something you love, or start your own. Showing up, week after week, is how strangers become your people.',
}

const PILLAR_LABELS: Record<PillarSlug, string> = {
  mind: 'Mind',
  body: 'Body',
  spirit: 'Spirit',
  expression: 'Expression',
}

// Cap the fetch so the query can't scan an unbounded table. Filtering is applied over
// this set server-side; 500 is a generous ceiling that keeps the page fast.
const CIRCLES_FETCH_LIMIT = 500

type CircleRow = CircleBase & {
  slug: string
  about: string | null
  type: 'in-person' | 'online'
  created_at: string
  latitude: number | null
  longitude: number | null
  neighborhood: string | null
  image_url: string | null
  featured_at: string | null
  unlisted: boolean
  topical_channel_id: string | null
  /** Every Channel the Circle carries (LIVE-666); position 1 is `topical_channel_id`. */
  circle_channels: CircleChannelLink[] | null
  channel: { name: string; pillar_id: string | null } | null
  /** The Circle's Space, for its header image when the Circle has no cover of its own (SCAN-898). */
  space?: { cover_image_url: string | null; type: string; slug: string | null; name: string | null } | null
  /** The Host, for the card's "Hosted by" line (SCAN-1582). */
  host?: { display_name: string | null } | null
  hub: {
    id: string
    name: string
    slug: string
    nexus: { id: string; name: string; slug: string; outpost: { name: string } | null } | null
  } | null
}

function contextFor(c: CircleRow): string | null {
  const place = c.neighborhood ?? c.hub?.nexus?.outpost?.name ?? null
  const nexus = c.hub?.nexus?.name ?? null
  const geo = [place, nexus].filter(Boolean).join(' · ')
  if (geo) return geo
  return c.channel?.name ?? null
}

function toCardData(c: CircleRow, pulse?: CirclePulse, now: Date = new Date()): CircleCardData {
  return {
    hostName: hostFirstName(c.host?.display_name),
    spaceName: c.space && c.space.type !== 'root' ? c.space.name : null,
    nextMeetup: pulse?.nextAt ? meetupWhen(pulse.nextAt, now) : null,
    id: c.id,
    name: c.name,
    slug: c.slug,
    about: aboutBesideName(c.name, c.about),
    type: c.type,
    member_count: c.member_count,
    member_cap: c.member_cap,
    status: c.status,
    context: contextFor(c),
    imageUrl: c.image_url ?? (c.space && c.space.type !== 'root' ? c.space.cover_image_url : null),
    isFeatured: !!c.featured_at,
    kind: circleKind({ slug: c.slug, spaceType: c.space?.type, spaceSlug: c.space?.slug, featuredAt: c.featured_at, hubId: c.hub?.id }),
    latitude: c.latitude,
    longitude: c.longitude,
    channelIds: circleChannelIds(c),
  }
}

interface CirclesIndexParams {
  type?: string
  interest?: string
  sort?: string
  q?: string
  channel?: string
}

interface CircleLocatable {
  id: string
  name: string
  slug: string
  latitude: number
  longitude: number
  neighborhood: string | null
}
interface ChannelLink {
  href: string
  label: string
  count: number
  active: boolean
}
interface InterestChip {
  id: string
  name: string
  category: string
  count: number
}
interface NexusRollup {
  name: string
  slug: string
  count: number
}
interface CircleInterest {
  id: string
  name: string
  category: string
}

export interface CirclesIndexData {
  /** Operator-editable header content (ADR-180), falling back to the coded defaults. */
  content: {
    title: string
    description: string
    /** Intro copy under the hero (page_content.body, ADR-1284); inherits down the cascade. */
    body: string | null
    heroImage: string | null
    ctaLabel: string | null
    ctaHref: string | null
  }
  signedIn: boolean
  /** Real Crew (or steward/staff) may start a circle; others get the upgrade popup (ADR-414). */
  canCreate: boolean
  interests: CircleInterest[]
  channelLinks: ChannelLink[]
  /** Members first, then Starters to claim, then the rest of discovery. */
  cards: CircleCardData[]
  /** How many real Circles the viewer can browse, before any facet. Below BROWSE_TOOLS_FLOOR the
   *  page is one plain list with no search, filters, sort or map (lib/circles/index-order.ts). */
  listedCount: number
  myCircleIds: string[]
  locatable: CircleLocatable[]
  starterSeeds: StarterSeed[]
  showMap: boolean
  nearlyFullCount: number
  hitFetchCap: boolean
  /** The Circles could not be read. The page says so: an empty list here does not mean there are none (LIVE-4817). */
  readFailed: boolean
  fetchLimit: number
  filtering: boolean
  interestChips: InterestChip[]
  nexuses: NexusRollup[]
  selectedInterest: string | null
  selectedChannel: string | null
}

/** Assemble everything the /circles index renders, from the URL facets. */
export async function getCirclesIndexData(params: CirclesIndexParams): Promise<CirclesIndexData> {
  const { type, interest, sort, q, channel } = params
  const supabase = await createClient()
  const filtering = !!(type || interest || q?.trim() || channel)
  // A search, a filter or a chosen order looks through every Circle, not the first page of names (LIVE-4817).
  const readAll = filtering || !!sort

  // The genuinely-independent reads overlap in one Promise.all so the page's DB round-trips
  // run concurrently instead of in series — same client, same bindings, same output. Two
  // invariants are preserved: the auth chain stays SERIAL within its own closure (memberships
  // needs the resolved profile id), and the circles read keeps its demo gating BEFORE the query
  // executes, so the facet/sort/myCircles-first tail downstream is byte-for-byte identical.
  const [
    { title, description, body, heroImage, ctaLabel, ctaHref },
    { user, myCircleIds, home },
    readCircles,
    interests,
    domains,
    starterTemplates,
  ] = await Promise.all([
    // Operator-editable page header (ADR-180) — falls back to the coded defaults.
    resolvePageContent('/circles', CONTENT_FALLBACK),
    // Auth → my active circle ids (getUser → profiles → memberships, serial within this closure).
    (async (): Promise<{ user: { id: string } | null; myCircleIds: string[]; home: { lat: number; lng: number } | null }> => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return { user: null, myCircleIds: [], home: null }
      const { data: profile } = await supabase
        .from('profiles')
        .select('id, community_role, current_season_zaps, lifetime_gems, current_streak, home_lat, home_lng')
        .eq('auth_user_id', user.id)
        .maybeSingle()
      const p = profile as { id: string; home_lat: number | null; home_lng: number | null } | null
      if (!p) return { user, myCircleIds: [], home: null }
      const { data: mems } = await supabase
        .from('memberships')
        .select('circle_id')
        .eq('profile_id', p.id)
        .eq('status', 'active')
      const home = p.home_lat != null && p.home_lng != null ? { lat: p.home_lat, lng: p.home_lng } : null
      return { user, myCircleIds: (mems ?? []).map((m) => m.circle_id as string), home }
    })(),
    // Circles — the discovery set, demo-gated BEFORE the query runs.
    // null = the read failed, which is not the same as no Circles.
    (async (): Promise<CircleRow[] | null> => {
      const circlesQuery = () => supabase
        .from('circles')
        .select(
          `id, name, slug, about, type, member_count, member_cap, status, created_at,
           latitude, longitude, neighborhood, image_url, unlisted, featured_at, topical_channel_id,
           circle_channels ( topical_channel_id, position ),
           channel:topical_channels!topical_channel_id ( name, pillar_id ),
           space:spaces!space_id ( cover_image_url, type, slug, name ),
           host:profiles!host_id ( display_name ),
           hub:hubs!hub_id (
             id, name, slug,
             nexus:nexuses!nexus_id ( id, name, slug, outpost:outposts!outpost_id ( name ) )
           )`,
        )
        // Only a LIVE circle is discoverable: `forming` or `active` (LISTABLE_CIRCLE_STATUS, the one list
        // every public reader shares). This excluded only archived and draft until 2026-09-16, so an
        // `inactive` circle (a Space Circle its Space turned off, ADR-1391) was listed as Open. A
        // member's OWN turned-off circle is not shown here either: off means off.
        .in('status', [...LISTABLE_CIRCLE_STATUS])
        .order('name', { ascending: true })
        .order('id', { ascending: true })
      try {
        if (readAll) return await wholeRead<CircleRow>('the Circles', (from, to) => circlesQuery().range(from, to))
        const { data, error } = await circlesQuery().limit(CIRCLES_FETCH_LIMIT)
        if (error) throw new Error(error.message)
        return (data ?? []) as unknown as CircleRow[]
      } catch (e) {
        console.error('[circles index] the Circles could not be read:', e instanceof Error ? e.message : e)
        return null
      }
    })(),
    // Interest browse rail (all topical channels).
    (async (): Promise<CircleInterest[]> => {
      const { data } = await supabase.from('topical_channels').select('id, name, category').order('name')
      return (data ?? []) as CircleInterest[]
    })(),
    // Channels (Pillars) drive the table-of-contents filter.
    (async (): Promise<{ id: string; slug: string; name: string; display_order: number }[]> => {
      const { data } = await supabase
        .from('pillars')
        .select('id, slug, name, display_order')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
      return (data ?? []) as { id: string; slug: string; name: string; display_order: number }[]
    })(),
    // Starter Circles — staff blueprints, gated by the master flag.
    (async (): Promise<Awaited<ReturnType<typeof getActiveTemplates>>> =>
      (await templatesEnabled()) ? getActiveTemplates() : [])(),
  ])

  const rawCircles = readCircles ?? []

  // UNLISTED circles are hidden from every discovery surface below (cards, map, browse rails,
  // counts) — but a member still sees their OWN unlisted circle in the "my circles" band, and the
  // detail page resolves by direct link. So drop them up front unless the viewer belongs to one;
  // everything downstream (facets, map, rollups) then reads the already-filtered set.
  //
  // ⚠️ THIS FILTERS ON AXIS 1 ONLY, AND THAT IS THE POINT (ADR-1015). A Circle's ACCESS mode is a
  // separate axis, and a LISTED closed Circle belongs on this index by name, Host, description and
  // member count — that is the lead funnel the owner asked for. Filtering it out here would delete
  // the feature. What keeps its INSIDE shut is `circles_access_restrictive` plus the detail route's
  // own gate, not this list. `isListedCircle` is used rather than a bare `!c.unlisted` so the axis
  // is named at the one place a future reader would otherwise guess at it.
  // Program rooms (Business Hours, course cohorts) never reach a browse grid, not even "Your Circles":
  // they are linked from their own course or pricing page (SCAN-1581, owner 2026-12-09).
  const all = rawCircles.filter(
    (c) => !isProgramRoom({ spaceSlug: c.space?.slug }) && (isListedCircle(c.unlisted) || myCircleIds.includes(c.id)),
  )

  // Cap check reads the RAW fetch, not the post-filter set: dropping unlisted circles must not make
  // a truncated 500-row fetch look complete (else the "refine to see more" notice would hide).
  const hitFetchCap = !readAll && rawCircles.length === CIRCLES_FETCH_LIMIT
  const domainCount = new Map<string, number>()
  for (const c of all) {
    const d = c.channel?.pillar_id
    if (d) domainCount.set(d, (domainCount.get(d) ?? 0) + 1)
  }
  const selectedDomain = channel ? domains.find((d) => d.slug === channel) ?? null : null

  // ── Facets ──────────────────────────────────────────────────────────────
  const qLower = (q ?? '').trim().toLowerCase()
  let filtered = all.filter((c) => {
    if (selectedDomain && c.channel?.pillar_id !== selectedDomain.id) return false
    if (type === 'in-person' && c.type !== 'in-person') return false
    if (type === 'online' && c.type !== 'online') return false
    // An Interest chip finds a Circle under ANY of the up to three Channels it carries (LIVE-666).
    if (interest && !carriesChannel(c, interest)) return false
    if (qLower) {
      const hay = `${c.name} ${c.about ?? ''} ${c.neighborhood ?? ''} ${c.channel?.name ?? ''}`.toLowerCase()
      if (!hay.includes(qLower)) return false
    }
    return true
  })

  // Operator-FEATURED circles lead the DEFAULT order (LIVE-264). `circles.featured_at` has existed
  // since migration 20260616181000 with a write path in /admin/circles and a `FeaturedBadge` on the
  // card, and until now NO sort branch read it: an operator could feature a circle and nothing
  // moved. It is deliberately confined to the default branch. An explicit sort is the member
  // saying what they want ordered by, and a curated pick must not quietly outrank "most active" or
  // "newest"; featuring is a nudge on the browse order, not an override of a stated one.
  // `featured_at` doubles as the ordering key inside the band, so the most recent pick leads.
  const byFeatured = (a: CircleRow, b: CircleRow) => {
    if (!a.featured_at && !b.featured_at) return 0
    if (!a.featured_at) return 1
    if (!b.featured_at) return -1
    return b.featured_at.localeCompare(a.featured_at)
  }
  const byMember = (a: CircleRow, b: CircleRow) => b.member_count - a.member_count
  if (sort === 'active') filtered = [...filtered].sort(byMember)
  else if (sort === 'new') filtered = [...filtered].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))
  else if (sort === 'open')
    filtered = [...filtered].sort((a, b) => b.member_cap - b.member_count - (a.member_cap - a.member_count))

  // THE DEFAULT ORDER IS THE HONEST ONE (SCAN-1582, lib/circles/index-order.ts): who runs it in the
  // owner's ruled order, then a meetup on the calendar, a meetup held lately, nearest to home, newest.
  // It used to be featured, Boosted, then NAME under a menu that said "Nearest", which was not true.
  // A feature or a Crew Boost (LIVE-264, LIVE-756) still lifts a Circle, inside its own group and in
  // this default order only: an explicit sort is the member saying what they want ordered by.
  const now = new Date()
  const pulse = await loadCirclePulse('viewer', filtered.map((c) => c.id), now)
  if (!sort || sort === 'nearest') {
    const boosted = await activeBoostIds('circle', filtered.map((c) => c.id))
    const byBoost = (a: CircleRow, b: CircleRow) => Number(boosted.has(b.id)) - Number(boosted.has(a.id))
    const honest = honestCircleOrder(now)
    const facts = (c: CircleRow) => ({
      name: c.name,
      kind: circleKind({ slug: c.slug, spaceType: c.space?.type, spaceSlug: c.space?.slug, featuredAt: c.featured_at, hubId: c.hub?.id }),
      nextAt: pulse.get(c.id)?.nextAt,
      lastAt: pulse.get(c.id)?.lastAt,
      miles:
        home && c.type === 'in-person' && c.latitude != null && c.longitude != null
          ? milesBetween(home, { lat: c.latitude, lng: c.longitude })
          : null,
      createdAt: c.created_at,
    })
    const kindOnly = (c: CircleRow) => ({ ...facts(c), nextAt: null, lastAt: null, miles: null, createdAt: '', name: '' })
    filtered = [...filtered].sort(
      (a, b) => honest(kindOnly(a), kindOnly(b)) || byFeatured(a, b) || byBoost(a, b) || honest(facts(a), facts(b)),
    )
  }
  const card = (c: CircleRow) => toCardData(c, pulse.get(c.id), now)

  const myCircles = filtered.filter((c) => myCircleIds.includes(c.id))
  const discover = filtered.filter((c) => !myCircleIds.includes(c.id))

  // Starter Circles — staff blueprints surfaced as virtual, claim-able circles. Gated by
  // the master flag; they honor the same facets as real circles. The card id is synthetic
  // and links to /circles/starter/<slug>, never to a live circle.
  const starterSeeds: StarterSeed[] = starterTemplates.map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    card: t.card,
    oneLiner: t.oneLiner,
    primaryPillar: t.primaryPillar,
  }))
  const starterCards: CircleCardData[] = starterTemplates
    .filter((t) => {
      if (selectedDomain && t.primaryPillar !== selectedDomain.slug) return false
      if (type === 'online') return false // Starters default to in-person
      if (interest) return false // Starters carry no Channel binding
      if (qLower) {
        const hay = `${t.name} ${t.card} ${t.oneLiner}`.toLowerCase()
        if (!hay.includes(qLower)) return false
      }
      return true
    })
    .map((t) => ({
      id: `starter-${t.slug}`,
      name: t.name,
      slug: t.slug,
      about: t.card || t.oneLiner,
      type: 'in-person' as const,
      member_count: 0,
      member_cap: 0,
      status: 'active',
      context: PILLAR_LABELS[t.primaryPillar],
      imageUrl: t.imageUrl,
      isStarter: true,
      primaryPillar: t.primaryPillar,
    }))

  // Members first, then the Starters to claim, then the rest of discovery.
  const cards: CircleCardData[] = [...myCircles.map(card), ...starterCards, ...discover.map(card)]

  // Near-you data (in-person, located) from the unfiltered set.
  const locatable: CircleLocatable[] = all
    .filter((c) => c.type === 'in-person' && c.latitude != null && c.longitude != null)
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      latitude: c.latitude as number,
      longitude: c.longitude as number,
      neighborhood: c.neighborhood,
    }))

  // The map opens when there are located real circles OR Starters to scatter near the viewer.
  const showMap = locatable.length > 0 || starterSeeds.length > 0

  // Flywheel: circles >=80% of cap are "filling up" — a nudge to open the next door.
  const nearlyFullCount = all.filter((c) => c.member_cap > 0 && c.member_count / c.member_cap >= 0.8).length

  // Interest browse (counts from full set, top by count).
  const interestCount = new Map<string, number>()
  for (const c of all)
    for (const id of circleChannelIds(c)) interestCount.set(id, (interestCount.get(id) ?? 0) + 1)
  const interestChips: InterestChip[] = interests
    .map((i) => ({ ...i, count: interestCount.get(i.id) ?? 0 }))
    .filter((i) => i.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)

  // Region browse (nexus rollup from full set).
  const nexusMap = new Map<string, NexusRollup>()
  for (const c of all) {
    const nx = c.hub?.nexus
    if (nx) {
      const prev = nexusMap.get(nx.id)
      nexusMap.set(nx.id, { name: nx.name, slug: nx.slug, count: (prev?.count ?? 0) + 1 })
    }
  }
  const nexuses = [...nexusMap.values()].sort((a, b) => b.count - a.count).slice(0, 8)

  // Channel quick-filter: All + EVERY active Channel (Pillar), so the full set of tags
  // always shows as the taxonomy — Mind / Body / Spirit / Expression — even at count 0.
  const channelLinks: ChannelLink[] = [
    { href: '/circles', label: 'All', count: all.length, active: !channel },
    ...domains.map((d) => ({
      href: `/circles?channel=${d.slug}`,
      label: d.name,
      count: domainCount.get(d.id) ?? 0,
      active: channel === d.slug,
    })),
  ]

  // Starting a Circle is FREE for any signed-in member (LIVE-220). This used to ask
  // the capability layer and hand a free member the upgrade popup; `circle.create` is
  // now granted to every signed-in profile (lib/core/capabilities.ts, FIRST ONE FREE /
  // ADR-908) and the quantity cap lives at publish (the `circle_host` meter), so the
  // only question left on the door is "are you signed in".
  const canStartCircle = !!user

  return {
    content: {
      title,
      description,
      body: body ?? null,
      heroImage: heroImage ?? null,
      ctaLabel: ctaLabel ?? null,
      ctaHref: ctaHref ?? null,
    },
    signedIn: !!user,
    canCreate: canStartCircle,
    interests,
    channelLinks,
    cards,
    listedCount: all.length,
    myCircleIds,
    locatable,
    starterSeeds,
    showMap,
    nearlyFullCount,
    hitFetchCap,
    readFailed: readCircles === null,
    fetchLimit: CIRCLES_FETCH_LIMIT,
    filtering,
    interestChips,
    nexuses,
    selectedInterest: interest ?? null,
    selectedChannel: channel ?? null,
  }
}
