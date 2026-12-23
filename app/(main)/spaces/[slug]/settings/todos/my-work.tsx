'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { chipClasses } from '@/components/ui/chip'
import { EmptyState } from '@/components/ui/empty-state'
import { fail, isError } from '@/lib/action-result'
import { TASK_PRIORITY_LABELS } from '@/lib/crm/tasks-core'
import { groupMyWork, type MyWorkGrouping, type MyWorkItem } from '@/lib/work-views/my-work'
import { quickAddDayLabel } from '@/lib/work-views/quick-add'
import { TODO_STATUS_LABELS, todoOverdue } from '@/lib/work-views/todo-view'
import { setTodoStatus } from './actions'

// MY WORK ACROSS SPACES (Projects redesign build brief, step 7). Your own open to-dos from every Space
// you have a seat in, under each Space or each due week. Ticking one goes through that Space's own door
// (setTodoStatus with that Space's slug), which checks your seat there again.

const GROUPINGS: { value: MyWorkGrouping; label: string }[] = [
  { value: 'space', label: 'By Space' },
  { value: 'week', label: 'By due week' },
]

export function MyWork({ items, grouping, today, hereSpaceId, onGroup }: { items: readonly MyWorkItem[]; grouping: MyWorkGrouping; today: string; hereSpaceId: string | null; onGroup: (next: MyWorkGrouping) => void }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const groups = groupMyWork(items, grouping, today, hereSpaceId)
  const done = (item: MyWorkItem) => {
    setError(null)
    start(async () => {
      const res = await setTodoStatus(item.spaceSlug, item.id, 'done').catch(() => fail('That did not save. Check your connection and try again.'))
      if (isError(res)) setError(res.error)
      router.refresh()
    })
  }

  return (
    <div className="space-y-5" data-my-work>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Group my work">
        {GROUPINGS.map((g) => (
          <button key={g.value} type="button" aria-pressed={grouping === g.value} className={chipClasses(grouping === g.value, 'shrink-0')} data-my-work-group={g.value} onClick={() => onGroup(g.value)}>
            {g.label}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
      {groups.length === 0 ? (
        <EmptyState variant="first-use" title="Nothing on your plate" description="To-dos given to you in any Space you are part of show here." />
      ) : (
        <div className="plan-todos space-y-5">
          {groups.map((g) => (
            <section key={g.key} aria-label={g.label} data-my-work-section={g.key}>
              <h2 className="mb-1 flex items-baseline gap-2 text-body font-semibold text-text">
                {g.spaceSlug ? (
                  <Link href={`/spaces/${g.spaceSlug}/settings/todos`} className="hover:underline">
                    {g.label}
                  </Link>
                ) : (
                  g.label
                )}
                <span className="text-meta text-muted">{g.rows.length}</span>
              </h2>
              <ul className="plan-todo-list">
                {g.rows.map((t) => {
                  const late = todoOverdue(t, today)
                  const hints = [grouping === 'week' ? t.spaceName : null, t.planTitle, t.priority ? `${TASK_PRIORITY_LABELS[t.priority]} priority` : null].filter(Boolean)
                  return (
                    <li key={t.id} className="plan-todo" data-overdue={late || undefined}>
                      <div className="plan-todo-line">
                        <Checkbox checked={false} disabled={pending} aria-label={`Done: ${t.title}`} wrapperClassName="plan-todo-check" onChange={() => done(t)} />
                        <Link href={t.planId ? `/spaces/${t.spaceSlug}/settings/plans/${t.planId}?todo=${t.id}&from=todos` : `/spaces/${t.spaceSlug}/settings/todos`} className="plan-todo-open">
                          <span className="plan-todo-title" title={t.title}>
                            {t.title}
                          </span>
                          {hints.length ? <span className="plan-todo-hints">{hints.join(' · ')}</span> : null}
                        </Link>
                        <span className="plan-todo-meta">
                          {late ? (
                            <Badge tone="danger" size="sm">
                              Overdue · {quickAddDayLabel(t.dueDay!)}
                            </Badge>
                          ) : t.dueDay ? (
                            <span className="plan-todo-due">{quickAddDayLabel(t.dueDay)}</span>
                          ) : null}
                          {t.status === 'doing' ? <span className="plan-todo-due">{TODO_STATUS_LABELS.doing}</span> : null}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
