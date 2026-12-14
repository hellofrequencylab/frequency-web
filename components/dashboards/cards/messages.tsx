import Link from 'next/link'
import { Tile, MiniStat } from '@/components/admin/dash'
import { getUnreadCount } from '@/app/(main)/notifications/actions'
import type { CardPanel } from './types'

/** Unread: the viewer's own unread notifications and mentions (their session, never the service role). */
export const MessagesCard: CardPanel = async () => {
  // A failed count reads as a negative sentinel (UNREAD_COUNT_UNAVAILABLE): show a dash, never a wrong number.
  const unread = await getUnreadCount().catch(() => -1)
  return (
    <Tile label="Unread">
      <MiniStat value={unread < 0 ? '-' : unread.toLocaleString()} label="Notifications and mentions" href="/inbox" />
      <Link href="/inbox" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Inbox</Link>
    </Tile>
  )
}
