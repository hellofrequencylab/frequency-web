import Link from 'next/link'
import type { EventRow } from '@/app/(main)/events/index-data'
import { eventCoverFallback } from '@/lib/feature-builder/covers'
import { EventHostMark } from './event-host-mark'
import type { EventsIndexData } from '@/app/(main)/events/index-data'
import { scoreEventsForViewer } from '@/lib/events/matching'
import { eventBlurb } from '@/lib/ai/event-blurb'
import { TICKETING_ENABLED } from '@/lib/events/ticketing'
import { SHORT_MONTH_LABELS } from '@/lib/events/calendar-grid'
import { FqIcon } from '@/components/frequency/icon'
import { GoButton } from '@/components/frequency/members/go-button'
import { planAroundYou, toAyItem, type AyItem, type AyMapPin, type AyReason, type AyTag } from './around-you-items'
import { AyCountdown, AyPulse, AyTicker } from './around-you-live'
import { FqMapTile } from './events-map-lightbox'

// AROUND YOU (SCAN-975, owner 2026-10-16 on /events: "Make a feature around you area out of the red section
// ... feature either the latest upcoming, or what they've RSVPd to ... a dynamic ticker list, a few event
// cards, a map"). It replaces the For you lane and the Your week panel with one smart feature:
//
//   ┌ SPOTLIGHT: your next event, or your best pick      │ MAP TILE (opens the lightbox)      ┐
//   │ three cards: the balance of yours, picks, filling up                                    │
//   │ Around you line + pulse strip (live, starting soon, filling up), compact (LIVE-1014)    │
//   │ TICKER: Yours · For you · Week · Near, one horizontal strip                             │
//   └─────────────────────────────────────────────────────────────────────────────────────────┘
//
// ONE BLOCK (SCAN-997, owner 2026-10-17: "close that huge gap ... the top area is a block with no long right
// column"). Every row spans the feature's full width, so no column can outgrow its neighbour and push the
// library down; the map tile only ever sits beside the spotlight, at the spotlight's height.
//
// The plan (around-you-items.ts planAroundYou) decides what leads; this file only draws it. The one slow read
// is the viewer's ranked picks (embedding scores) and the spotlight's one plain why line, so the body
// mounts this behind <Suspense> with a frame of the same shape, and both fail safe: no scores, no picks,
// and the feature still leads with their own next event or what is coming up.

const REASON: Record<AyReason, string> = {
  next: 'Up next for you',
  pick: 'Picked for you',
  featured: 'Featured near you',
  soon: 'Coming up next',
}

function needsTicket(i: AyItem, joinMode: string | null | undefined, priceCents: number | null): boolean {
  if (!TICKETING_ENABLED || joinMode === 'rsvp') return false
  return joinMode === 'tickets' || (priceCents ?? 0) > 0 || (!!i.price && i.price !== 'Free')
}

/** The headline under "Around you": what this member's week looks like, in one plain line. */
function summaryLine(plan: ReturnType<typeof planAroundYou>, signedIn: boolean, homeLabel: string | null): string {
  const where = homeLabel ? ` around ${homeLabel}` : ' near you'
  if (!signedIn) return `What is coming up${where}. Sign in and this fills with your own week and picks.`
  const parts: string[] = []
  if (plan.goingWeek > 0) parts.push(`You are going to ${plan.goingWeek} ${plan.goingWeek === 1 ? 'thing' : 'things'} this week`)
  else if (plan.goingTotal > 0) parts.push(`You have ${plan.goingTotal} coming up`)
  if (plan.picks > 0) parts.push(`${plan.picks} more picked for you${where}`)
  if (parts.length === 0) return `Nothing on your calendar yet. Here is what is coming up${where}.`
  return `${parts.join(', and ')}.`
}

export async function FqAroundYou({ data, mapItems }: { data: EventsIndexData; mapItems: AyMapPin[] }) {
  const { myProfileId, sortedEvents, nowDate, homeLabel, hasHome } = data
  const rows = sortedEvents.filter((e) => !e.is_cancelled)
  const byRow = new Map(rows.map((e) => [e.id, e]))
  const items = rows.map((e) => toAyItem(e, data))

  let pickIds: string[] = []
  if (myProfileId) {
    try {
      const ranked = await scoreEventsForViewer(myProfileId, [...byRow.keys()])
      pickIds = ranked.map((r) => r.eventId)
    } catch {
      pickIds = []
    }
  }
  const plan = planAroundYou(items, pickIds, { now: nowDate.getTime(), hasHome })
  if (!plan.spotlight) return null

  const spot = plan.spotlight.item
  const spotRow = byRow.get(spot.id)
  const why =
    myProfileId && plan.spotlight.reason === 'pick' ? await eventBlurb(myProfileId, spot.id).catch(() => null) : null

  return (
    <section className="ay" aria-labelledby="ay-h">
      <div className="ay-top">
        <article className={`ay-spot is-${plan.spotlight.reason}`}>
          <Link
            href={`/events/${spot.slug}`}
            className="ay-spot-cover"
            tabIndex={-1}
            aria-hidden="true"
          >
            {/* The spotlight is the first photo on /events, so it is an eager, high-priority <img> the
                browser finds in the HTML, not a background it finds after the CSS (PERF-014). */}
            {spot.cover && (
              // eslint-disable-next-line @next/next/no-img-element -- a stored upload at its own size, never the paid optimizer
              <img
                className="ev-ph"
                src={spot.cover}
                alt=""
                fetchPriority="high"
                decoding="async"
                data-fallback={eventCoverFallback(spot.title)}
                suppressHydrationWarning
                style={spot.coverFocus ? { objectPosition: spot.coverFocus } : undefined}
              />
            )}
            <EventHostMark space={spotRow?.host_space} />
            {spotRow && (
              <span className="ev-date">
                <b>{Number(spotRow.starts_at.slice(8, 10))}</b>
                <i>{SHORT_MONTH_LABELS[Number(spotRow.starts_at.slice(5, 7)) - 1]}</i>
              </span>
            )}
          </Link>
          <div className="ay-spot-b">
            <span className="ay-tag">
              {plan.spotlight.reason === 'next' ? <FqIcon name="check" /> : <FqIcon name="zap" />}
              {REASON[plan.spotlight.reason]}
            </span>
            <Link href={`/events/${spot.slug}`} className="ay-spot-t">
              {spot.title}
            </Link>
            <AyCountdown item={spot} />
            {why && <span className="ev-why">{why}</span>}
            <div className="ev-stats">
              <span>
                <FqIcon name="contacts" />
                {/* LIVE-3514: nobody yet reads as an open door, not an empty room. */}
                {spot.goingCount > 0 ? `${spot.goingCount} going` : 'Open to everyone'}
                {spot.spotsLeft != null && ` · ${spot.spotsLeft === 0 ? 'Waitlist' : `${spot.spotsLeft} left`}`}
              </span>
              {spot.price && (
                <span className="ev-price">
                  <FqIcon name="ticket" />
                  {spot.price}
                </span>
              )}
              {spot.place && (
                <span>
                  <FqIcon name="pin" />
                  {spot.place}
                </span>
              )}
            </div>
            <div className="ay-spot-acts">
              {spotRow && needsTicket(spot, spotRow.join_mode, spotRow.price_cents) ? (
                <Link className="btn pa sm" href={`/events/${spot.slug}`}>
                  <FqIcon name="ticket" />
                  {spot.price ? `Tickets · ${spot.price}` : 'Tickets'}
                </Link>
              ) : myProfileId ? (
                <GoButton eventId={spot.id} slug={spot.slug} going={spot.going} />
              ) : (
                <Link className="btn pa sm" href={`/events/${spot.slug}`}>
                  RSVP
                </Link>
              )}
              <Link className="btn sm" href={`/events/${spot.slug}`}>
                {spot.going ? 'Your details' : 'See details'}
              </Link>
            </div>
          </div>
        </article>
        <FqMapTile items={mapItems} homeLabel={homeLabel} />
      </div>

      {plan.supporting.length > 0 && (
        <ul className="ay-trio" aria-label="More around you">
          {plan.supporting.map(({ item, tag }) => (
            <li key={item.id}>
              <AyCard item={item} tag={tag} space={byRow.get(item.id)?.host_space} />
            </li>
          ))}
        </ul>
      )}

      {/* LIVE-1014: the Around you line and its pulse sit UNDER the feature and the map (owner, 2026-10-19), one
          compact row, so the spotlight leads the page. LIVE-3513: a signed-out visitor has no week of their own, so the
          line, the pulse and the ticker only repeated the spotlight (the same event four times before the list on a
          phone). They show for members; a visitor goes from the spotlight and map straight to the full list. */}
      {myProfileId ? (
        <>
      <div className="ay-line">
        <h2 id="ay-h" className="h3">
          <span className="orb ev-orb" aria-hidden="true" />
          Around you
        </h2>
        <span className="t2">{summaryLine(plan, !!myProfileId, homeLabel)}</span>
      </div>
      <AyPulse items={plan.pulse} />

      {plan.defaultTab && <AyTicker tabs={plan.tabs} defaultTab={plan.defaultTab} />}
        </>
      ) : null}
    </section>
  )
}

function AyCard({ item, tag, space }: { item: AyItem; tag: AyTag; space: EventRow['host_space'] }) {
  return (
    <Link href={`/events/${item.slug}`} className="ay-card">
      <span className="ay-card-cover">
        {/* Lazy, so a card further along the row is fetched only as it nears the screen (PERF-014). */}
        {item.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- a stored upload at its own size, never the paid optimizer
          <img
            className="ev-ph"
            src={item.cover}
            alt=""
            loading="lazy"
            data-fallback={eventCoverFallback(item.title)}
            suppressHydrationWarning
            decoding="async"
            style={item.coverFocus ? { objectPosition: item.coverFocus } : undefined}
          />
        )}
        <EventHostMark space={space} />
        <span className={tag === 'Going' ? 'ev-badge feat' : tag === 'Filling up' ? 'ev-badge warm' : 'ev-badge'}>{tag}</span>
      </span>
      <span className="ay-card-b">
        <span className="ev-when">{item.when}</span>
        <span className="ay-card-t">{item.title}</span>
        <span className="t2">
          {[item.goingCount > 0 ? `${item.goingCount} going` : null, item.place].filter(Boolean).join(' · ')}
        </span>
      </span>
    </Link>
  )
}
