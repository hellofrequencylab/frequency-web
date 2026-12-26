import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { TemplateHeaderArt } from '@/components/circles/template-art'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import { EmptyState } from '@/components/ui/empty-state'
import { Suspense } from 'react'
import '@/app/themes/active/members-b'
import type { CirclesIndexData } from '@/lib/circles/index-data'
import type { CircleCardData } from '@/components/circles/circle-card'
import { NewCircleCompose } from '@/components/compose/new-circle-compose'
import { MapZone } from '@/components/circles/circles-map'
import { FqFacetMenu, FqFindField, FqClearLink, type Params } from '@/components/frequency/members/shared/kit-tools'
import { FqCirclesMapBanner, FqFindNearMe } from './circles-map'
import { HubLinks } from '@/components/frequency/members/shared/hub-links'
import { hubLinks } from '@/components/frequency/members/shell/nav'
import { templatesEnabled } from '@/lib/circles/templates-data'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import { fqPlaceholderArt } from '@/lib/frequency/placeholder-art'
import type { CircleKind } from '@/lib/circles/kind'
import { distanceLabel, milesBetween } from '@/lib/feed/home-rank'
import { BROWSE_TOOLS_FLOOR, circleKindLabel, circleStandingLine } from '@/lib/circles/index-order'
import { FOUNDING_PLACE } from '@/lib/site'

// CIRCLES, FREQUENCY BODY (templates/members/Circles.html). The head with Start a Circle, the
// viewer's own Circles as photo cards, then everything else under "Near you" with the Channel chips.
// Everything is the live index read (getCirclesIndexData): the cards, the viewer's memberships and
// the Channel filters (real links, so the filter stays shareable and server-side).
//
// STRIPPED TO THE CORE (SCAN-1582, owner 2026-12-09: "We're starting with minimal community groups and
// almost no authentic action. I want to strip it down to the core things and not over promise").
// While there are fewer than BROWSE_TOOLS_FLOOR listed Circles the page is three things: what a Circle
// is, the Circles that exist as ONE list in the ruled order (Community, House, local Spaces) with a
// Start a Circle tile leading it, and a row of ideas. No search, filters, sort, map, jump chips or
// shelves: tools for a big directory make a small one look emptier than it is. All of them come back
// by themselves at the floor, which is the shelved layout further down. In both sizes:
//   - a card never prints a tiny head count; it names its Host (lib/circles/index-order.ts)
//   - Starter Circles are IDEAS under Start a Circle, never cards reading "0 members"
//   - the order is the honest one from the data layer: a meetup coming up, a meetup held lately,
//     nearest, newest. Member count never ranks anything on the default view.
//   - no Business strip and no "filling up" nudge: neither is about finding a Circle.
//
// THE HYBRID RULE (owner, design pass): the reference shows chips and cards only; the platform's
// Circles index also searches, filters by format and Channel, sorts, maps, features, nudges when
// Circles fill up and links the network's regions. All of it stays, drawn in the kit: the find row
// (kit-tools.tsx) under the head, the map behind "Find circles near me", a Featured row, the filling
// up nudge as a soft panel, and Explore the network as chips at the foot.
//
// THE FRAME (SCAN-880). The hub renders inside MembersBody, the members kit's page frame every other
// Frequency member body wears (the `data-kit="members"` scope and the kit's `.ap-main` column), so it
// sits on the members wash like the rest of the member site instead of drawing bare in the shell.
// STARTER CIRCLES (SCAN-880) are their own titled section, never mixed into "Near you", and every one
// carries art: its own image, else a brand photo picked from its slug (lib/frequency/placeholder-art).

const FORMATS = [
  { value: 'in-person', label: 'In person' },
  { value: 'online', label: 'Online' },
]
const SORTS = [
  { value: 'nearest', label: 'Meeting next' },
  { value: 'active', label: 'Most members' },
  { value: 'new', label: 'Newest' },
  { value: 'open', label: 'Open spots' },
]

/** A card's art: its own image, else a brand photo picked from its slug, so no card is a blank block. */
export function circleTileArt(c: Pick<CircleCardData, 'imageUrl' | 'isStarter' | 'slug'>): string | null {
  return c.imageUrl || fqPlaceholderArt(c.slug)
}

function CircleTile({ c, next }: { c: CircleCardData; next?: string }) {
  const art = circleTileArt(c)
  const href = c.isStarter ? `/circles/starter/${c.slug}` : `/circles/${c.slug}`
  const place = c.context ?? (c.type === 'online' ? 'Online' : null)
  // The viewer's own Circle reads its members-only meetups too (nextMeetups); every other card shows
  // the next PUBLIC one from the data layer. No meetup, no line: the card never implies a schedule.
  const when = next ?? c.nextMeetup ?? null
  const label = circleKindLabel(c)
  return (
    <Link className="card fqm-card" href={href}>
      <span className="ph" style={art ? { backgroundImage: `url('${art}')` } : undefined}>
        {c.isFeatured ? <span className="tag glass fqm-corner">Featured</span> : label && <span className="tag glass fqm-corner">{label}</span>}
      </span>
      <span className="fqm-card-b">
        <span className="h3">{c.name}</span>
        {c.about && <span className="t2 fqm-body-ink mc-clamp-2">{c.about}</span>}
        <span className="t2">{circleStandingLine(c)}</span>
        {when && <span className="t2 fqm-body-ink">Next: {when}</span>}
        {place && <span className="t2">{place}</span>}
      </span>
    </Link>
  )
}

/** WHAT A CIRCLE IS, said once (SCAN-1582). A native disclosure, so it needs no script: open for a
 *  member with no Circle yet, folded to a "What's a Circle?" pill once they belong to one. */
function WhatIsACircle({ open }: { open: boolean }) {
  return (
    <details className="fqm-what" open={open}>
      <summary className="btn sm">What&rsquo;s a Circle?</summary>
      <div className="soft fqm-what-b">
        <div className="fqm-what-g">
          <span className="stack fqm-gap-sm">
            <span className="h3">Small on purpose.</span>
            <span className="t2">A handful of people who know each other&rsquo;s names. A group, not an audience.</span>
          </span>
          <span className="stack fqm-gap-sm">
            <span className="h3">One thing, on repeat.</span>
            <span className="t2">A walk, a morning sit, a craft table, a game night. Same time, most weeks, in person when it can be.</span>
          </span>
          <span className="stack fqm-gap-sm">
            <span className="h3">Anyone can start one.</span>
            <span className="t2">Pick your thing and a time, then invite a few neighbors. It&rsquo;s free to start and free to join.</span>
          </span>
          <span className="stack fqm-gap-sm">
            <span className="h3">Add a plan when you want one.</span>
            <span className="t2">Follow a few Channels for your topics. Run a Program for a ready-made format, or take a Journey together.</span>
          </span>
        </div>
        <p className="t2 fqm-what-n">
          We are just getting going in {FOUNDING_PLACE}, so the list is short. Every Circle on it is real.
        </p>
      </div>
    </details>
  )
}

/** How many Starter ideas the index shows before "See all". Two rows of three. */
const IDEA_TILES = 6

/** Starter Circles as IDEAS TO START (SCAN-1582, LIVE-3296). Each is a photo, a name, one line on
 *  what it is, and "Start this Circle": never a member count, a Host or a place, because a Starter is
 *  a plan and not a group (they once read as twelve empty Circles). */
function StarterIdeas({ starters }: { starters: CircleCardData[] }) {
  if (starters.length === 0) return null
  const tiles = starters.slice(0, IDEA_TILES)
  return (
    <section className="sec" id="ideas" aria-labelledby="ideas-h">
      <div className="sec-h">
        <span id="ideas-h" className="h2">Start one of these.</span>
        <span className="meta">
          {starters.length > tiles.length ? (
            <Link href="/circles/templates">See all {starters.length} ideas</Link>
          ) : (
            'Ready-made plans'
          )}
        </span>
      </div>
      <p className="t2 fqm-idea-n">
        Each idea comes with a plan for your first meetup, a short list of what you need and an invite you can copy. Pick one, set a time, invite three people.
      </p>
      <div className="g3">
        {tiles.map((c) => (
          <Link key={c.id} className="card fqm-card" href={`/circles/starter/${c.slug}`}>
            {c.imageUrl || !c.primaryPillar ? (
              <span className="ph" style={c.imageUrl ? { backgroundImage: `url('${c.imageUrl}')` } : undefined} />
            ) : (
              <span className="ph">
                <TemplateHeaderArt slug={c.slug} primaryPillar={c.primaryPillar} />
              </span>
            )}
            <span className="fqm-card-b">
              <span className="h3">{c.name}</span>
              {c.about && <span className="t2 fqm-body-ink mc-clamp-2">{c.about}</span>}
              <span className="t2 fqm-idea-go">Start this Circle</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

/** The Circles hub row. Starter Circles drops out while its flag is off (the page would only say so). */
async function CirclesHubLinks() {
  const starterOpen = await templatesEnabled()
  return (
    <HubLinks
      title="Circles"
      links={(v) => hubLinks('/circles', v).filter((l) => starterOpen || l.href !== '/circles/templates')}
    />
  )
}

const SHELF_CAP = 6

/** Resonant near you: circles sharing a Channel with the member's own circles lead, then the closest.
 *  With a home base only in-person circles within 40 miles qualify, ranked by distance with a 15 mile
 *  head start for a shared Channel. Without one, the shelf is the circles that share a Channel. */
function resonantFor(cards: CircleCardData[], home: { lat: number; lng: number } | null, mine: Set<string>): CircleCardData[] {
  const shared = (c: CircleCardData) => (c.channelIds ?? []).some((id) => mine.has(id))
  if (!home) {
    return cards.filter(shared).sort((a, b) => b.member_count - a.member_count)
  }
  return cards
    .filter((c) => c.type === 'in-person' && c.latitude != null && c.longitude != null)
    .map((c) => ({ c, mi: milesBetween(home, { lat: c.latitude as number, lng: c.longitude as number }) }))
    .filter((x) => x.mi <= 40)
    .sort((a, b) => a.mi - (shared(a.c) ? 15 : 0) - (b.mi - (shared(b.c) ? 15 : 0)) || b.c.member_count - a.c.member_count)
    .map((x) => ({ ...x.c, context: [x.c.context, distanceLabel(x.mi)].filter(Boolean).join(' · ') }))
}

/** One titled shelf: the first six cards, the rest behind a native Show more (no script). */
function Shelf({
  id,
  title,
  note,
  circles,
  lead,
  empty,
}: {
  id: string
  title: string
  note: string
  circles: CircleCardData[]
  lead?: React.ReactNode
  empty?: React.ReactNode
}) {
  if (circles.length === 0 && !empty) return null
  const more = circles.slice(SHELF_CAP)
  return (
    <section className="sec" id={id} aria-labelledby={`${id}-h`}>
      <div className="sec-h">
        <span id={`${id}-h`} className="h2">{title}</span>
        <span className="meta">{note}</span>
      </div>
      {lead}
      {circles.length === 0 ? (
        empty
      ) : (
        <>
          <div className="g3">
            {circles.slice(0, SHELF_CAP).map((c) => (
              <CircleTile key={c.id} c={c} />
            ))}
          </div>
          {more.length > 0 && (
            <details className="fqm-more">
              <summary className="btn sm">Show {more.length} more</summary>
              <div className="g3">
                {more.map((c) => (
                  <CircleTile key={c.id} c={c} />
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  )
}

/** The sticky section index: anchors to each shelf that is on the page. */
function ShelfIndex({ shelves }: { shelves: { id: string; label: string }[] }) {
  return (
    <nav className="chips fqm-shelf-index" aria-label="Sections">
      {shelves.map((s) => (
        <a key={s.id} className="chip" href={`#${s.id}`}>
          {s.label}
        </a>
      ))}
    </nav>
  )
}

export function FqCirclesBody({
  data,
  params,
  nextMeetups,
  home = null,
}: {
  data: CirclesIndexData
  params: Params
  /** The viewer's own Circles' next meetup, by Circle id (lib/circles/next-meetups.ts). */
  nextMeetups?: Map<string, string>
  /** The viewer's home base, for ranking circles by distance. */
  home?: { lat: number; lng: number } | null
}) {
  const {
    cards,
    myCircleIds,
    channelLinks,
    signedIn,
    canCreate,
    interests,
    filtering,
    content,
    showMap,
    locatable,
    listedCount,
    hitFetchCap,
    readFailed,
    fetchLimit,
    interestChips,
    nexuses,
  } = data
  const mine = new Set(myCircleIds)
  const yours = cards.filter((c) => mine.has(c.id))
  const starters = cards.filter((c) => c.isStarter && !mine.has(c.id))
  const near = cards.filter((c) => !c.isStarter && !mine.has(c.id))
  // The query also filters memberships. Count those matches and keep their next meetup visible.
  const matches = [...yours, ...near]
  const shelfOf = (k: CircleKind) => near.filter((c) => c.kind === k)
  const myChannels = new Set(yours.flatMap((c) => c.channelIds ?? []))
  const resonant = resonantFor(near.filter((c) => c.kind === 'community'), home, myChannels).slice(0, 12)
  const resonantIds = new Set(resonant.map((c) => c.id))
  const gathering = [...near.filter((c) => c.kind === 'community' && !resonantIds.has(c.id))].sort((a, b) => b.member_count - a.member_count).slice(0, 12)
  const frequencyShelf = shelfOf('frequency')
  const communityShelf = shelfOf('community')
  const businessShelf = shelfOf('business')
  const shelfIndex = [
    { id: 'community', label: 'Community' },
    resonant.length > 0 && { id: 'near-you', label: 'Near you' },
    gathering.length > 0 && { id: 'gathering', label: 'Gathering' },
    yours.length > 0 && { id: 'your-circles', label: 'Yours' },
    frequencyShelf.length > 0 && { id: 'frequency', label: 'House' },
    businessShelf.length > 0 && { id: 'business', label: 'Local Spaces' },
    starters.length > 0 && { id: 'ideas', label: 'Ideas' },
  ].filter((x): x is { id: string; label: string } => !!x)
  const anyFilter = filtering || !!params.sort
  // One plain list until there is enough to browse; an explicit search or filter link still works.
  const plain = !anyFilter && listedCount < BROWSE_TOOLS_FLOOR
  // The map draws real, located Circles only. It used to scatter Starter pins near the viewer.
  const mapOn = !plain && showMap && locatable.length > 0

  const body = (
    <>
      <MemberHead
        kicker="Community"
        title={<>Find your <span className="serif">Circle.</span></>}
        meta="Small groups that meet regularly around one thing they like doing."
        actions={
          <>
            {signedIn && (
              <div className="row wrap">
                <NewCircleCompose interests={interests} buttonLabel="Start a Circle" canCreate={canCreate} buttonClass="btn pa sm" />
                {canCreate && yours.length > 0 && (
                  <Link className="btn sm" href="/lead">
                    Manage my Circles
                  </Link>
                )}
                {content.ctaLabel && content.ctaHref && (
                  <a className="btn sm" href={content.ctaHref}>
                    {content.ctaLabel}
                  </a>
                )}
              </div>
            )}
          </>
        }
      />
      {content.body && <p className="body fqm-intro">{content.body}</p>}

      {!readFailed && <WhatIsACircle open={yours.length === 0} />}

      {readFailed ? (
        <section className="sec" role="alert">
          <EmptyState
            variant="error"
            title="Circles did not load"
            description="This does not mean there are none. Reload the page to try again."
          />
        </section>
      ) : (
        <>
      {!plain && (
        <>
      <div className="fqm-tools">
        <FqFindField action="/circles" value={params.q} placeholder="Search Circles by name or place" keep={params} />
        <FqFacetMenu label="Format" paramKey="type" options={FORMATS} base="/circles" current={params} />
        {interestChips.length > 0 && (
          <FqFacetMenu
            label="Interest"
            paramKey="interest"
            options={interestChips.map((i) => ({ value: i.id, label: `${i.name} · ${i.count}` }))}
            base="/circles"
            current={params}
          />
        )}
        <FqFacetMenu
          label="Sort"
          paramKey="sort"
          options={SORTS}
          base="/circles"
          current={params.sort ? params : { ...params, sort: 'nearest' }}
          clearable={false}
          icon="chart"
        />
        {mapOn && <FqFindNearMe />}
        <FqClearLink base="/circles" active={anyFilter} />
      </div>
      {mapOn && <FqCirclesMapBanner />}

      {!filtering && <ShelfIndex shelves={shelfIndex} />}

        </>
      )}

      {plain && (
        <>
          {yours.length > 0 && (
            <section className="sec" id="your-circles" aria-labelledby="your-circles-h">
              <div className="sec-h">
                <span id="your-circles-h" className="h2">Your Circles</span>
                <span className="meta">The ones you belong to</span>
              </div>
              <div className="g3">
                {yours.map((c) => (
                  <CircleTile key={c.id} c={c} next={nextMeetups?.get(c.id)} />
                ))}
              </div>
            </section>
          )}
          <section className="sec" id="circles" aria-labelledby="circles-h">
            <div className="sec-h">
              <span id="circles-h" className="h2">{yours.length > 0 ? 'More Circles' : 'Circles near you'}</span>
              <span className="meta">Whatever is meeting next comes first</span>
            </div>
            <div className="g3">
              <div className="card fqm-card fqm-start">
                <span className="fqm-card-b">
                  <span className="k">Yours could be next</span>
                  <span className="h3">Got a thing you love doing? Do it with neighbors.</span>
                  <span className="t2">Pick a regular time, invite three people, and you have a Circle. It is free, and we give you the plan for the first meetup.</span>
                  {signedIn ? (
                    <NewCircleCompose interests={interests} buttonLabel="Start a Circle" canCreate={canCreate} buttonClass="btn pa sm" />
                  ) : (
                    <Link className="btn pa sm" href="/circles/new">
                      Start a Circle
                    </Link>
                  )}
                </span>
              </div>
              {near.map((c) => (
                <CircleTile key={c.id} c={c} />
              ))}
            </div>
          </section>
          <StarterIdeas starters={starters} />
        </>
      )}

      {!plain && !filtering && (
        <>
          {/* Owner, 2026-12-09 (SCAN-1581): the Circles neighbors start lead the page, and the way to
              start one is always on screen, even before any exist. Then House, then local Spaces. */}
          <Shelf id="community" title="Community Circles" note="Started by neighbors to keep their community close" circles={communityShelf} lead={
            <>
              <div className="soft row wrap">
                <span className="grow stack fqm-gap-sm">
                  <span className="h3">Anyone can start a Circle.</span>
                  <span className="t2">Pick one thing you like doing and a regular time, then invite the people on your street.</span>
                </span>
                {signedIn ? (
                  <NewCircleCompose interests={interests} buttonLabel="Start a Circle" canCreate={canCreate} buttonClass="btn pa" />
                ) : (
                  <Link className="btn pa" href="/circles/new">
                    Start a Circle
                  </Link>
                )}
              </div>
              {communityShelf.length > 0 && (
                <nav className="chips fqm-chips" aria-label="Channels">
                  {channelLinks.map((l) => (
                    <Link key={l.href} href={l.href} className={l.active ? 'chip on' : 'chip'} aria-current={l.active ? 'page' : undefined}>
                      {l.label === 'All' ? 'Anything' : l.label}
                    </Link>
                  ))}
                </nav>
              )}
            </>
          } empty={
            <p className="t2">No neighbor Circles yet. Yours could be the first.</p>
          } />
          <Shelf id="near-you" title="Resonant near you" note="Circles that share your interests, and the closest to home" circles={resonant} />
          <Shelf id="gathering" title="Where people are gathering" note="Circles with the most members right now" circles={gathering} />
          {yours.length > 0 && (
            <section className="sec" id="your-circles" aria-labelledby="your-circles-h">
              <div className="sec-h">
                <span id="your-circles-h" className="h2">Your Circles</span>
                <span className="meta">The ones you belong to</span>
              </div>
              <div className="g3">
                {yours.map((c) => (
                  <CircleTile key={c.id} c={c} next={nextMeetups?.get(c.id)} />
                ))}
              </div>
            </section>
          )}
          <Shelf id="frequency" title="House Circles" note="Frequency's own programs, open to everyone" circles={frequencyShelf} />
          <Shelf id="business" title="Circles from local Spaces" note="Run by local businesses and nonprofits" circles={businessShelf} />
          <StarterIdeas starters={starters} />
          {hitFetchCap && (
            <p className="t2 fqm-cap">
              Showing the first {fetchLimit} Circles. Search or filter to find what you are looking for.
            </p>
          )}
        </>
      )}

      {!plain && filtering && (
        <>
      <div className="sec">
        <div className="sec-h">
          <span className="h2">Results</span>
          <span className="meta">
            {matches.length} {matches.length === 1 ? 'Circle' : 'Circles'}
          </span>
        </div>
        <nav className="chips fqm-chips" aria-label="Channels">
          {channelLinks.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={l.active ? 'chip on' : 'chip'}
              aria-current={l.active ? 'page' : undefined}
            >
              {l.label === 'All' ? 'Anything' : l.label}
            </Link>
          ))}
        </nav>
        {hitFetchCap && (
          <p className="t2 fqm-cap">
            Showing the first {fetchLimit} Circles. Search or filter to find what you are looking for.
          </p>
        )}
        {matches.length > 0 ? (
          <div className="g3">
            {matches.map((c) => (
              <CircleTile key={c.id} c={c} next={nextMeetups?.get(c.id)} />
            ))}
          </div>
        ) : (
          <EmptyState
            variant="no-results"
            title="No Circles match these filters."
            description="Try another Channel, or start the Circle you were looking for."
            action={
              <Link className="btn sm" href="/circles">
                See every Circle
              </Link>
            }
          />
        )}
      </div>

        </>
      )}

      {!plain && nexuses.length > 0 && (
        <div className="sec">
          <div className="sec-h">
            <span className="h2">Explore the network</span>
            <span className="meta">Circles by region</span>
          </div>
          <nav className="chips" aria-label="Regions">
            {nexuses.map((nx) => (
              <Link key={nx.slug} className="chip" href={`/spaces/${nx.slug}`}>
                {nx.name} <span className="t2">{nx.count}</span>
              </Link>
            ))}
          </nav>
        </div>
      )}
        </>
      )}
      <Suspense fallback={null}>
        <CirclesHubLinks />
      </Suspense>
    </>
  )

  // The map shares one state between the filter row's button and the pane above the grid, so the
  // whole body sits inside the zone when there is anything to map.
  return (
    <MembersBody>
      {/* The way back to the member's app library. Signed in only: a visitor has no library. */}
      {signedIn && (
        <Link className="mu-back fqm-back" href="/apps">
          <ChevronLeft aria-hidden />
          My apps
        </Link>
      )}
      {mapOn ? (
        <MapZone circles={locatable} starterSeeds={[]}>
          {body}
        </MapZone>
      ) : (
        body
      )}
    </MembersBody>
  )
}
