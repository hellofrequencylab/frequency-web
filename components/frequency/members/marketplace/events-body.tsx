import Link from 'next/link'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import { EmptyState } from '@/components/ui/empty-state'
import '@/app/themes/active/members-market'
import type { MarketItem } from '@/lib/commerce/types'
import { FqItemGrid, type FqGridItem } from './item-grid'
import { FqAreaTip } from './area-nav'
import { marketCard } from './market-card'

// THE EVENTS AREA (design_handoff_marketplace_redesign §3.3; Daniel's ruling 2026-12-07). Ticketed
// events from Spaces, shown as products like the other areas and bought on the Marketplace event
// page. The full events page (/events, "What's happening") keeps every event, free ones included.
// Data: the same ticketed-event projections the Market's Tickets rail reads.

export type EventsWhen = 'week' | 'month' | null

const DAY = 86_400_000

/** PURE: does an event start in the chosen window? starts_at is Pacific wall clock in UTC parts. */
export function inWindow(startsAt: string, when: EventsWhen, now = new Date()): boolean {
  if (!when) return true
  const t = new Date(startsAt).getTime()
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  if (when === 'week') return t < today + 7 * DAY
  const monthEnd = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
  return t >= today + 7 * DAY && t < monthEnd
}

const CHIPS: { key: EventsWhen; label: string }[] = [
  { key: null, label: 'All' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'Later this month' },
]

export function FqEventsBody({ events, when }: { events: MarketItem[]; when: EventsWhen }) {
  const empty = new Map()
  const items: FqGridItem[] = events.map((e) => {
    const c = marketCard(e, { ratings: empty, verified: empty, founding: empty, sellers: empty, checkout: empty })
    return c
  })
  // The spotlight's kicker names the next host (design: "Up next · Host name").
  if (items[0]) items[0] = { ...items[0], kicker: [`Up next`, items[0].seller?.name].filter(Boolean).join(' · ') }
  const chips = (
    <nav className="mk-chips" aria-label="When">
      {CHIPS.map((c) => (
        <Link
          key={c.label}
          href={c.key ? `/market/events?when=${c.key}` : '/market/events'}
          className={when === c.key ? 'chip on' : 'chip'}
          aria-current={when === c.key ? 'page' : undefined}
        >
          {c.label}
        </Link>
      ))}
    </nav>
  )
  return (
    <>
      <MemberHead
        kicker="Events"
        title={<>Premium events from <span className="serif">Spaces near you.</span></>}
        meta={<>Ticketed events hosted by Spaces, bought right here. · {events.length} {events.length === 1 ? 'event' : 'events'}</>}
        actions={
          <Link className="btn sm" href="/events">
            See everything happening
          </Link>
        }
      />
      <FqAreaTip area="events" />
      {items.length === 0 ? (
        <>
          <div className="mk-tools">{chips}</div>
          <EmptyState
            title={when ? 'Nothing ticketed in that window.' : 'No ticketed events right now.'}
            description="Free and public events are on What's happening."
          />
        </>
      ) : (
        <FqItemGrid sections={[{ items, spotlight: true, posters: true }]} placeholder="Search events" before={chips} categories={false} />
      )}
    </>
  )
}
