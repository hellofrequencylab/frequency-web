import Link from 'next/link'
import { formatWhen } from '@/app/(main)/events/index-data'
import { FqIcon } from '@/components/frequency/icon'
import { GoButton } from '@/components/frequency/members/go-button'
import { eventCoverFallback } from '@/lib/feature-builder/covers'
import { listCalendarEngagement } from '@/lib/events/store'
import { publicVisibleLocation } from '@/lib/events/visible-location'
import { TICKETING_ENABLED } from '@/lib/events/ticketing'
import { SHORT_MONTH_LABELS } from '@/lib/events/calendar-grid'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { HOME_TZ, isEventPast } from '@/lib/time/zone'

// THE EVENT INSIDE A POST (Feed rethink step 3, LIVE-4893). A post that links an event
// (lib/feed/post-event-link.ts) shows it here, under the words: cover, date, when, where, who is going,
// and the real Go / Going button, so a friend's "I'm going to this" is one tap from a seat.
//
// 🔴 WHO MAY SEE THE EVENT IS THE EVENT'S OWN RULE, NOT THE POST'S. The read is on the SESSION client,
// so the events read policy decides (public / unlisted, the host, Circle-only for that Circle's
// members, drafts for their author). A post linking an event the viewer may not open draws no card;
// the link in the words stays and the event page answers it, as before. The venue line is the
// not-attending one (publicVisibleLocation), because this card cannot prove the viewer is going.
// Going counts and the cover come from listCalendarEngagement, the same figure /events shows.

type Row = {
  id: string
  slug: string
  title: string
  starts_at: string
  ends_at: string | null
  status: string
  removed_at: string | null
  is_cancelled: boolean | null
  join_mode: string
  price_cents: number | null
  capacity: number | null
  attendance_mode: string
  hide_address: boolean
  location: string | null
  city: string | null
  region: string | null
}

const SELECT =
  'id, slug, title, starts_at, ends_at, status, removed_at, is_cancelled, join_mode, price_cents, capacity, attendance_mode, hide_address, location, city, region'

export async function PostEvent({ slug, myProfileId }: { slug: string; myProfileId: string }) {
  // A signed-out reader (the open Feed preview) has no session to ask, and reading cookies there would
  // make a cached page dynamic, so they get the public listing gate on the service read instead.
  const { data, error } = myProfileId
    ? await (await createClient()).from('events').select(SELECT).eq('slug', slug).maybeSingle()
    : await createAdminClient().from('events').select(SELECT).eq('slug', slug).eq('visibility', 'public').maybeSingle()
  const e = data as Row | null
  // Fail-safe: a read error, a miss, a draft, a removed event — the post stands alone, as it always has.
  if (error || !e || e.status !== 'published' || e.removed_at) return null

  const [engagement, mine] = await Promise.all([
    listCalendarEngagement([e.id]),
    // The viewer's own answer, pinned to their profile id (the service read cannot widen it).
    myProfileId
      ? createAdminClient()
          .from('event_rsvps')
          .select('status, approval_status')
          .eq('event_id', e.id)
          .eq('profile_id', myProfileId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const eng = engagement.get(e.id)
  const going = eng?.going ?? 0
  const cover = eng?.coverUrl || eventCoverFallback(e.title)
  const rsvp = mine.data as { status: string | null; approval_status: string | null } | null
  const imGoing = rsvp?.status === 'going' && rsvp.approval_status !== 'pending'

  const now = new Date()
  const past = isEventPast(e.starts_at, e.ends_at, HOME_TZ, now)
  const ticket = TICKETING_ENABLED && e.join_mode !== 'rsvp' && (e.join_mode === 'tickets' || (e.price_cents ?? 0) > 0)
  const where = e.attendance_mode === 'online' ? 'Online' : publicVisibleLocation(e)
  const day = Number(e.starts_at.slice(8, 10))
  const mon = SHORT_MONTH_LABELS[Number(e.starts_at.slice(5, 7)) - 1]
  const attendance = e.capacity != null ? `${going} of ${e.capacity} going` : going > 0 ? `${going} going` : null
  const href = `/events/${e.slug}`

  return (
    <div className={e.is_cancelled || past ? 'fa-evt off' : 'fa-evt'} data-post-event={e.slug}>
      <Link href={href} className="fa-evt-cover" tabIndex={-1} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a stored upload at its own size, never the paid optimizer */}
        <img src={cover} alt="" loading="lazy" decoding="async" style={eng?.coverFocus ? { objectPosition: eng.coverFocus } : undefined} />
        <span className="fa-evt-date">
          <b>{day}</b>
          <i>{mon}</i>
        </span>
      </Link>
      <div className="fa-evt-b">
        <span className="fa-evt-when">
          {e.is_cancelled ? 'Cancelled' : past ? 'This one has happened' : formatWhen(e.starts_at, now)}
        </span>
        <Link href={href} className="fa-evt-t">
          {e.title}
        </Link>
        {(where || attendance) && (
          <span className="fa-evt-meta">
            {where && (
              <span>
                <FqIcon name={e.attendance_mode === 'online' ? 'globe' : 'pin'} />
                {where}
              </span>
            )}
            {attendance && (
              <span>
                <FqIcon name="contacts" />
                {attendance}
              </span>
            )}
          </span>
        )}
      </div>
      {!e.is_cancelled && !past && (
        <div className="fa-evt-go">
          {ticket ? (
            <Link className="btn sm" href={href}>
              <FqIcon name="ticket" />
              Tickets
            </Link>
          ) : myProfileId ? (
            <GoButton eventId={e.id} slug={e.slug} going={imGoing} />
          ) : (
            <Link className="btn sm" href={href}>
              RSVP
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
