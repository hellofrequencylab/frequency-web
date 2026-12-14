import Link from 'next/link'
import { Tile, MiniStat } from '@/components/admin/dash'
import { HOME_TZ } from '@/lib/time/home-zone'
import { readPendingReports } from './reads'
import type { CardPanel } from './types'

/** Reports: member reports waiting for a moderator, and when the oldest came in. */
export const ReportsQueueCard: CardPanel = async () => {
  const { count, oldestAt } = await readPendingReports()
  const oldest = oldestAt ? new Date(oldestAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: HOME_TZ }) : null
  return (
    <Tile label="Reports" caption={oldest ? `Oldest came in ${oldest}.` : undefined}>
      <MiniStat value={count.toLocaleString()} label="Waiting for a moderator" tone={count ? 'bad' : 'good'} href="/admin/moderation" />
      <Link href="/admin/moderation" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Moderation</Link>
    </Tile>
  )
}
