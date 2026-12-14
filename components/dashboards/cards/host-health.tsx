import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { formatEventWhen } from '@/lib/time/zone'
import { readQuietHosts } from './reads'
import type { CardPanel } from './types'

/** Hosts and RSVPs: events in the next 14 days with no RSVPs yet, by host, most quiet events first. */
export const HostHealthCard: CardPanel = async () => {
  const { events, hosts } = await readQuietHosts()
  return (
    <Tile label="Hosts and RSVPs" span={2} caption={events ? 'Next 14 days.' : 'Every event in the next 14 days has an RSVP.'}>
      <MiniGrid>
        <MiniStat value={events.toLocaleString()} label="Events with no RSVPs" tone={events ? 'bad' : 'good'} href="/admin/events" />
        <MiniStat value={hosts.length.toLocaleString()} label="Hosts to nudge" href="/admin/events" />
      </MiniGrid>
      {hosts.length > 0 && (
        <ul className="mt-4 space-y-1 text-body-sm text-text">
          {hosts.slice(0, 4).map((h) => (
            <li key={h.key} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">
                <span className="font-semibold">{h.name}</span>{' '}
                <Link href={`/admin/events/${h.events[0].id}`} className="hover:underline">{h.events[0].title}</Link>
                {h.events.length > 1 && <span className="text-muted"> and {h.events.length - 1} more</span>}
              </span>
              <span className="shrink-0 text-meta text-muted">{formatEventWhen(h.events[0].startsAt, h.events[0].timeZone, { style: 'dayTime' })}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/admin/events" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Events</Link>
    </Tile>
  )
}
