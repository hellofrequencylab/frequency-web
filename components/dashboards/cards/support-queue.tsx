import Link from 'next/link'
import { Tile, MiniStat } from '@/components/admin/dash'
import { listTickets, openTicketCount } from '@/lib/support/store'
import { HOME_TZ } from '@/lib/time/home-zone'
import type { CardPanel } from './types'

/** Support queue: tickets still open, and the one that has waited longest. */
export const SupportQueueCard: CardPanel = async () => {
  const [open, tickets] = await Promise.all([openTicketCount(), listTickets({ status: 'open_all' })])
  const oldest = tickets.reduce<(typeof tickets)[number] | null>((a, t) => (!a || t.createdAt < a.createdAt ? t : a), null)
  const since = oldest ? new Date(oldest.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: HOME_TZ }) : null
  return (
    <Tile label="Support queue">
      <MiniStat value={open.toLocaleString()} label="Open tickets" tone={open ? 'neutral' : 'good'} href="/admin/support?status=open_all" />
      {oldest && (
        <p className="mt-4 text-body-sm text-text">
          <span className="text-muted">Oldest, since {since}: </span>
          <Link href={`/admin/support/${oldest.id}`} className="hover:underline">{oldest.subject}</Link>
        </p>
      )}
      <Link href="/admin/support?status=open_all" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Support</Link>
    </Tile>
  )
}
