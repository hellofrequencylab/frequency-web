import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { loadCheckInSummary } from '@/lib/ops/check-in'
import { weekLabel } from '@/lib/ops/check-in-core'
import { NOT_AVAILABLE, OpenLink, Rows } from './coo-parts'
import type { CardPanel } from './types'

/** Weekly check-in: what this week's agenda flags, the action items still open and the last week saved.
 *  The same agenda /admin/check-in builds. Open action items are null until check-ins can be saved (the
 *  table is there), and then the last check-in cannot be known either: both say so, never zero or "none". */
export const CooCheckInCard: CardPanel = async () => {
  const c = await loadCheckInSummary()
  const stored = c.openActionItems !== null
  return (
    <Tile label="Weekly check-in" caption={`Week of ${weekLabel(c.weekStart)}.`}>
      {c.flaggedCount === null || c.agendaCount === null ? (
        <p className="text-body-sm text-muted">The agenda is not available right now.</p>
      ) : (
        <MiniGrid>
          <MiniStat value={c.flaggedCount.toLocaleString()} label="To talk about" tone={c.flaggedCount ? 'bad' : 'neutral'} href={`${c.href}#checkin-agenda`} />
          <MiniStat value={c.agendaCount.toLocaleString()} label="On the agenda" href={`${c.href}#checkin-agenda`} />
        </MiniGrid>
      )}
      <Rows
        rows={[
          { label: 'Open action items', value: c.openActionItems === null ? NOT_AVAILABLE : c.openActionItems.toLocaleString(), href: `${c.href}#action-items` },
          {
            label: 'Last check-in',
            value: !stored ? NOT_AVAILABLE : c.lastCheckInWeek ? weekLabel(c.lastCheckInWeek) : 'None saved yet',
            href: c.lastCheckInWeek ? `${c.href}?week=${c.lastCheckInWeek}` : undefined,
          },
        ]}
      />
      <OpenLink href={c.href}>{"Open this week's check-in"}</OpenLink>
    </Tile>
  )
}
