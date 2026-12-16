import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { quickAddDayLabel } from '@/lib/work-views/quick-add'
import { TEAM_LOAD_CAPACITY_LABEL, teamLoadColumns } from '@/lib/work-views/team-load'
import { TODO_STATUS_LABELS, type TodoRow } from '@/lib/work-views/todo-view'

// TEAM LOAD (Projects redesign build brief, step 7). The To-dos board by owner: a column a person, their
// to-dos that are late or due in the next seven days, how many and how many hours on top, and a flag in
// words when the hours pass what a week holds. It reads; ticking and moving stay on the list.

/** A column shows this many to-dos, soonest first, and counts the rest, so one full week is not a wall. */
const MAX_CARDS = 8

interface Person {
  id: string
  name: string
  avatarUrl?: string | null
}

export function TeamLoad({ todos, team, today, onOpenPerson }: { todos: readonly (TodoRow & { estMinutes?: number | null })[]; team: readonly Person[]; today: string; onOpenPerson: (id: string) => void }) {
  const columns = teamLoadColumns(
    todos,
    team.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl ?? null })),
    today,
  )
  if (columns.length === 0) return <EmptyState variant="first-use" title="Nobody on the team yet" description="Invite a teammate and their week shows here." />

  return (
    <div className="flex flex-col gap-3 pb-2 md:flex-row md:items-start md:overflow-x-auto" data-team-load>
      {columns.map((c) => (
        <section key={c.key} aria-label={`${c.name}: ${c.line}`} className="w-full space-y-3 rounded-card md:w-72 md:shrink-0 border border-border bg-surface-elevated p-3" data-team-load-column={c.key} data-team-load-over={c.over || undefined}>
          <header className="flex items-center gap-3">
            <Avatar src={c.avatarUrl} name={c.name} size="sm" />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-body-sm font-semibold text-text">{c.name}</h2>
              <p className="text-meta text-muted">{c.line}</p>
            </div>
          </header>
          {c.over || c.overdue > 0 ? (
            <p className="flex flex-wrap gap-1.5">
              {c.over ? (
                <Badge tone="warning" size="sm">
                  Over {TEAM_LOAD_CAPACITY_LABEL}
                </Badge>
              ) : null}
              {c.overdue > 0 ? (
                <Badge tone="danger" size="sm">
                  {c.overdue} overdue
                </Badge>
              ) : null}
            </p>
          ) : null}
          {c.rows.length === 0 ? (
            <p className="text-meta text-muted">Nothing due this week.</p>
          ) : (
            <ul className="space-y-2">
              {c.rows.slice(0, MAX_CARDS).map((t) => (
                <li key={t.id} className="rounded-control border border-border bg-surface p-2">
                  <p className="text-body-sm text-text">{t.title}</p>
                  <p className="text-meta text-muted">
                    {[t.dueDay! < today ? `Overdue · ${quickAddDayLabel(t.dueDay!)}` : quickAddDayLabel(t.dueDay!), t.status === 'doing' ? TODO_STATUS_LABELS.doing : null, t.planTitle].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-center justify-between gap-2 text-meta text-muted">
            <span>{[c.rows.length > MAX_CARDS ? `${c.rows.length - MAX_CARDS} more this week` : null, c.later > 0 ? `${c.later} more later or with no day` : null].filter(Boolean).join(' · ')}</span>
            {c.key === 'nobody' ? null : (
              <button type="button" className="font-semibold text-primary-strong hover:underline" onClick={() => onOpenPerson(c.key)}>
                See their list
              </button>
            )}
          </p>
        </section>
      ))}
    </div>
  )
}
