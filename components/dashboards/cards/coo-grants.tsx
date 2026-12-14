import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { formatDateMedium } from '@/lib/format-date'
import { loadGrantsSummary } from '@/lib/ops/grants'
import { dollars } from '@/lib/ops/money-core'
import { NOT_AVAILABLE, NotAvailable, OpenLink, Rows } from './coo-parts'
import type { CardPanel } from './types'

const money = (cents: number | null) => (cents === null ? NOT_AVAILABLE : dollars(cents))
const count = (n: number | null) => (n === null ? NOT_AVAILABLE : n.toLocaleString())

/** Grants and sponsors: what is won against the goal, what is asked for and waiting, and the next date due.
 *  The same read as /admin/grants. */
export const CooGrantsCard: CardPanel = async () => {
  const g = await loadGrantsSummary()
  if (!g.available) {
    return (
      <Tile label="Grants and sponsors">
        <NotAvailable />
        <OpenLink href={g.href}>Open Grants and sponsors</OpenLink>
      </Tile>
    )
  }
  const next = g.nextDeadline
  return (
    <Tile label="Grants and sponsors">
      <MiniGrid>
        <MiniStat value={money(g.wonCents)} label={`Won, of ${dollars(g.targetCents)}`} tone={g.wonCents !== null && g.wonCents >= g.targetCents ? 'good' : 'neutral'} href={`${g.href}#grants-list`} />
        <MiniStat value={money(g.pendingCents)} label="Asked for, waiting" href={`${g.href}#grants-list`} />
      </MiniGrid>
      <Rows
        rows={[
          { label: 'Still in play', value: count(g.openCount), href: `${g.href}#grants-list` },
          { label: 'Applications due in 30 days', value: count(g.dueSoonCount), href: `${g.href}#deadlines` },
          { label: next ? `Next: ${next.label}` : 'Next deadline', value: next ? formatDateMedium(`${next.date}T12:00:00Z`, 'UTC') : 'None', href: next ? `${g.href}#deadlines` : undefined },
        ]}
      />
      <OpenLink href={g.href}>Open Grants and sponsors</OpenLink>
    </Tile>
  )
}
