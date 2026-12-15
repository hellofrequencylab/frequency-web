import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { loadHostHealthSummary } from '@/lib/ops/host-health'
import { WEEKLY_RULE } from '@/lib/ops/host-health-core'
import { NOT_AVAILABLE, NotAvailable, OpenLink } from './coo-parts'
import type { CardPanel } from './types'

const count = (n: number | null) => (n === null ? NOT_AVAILABLE : n.toLocaleString())

/** Host health: outside hosts getting RSVPs every week against the target, who is at zero and who has
 *  nothing coming up. The same read as /admin/hosts. */
export const CooHostsCard: CardPanel = async () => {
  const h = await loadHostHealthSummary()
  if (!h.available) {
    return (
      <Tile label="Host health">
        <NotAvailable />
        <OpenLink href={h.href}>Open Host health</OpenLink>
      </Tile>
    )
  }
  const weekly = h.outsideHostsWeekly
  return (
    <Tile label="Host health" caption={`Outside hosts only. Weekly means ${WEEKLY_RULE}.`}>
      <MiniGrid>
        <MiniStat
          value={weekly === null ? NOT_AVAILABLE : `${weekly.toLocaleString()} of ${h.outsideHostsWeeklyTarget}`}
          label="Weekly RSVPs"
          tone={weekly !== null && weekly >= h.outsideHostsWeeklyTarget ? 'good' : 'neutral'}
          href={h.href}
        />
        <MiniStat value={count(h.outsideHosts)} label="Outside hosts" href={h.href} />
        <MiniStat value={count(h.hostsAtZero)} label="At zero" tone={h.hostsAtZero ? 'bad' : 'neutral'} href={`${h.href}?show=zero`} />
        <MiniStat value={count(h.hostsNoUpcoming)} label="No upcoming event" href={`${h.href}?show=no-upcoming`} />
      </MiniGrid>
      <OpenLink href={h.href}>Open Host health</OpenLink>
    </Tile>
  )
}
