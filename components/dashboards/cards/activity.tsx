import Link from 'next/link'
import { Tile } from '@/components/admin/dash'
import { loadActivityFeed } from '@/lib/admin/activity-feed'
import type { CardPanel } from './types'

/** Latest activity: the newest sales, content and people from the last day, as the Activity page words them. */
export const ActivityCard: CardPanel = async () => {
  const { items } = await loadActivityFeed({ days: 1, filter: null, limit: 5 })
  return (
    <Tile label="Latest activity" span={2}>
      {items.length > 0 ? (
        <ul className="space-y-1 text-body-sm text-text">
          {items.slice(0, 5).map((item) => (
            <li key={item.id} className="truncate">
              {item.actor && <span className="font-semibold">{item.actor.label} </span>}
              {item.verb}
              {item.subject && <span className="font-semibold"> {item.subject.label}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-muted">Nothing new in the last day.</p>
      )}
      <Link href="/admin/activity?days=1" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Activity</Link>
    </Tile>
  )
}
