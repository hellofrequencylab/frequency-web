import Link from 'next/link'
import { Tile, MiniStat } from '@/components/admin/dash'
import { founderSeatsTaken } from '@/lib/billing/founder-seats'
import { readOutsideHostsWithRsvps } from './reads'
import type { CardPanel } from './types'

// The COO year-one outcomes (app/(brief)/build/governance/coo/coo-html.ts). Two are counted today:
//   - Paid Founding Members: founderSeatsTaken, the paid Founding Year seats (lib/billing/founder-seats.ts).
//     Not lib/founding/status.ts: that grants and reads one subject's record and never counts who paid.
//   - Outside hosts with RSVPs this week: the rule is written on readOutsideHostsWithRsvps (./reads.ts).
// Monthly recurring revenue and the first grant are not tracked yet. This card switches to the loaders in
// lib/ops/money.ts and lib/ops/goals.ts when they land.
const TARGETS = { founders: 40, hosts: 20, mrr: '$20,000', grant: '$25,000' }

const of = (n: number | null, target: number) => (n === null ? '-' : `${n.toLocaleString()} of ${target}`)

/** Year-one scoreboard: each COO outcome against its target. An unreadable count shows a dash, never a zero. */
export const CooScoreboardCard: CardPanel = async () => {
  const [founders, hosts] = await Promise.all([founderSeatsTaken().catch(() => null), readOutsideHostsWithRsvps()])
  return (
    <Tile label="Year-one scoreboard" span={3}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
        <MiniStat value={of(founders, TARGETS.founders)} label="Paid Founding Members" tone={founders !== null && founders >= TARGETS.founders ? 'good' : 'neutral'} href="/admin/crm/pipeline" />
        <MiniStat value={of(hosts, TARGETS.hosts)} label="Outside hosts with RSVPs this week" tone={hosts !== null && hosts >= TARGETS.hosts ? 'good' : 'neutral'} href="/admin/events" />
        <MiniStat value="Not tracked yet" label={`Monthly recurring revenue, target ${TARGETS.mrr}`} />
        <MiniStat value="Not tracked yet" label={`First grant or sponsorship, target ${TARGETS.grant}`} />
      </div>
      <Link href="/build/governance/coo" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Read the outcomes</Link>
    </Tile>
  )
}
