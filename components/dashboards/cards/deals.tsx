import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { countOpenTasks, getDeals, getStages } from '@/lib/crm/pipeline'
import { loadRootSpaceId } from '@/lib/spaces/store'
import type { CardPanel } from './types'

/** Deals: Frequency's own open deals by stage (the Pipeline board's read) and the follow-ups due today or
 *  overdue (the same count and list the Growth dashboard's Pipeline tile opens). */
export const DealsCard: CardPanel = async () => {
  const rootId = (await loadRootSpaceId()) ?? undefined
  const [stages, deals, due] = await Promise.all([getStages(rootId), getDeals(rootId), countOpenTasks(undefined, { dueThroughToday: true }).catch(() => 0)])
  const open = deals.filter((d) => d.status === 'open')
  const byStage = stages
    .filter((s) => s.kind === 'open')
    .map((s) => ({ id: s.id, name: s.name, count: open.filter((d) => d.stage_id === s.id).length }))
    .filter((s) => s.count > 0)
  return (
    <Tile label="Deals">
      <MiniGrid>
        <MiniStat value={open.length.toLocaleString()} label="Open deals" href="/admin/crm/pipeline" />
        <MiniStat value={due.toLocaleString()} label="Follow-ups due" tone={due ? 'bad' : 'good'} href="/admin/today?who=followups" />
      </MiniGrid>
      {byStage.length > 0 && (
        <ul className="mt-4 space-y-1 text-body-sm text-text">
          {byStage.slice(0, 5).map((s) => (
            <li key={s.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">{s.name}</span>
              <span className="shrink-0 tabular-nums text-muted">{s.count}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/admin/crm/pipeline" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Deals</Link>
    </Tile>
  )
}
