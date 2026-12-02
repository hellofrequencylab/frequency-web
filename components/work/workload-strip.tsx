import { AdminFrameSection } from '@/components/frequency/admin/admin-page-frame'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { hoursLabel, loadWorkload, WEEK_CAPACITY_MINUTES, workloadLine } from '@/lib/work/workload'

// THE WORKLOAD STRIP (Phase 5 of the Projects, Calendar and Team plan, owner 2026-12-01). One compact
// row of the team: each person's open to-dos and the hours planned for them this week, with a warning
// when someone carries more than a week holds. It waits for a team (owner 2026-12-01, the simplify
// audit): nothing shows until two people hold open to-dos, and only people who hold one get a card, so
// one person's list is never dressed up as a workload. Shown on Today (Everyone). Loads itself,
// so a page mounts it under <Suspense> and the rest of the page never waits on it.
//
// Server component. Styled by the console kit and semantic tokens only: Space themes never reach a
// console page.

export async function WorkloadStrip({ space }: { space: { id: string; timeZone?: string | null } }) {
  const model = await loadWorkload(space)
  if (model.holders < 2) return null
  const capacity = hoursLabel(WEEK_CAPACITY_MINUTES)

  return (
    <AdminFrameSection
      title={
        <span className="inline-flex items-center gap-2">
          Team this week
          {model.overCount > 0 ? (
            <Badge size="sm" tone="warning">
              {model.overCount} over {capacity}
            </Badge>
          ) : null}
        </span>
      }
      description={
        model.unassigned > 0
          ? `${model.unassigned} open to-do${model.unassigned === 1 ? '' : 's'} nobody has yet.`
          : `Open to-dos and planned hours for the next seven days. Over ${capacity} gets a flag.`
      }
    >
      <ul className="flex gap-3 overflow-x-auto pb-1" aria-label="Team workload this week" data-workload-strip>
        {model.rows.filter((row) => row.open > 0).map((row) => (
          <li
            key={row.id}
            data-workload-over={row.over ? 'true' : undefined}
            className={cn(
              'card flex min-w-[12rem] shrink-0 items-center gap-3 p-3',
              row.over && 'border-warning',
            )}
          >
            <Avatar src={row.avatarUrl} name={row.name} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-body-sm font-semibold text-text">{row.name}</p>
              <p className={cn('text-meta', row.over ? 'text-warning' : 'text-muted')}>
                {workloadLine(row)}
                {row.over ? <span className="sr-only"> (more than a week holds)</span> : null}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </AdminFrameSection>
  )
}
