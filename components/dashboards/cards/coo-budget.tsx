import { Tile, MiniStat } from '@/components/admin/dash'
import { loadBudgetSummary } from '@/lib/ops/budget'
import { nameList } from '@/lib/ops/check-in-core'
import { dollars } from '@/lib/ops/money-core'
import { NotAvailable, OpenLink, Rows } from './coo-parts'
import type { CardPanel } from './types'

/** Budget: what is spent this month against the limits, which categories are over and which are entered by
 *  hand and still empty. The same read as /admin/budget. No number here is a stand-in: nothing recorded and
 *  no limit set are said in words. */
export const CooBudgetCard: CardPanel = async () => {
  const b = await loadBudgetSummary()
  if (!b.available) {
    return (
      <Tile label="Budget">
        <NotAvailable />
        <OpenLink href={b.href}>Open Budget</OpenLink>
      </Tile>
    )
  }
  const over = b.leftCents !== null && b.leftCents < 0
  return (
    <Tile label="Budget" caption="This month so far.">
      <MiniStat value={b.spentCents === null ? 'Nothing recorded' : dollars(b.spentCents)} label="Spent" tone={over ? 'bad' : 'neutral'} href={`${b.href}#budget-categories`} />
      <Rows
        rows={[
          { label: 'Limit', value: b.limitCents === null ? 'Not set' : dollars(b.limitCents), href: `${b.href}#budget-limits` },
          ...(b.leftCents === null ? [] : [{ label: over ? 'Over by' : 'Left', value: dollars(Math.abs(b.leftCents)) }]),
        ]}
      />
      <div className="mt-2 space-y-1 text-body-sm text-text">
        <p>
          <span className="text-muted">Over their limit: </span>
          {b.overCategories.length ? nameList(b.overCategories) : 'none'}
        </p>
        <p>
          <span className="text-muted">Not entered yet: </span>
          {b.staleCategories.length ? nameList(b.staleCategories, 6) : 'none'}
        </p>
      </div>
      <OpenLink href={b.href}>Open Budget</OpenLink>
    </Tile>
  )
}
