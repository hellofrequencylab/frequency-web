import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { formatEventWhen } from '@/lib/time/zone'
import { readWeekEvents } from './reads'
import type { CardPanel } from './types'

/** This week: gatherings in the next seven days, the seats taken, and the next few by start time. */
export const WeekEventsCard: CardPanel = async () => {
  const { gatherings, rsvps, next } = await readWeekEvents()
  return (
    <Tile label="This week" span={2} caption={gatherings ? undefined : 'Nothing on the calendar for the next seven days.'}>
      <MiniGrid>
        <MiniStat value={gatherings.toLocaleString()} label="Events ahead" href="/admin/events" />
        <MiniStat value={rsvps.toLocaleString()} label="RSVPs" href="/admin/events" />
      </MiniGrid>
      {next.length > 0 && (
        <ul className="mt-4 space-y-1 text-body-sm text-text">
          {next.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3">
              <Link href={`/admin/events/${e.id}`} className="block min-w-0 truncate hover:underline">{e.title}</Link>
              <span className="shrink-0 text-meta text-muted">{formatEventWhen(e.startsAt, e.timeZone, { style: 'dayTime' })} · {e.going} going</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/admin/events" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Events</Link>
    </Tile>
  )
}
