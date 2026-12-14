import { Tile, MiniStat } from '@/components/admin/dash'
import { loadGoalsSummary } from '@/lib/ops/goals'
import { STATUS_LABEL, formatGoalValue, type Goal } from '@/lib/ops/goals-core'
import { NOT_AVAILABLE, NotAvailable, OpenLink, Rows } from './coo-parts'
import type { CardPanel } from './types'

// The six year-one goals (app/(brief)/build/governance/coo/coo-html.ts), read through loadGoalsSummary(),
// the loader /admin/goals itself reads (LIVE-3747). So this card and that page can never disagree:
//   - Paid Founding Members and monthly recurring revenue come from Money (lib/ops/money.ts);
//   - outside hosts with weekly RSVPs from Host health (lib/ops/host-health.ts);
//   - the first grant or sponsorship from the grants pipeline (lib/ops/grants.ts);
//   - the Women's Council and the operating rhythm are set by hand on Goals.
// This is the goals card: there is no separate one.

const value = (g: Goal) =>
  g.current === null ? NOT_AVAILABLE : g.unit === 'cents' ? formatGoalValue(g.current, g.unit) : `${formatGoalValue(g.current, g.unit)} of ${formatGoalValue(g.target, g.unit)}`
const label = (g: Goal) => (g.unit === 'cents' ? `${g.label}, target ${formatGoalValue(g.target, g.unit)}` : g.label)

/** Year-one scoreboard: each goal against its target. A goal that could not be read says so, never a zero. */
export const CooScoreboardCard: CardPanel = async () => {
  const goals = await loadGoalsSummary()
  if (!goals.available) {
    return (
      <Tile label="Year-one scoreboard" span={3}>
        <NotAvailable />
        <OpenLink href={goals.href}>Open Goals</OpenLink>
      </Tile>
    )
  }
  const counted = goals.goals.filter((g) => g.unit !== 'status')
  const byHand = goals.goals.filter((g) => g.unit === 'status')
  return (
    <Tile label="Year-one scoreboard" span={3} caption={`${goals.doneCount} of ${goals.total} goals done.`}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
        {counted.map((g) => (
          <MiniStat key={g.key} value={value(g)} label={label(g)} tone={g.status === 'done' ? 'good' : 'neutral'} href={g.href} />
        ))}
      </div>
      <Rows rows={byHand.map((g) => ({ label: g.label, value: g.status ? STATUS_LABEL[g.status] : NOT_AVAILABLE, href: g.href }))} />
      <span className="flex flex-wrap gap-x-4">
        <OpenLink href={goals.href}>Open Goals</OpenLink>
        <OpenLink href="/build/governance/coo">Read the outcomes</OpenLink>
      </span>
    </Tile>
  )
}
