import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { formatMoney } from '@/lib/crm/pipeline-core'
import { readSales } from './reads'
import type { CardPanel } from './types'

/** Sales: paid shop orders today (the Pacific day), in the last 7 days and in the last 30 days. */
export const SalesCard: CardPanel = async ({ ctx }) => {
  // Only the Janitor can open /admin/payments (janitor-only page), so nobody else gets a link that bounces.
  const open = ctx.webRole === 'janitor'
  const { today, week, month, capped } = await readSales()
  const orders = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'order' : 'orders'}`
  return (
    <Tile label="Sales" caption={capped ? 'More than 1,000 orders in 30 days. These totals are a floor.' : 'Paid orders, refunds left out.'}>
      <MiniGrid>
        <MiniStat value={formatMoney(today.cents / 100)} label={`Today · ${orders(today.orders)}`} href={open ? '/admin/payments' : undefined} />
        <MiniStat value={formatMoney(week.cents / 100)} label={`7 days · ${orders(week.orders)}`} href={open ? '/admin/payments' : undefined} />
        <MiniStat value={formatMoney(month.cents / 100)} label={`30 days · ${orders(month.orders)}`} href={open ? '/admin/payments' : undefined} />
      </MiniGrid>
      {open && <Link href="/admin/payments" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Payments</Link>}
    </Tile>
  )
}
