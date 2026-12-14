import { Tile, MiniStat } from '@/components/admin/dash'
import { loadMoneySummary } from '@/lib/ops/money'
import { dollars, targetPercent } from '@/lib/ops/money-core'
import { NotAvailable, OpenLink, Rows } from './coo-parts'
import type { CardPanel } from './types'

/** Money: monthly recurring revenue against its target, net this month and last, who pays and who stopped.
 *  The same read as /admin/money. When it did not answer the card says so; its zeros are never shown. */
export const CooMoneyCard: CardPanel = async () => {
  const m = await loadMoneySummary()
  if (!m.available) {
    return (
      <Tile label="Money" span={2}>
        <NotAvailable />
        <OpenLink href={m.href}>Open Money</OpenLink>
      </Tile>
    )
  }
  return (
    <Tile label="Money" span={2} caption={m.partial ? 'Part of the money read did not answer, so these may be short.' : undefined}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
        <MiniStat value={dollars(m.mrrCents)} label="Recurring each month" tone={m.mrrCents >= m.mrrTargetCents ? 'good' : 'neutral'} href={`${m.href}#mrr`} />
        <MiniStat value={dollars(m.netThisMonthCents)} label="Net this month" href={`${m.href}#months`} />
        <MiniStat value={m.payingCount.toLocaleString()} label="Paying now" href={`${m.href}#paying`} />
        <MiniStat value={m.churned30d.toLocaleString()} label="Stopped in 30 days" tone={m.churned30d ? 'bad' : 'good'} href={`${m.href}#stopped`} />
      </div>
      <Rows
        rows={[
          { label: `Target, ${dollars(m.mrrTargetCents)} a month`, value: `${targetPercent(m.mrrCents, m.mrrTargetCents)}% there`, href: `${m.href}#money-target` },
          { label: 'Net last month', value: dollars(m.netLastMonthCents), href: `${m.href}#months` },
        ]}
      />
      <OpenLink href={m.href}>Open Money</OpenLink>
    </Tile>
  )
}
