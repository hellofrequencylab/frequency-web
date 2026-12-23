'use client'

import { useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/field'
import { ProgressTrack } from '@/components/ui/progress-track'
import { Select } from '@/components/ui/select'
import { StatCard } from '@/components/ui/stat-card'
import { fail, isError, type ActionResult } from '@/lib/action-result'
import type { PlanCommentView } from '@/lib/calendar/plan-comments'
import { orderPlanTodos } from '@/lib/calendar/plan-todo-order'
import type { SpacePlan } from '@/lib/calendar/plans'
import { dueDistance, projectTodoStats } from '@/lib/calendar/project-stats'
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, isProjectOverdue } from '@/lib/calendar/project-status'
import { groupTodos } from '@/lib/calendar/todo-details'
import { TASK_PRIORITY_LABELS, type CrmTask, type TaskStatus } from '@/lib/crm/tasks-core'
import { quickAddDayLabel, readQuickAdd } from '@/lib/work-views/quick-add'
import { TODO_STATUS_LABELS } from '@/lib/work-views/todo-view'
import { LabelsField } from '@/components/work-views/labels-field'
import { PlanCommentThread } from '../../calendar/plan-comment-thread'
import { PlanDrawer } from '../../calendar/plan-drawer'
import { PlanOwnerField } from '../../calendar/plan-owner-field'
import { ProjectPrivacy } from './project-privacy'
import { PlanTodoDetails } from '../../calendar/plan-todo-details'
import { TodoLinkPills } from '../../calendar/plan-todo-links'
import { setProjectLabels, setProjectStatus } from '../../calendar/project-deal-actions'
import { quickAddTodo, setTodoLabels, setTodoStatus } from '../../todos/actions'

// A PROJECT'S OWN PAGE, client half (Projects redesign build brief, step 4). The to-do lists are the page.
// A list is a lead its to-dos share ("Venue: call them", "Venue: sign"), the same lists the to-do rows have
// always grouped by, so nothing new is stored. Each row ticks, moves between To do, Doing and Done, and
// opens to its description, links and notes. Project settings open in the side panel and hold nothing else.

interface Person {
  id: string
  name: string
  handle?: string | null
  avatarUrl?: string | null
}

/** How many faces the header shows before it counts the rest. */
const MAX_FACES = 5

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: 'open', label: TODO_STATUS_LABELS.open },
  { value: 'doing', label: TODO_STATUS_LABELS.doing },
  { value: 'done', label: TODO_STATUS_LABELS.done },
]
const NO_LIST = ''

export function ProjectPage({
  slug,
  plan,
  todos,
  comments,
  team,
  today,
  openTodoId = null,
  canSetPrivacy = false,
  seesAsAdmin = false,
  collaboratorId = null,
  teamPanel = null,
  askHints = null,
}: {
  slug: string
  plan: SpacePlan
  todos: readonly CrmTask[]
  comments: PlanCommentView[]
  team: readonly Person[]
  today: string
  /** The to-do to show open when the page loads (a link from To-dos). */
  openTodoId?: string | null
  /** A Space Admin or the project's owner: the Private switch shows in Project settings. Hidden otherwise. */
  canSetPrivacy?: boolean
  /** The viewer reads this Private project only through their Admin seat, so the page says so. */
  seesAsAdmin?: boolean
  /** Set when the viewer is a Collaborator on this project (their own id). The page is then theirs to
   *  work, not to run: they add to-dos in their own name and move only their own. Status, owner, labels,
   *  settings and the talk are the team's and are left out, never greyed. */
  collaboratorId?: string | null
  /** Team chemistry for platform staff (Birth Chart Resonance T1), drawn under the header. Server-built. */
  teamPanel?: ReactNode
  /** How to ask each charted teammate, by id (staff only). Shown under the to-do box once a name is typed. */
  askHints?: Record<string, string> | null
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [text, setText] = useState('')
  const [list, setList] = useState(NO_LIST)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(openTodoId)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const order = orderPlanTodos(todos)
  const lists = groupTodos(order.open, todos)
  const listNames = groupTodos(todos).flatMap((g) => (g.name ? [g.name] : []))
  const doneCount = order.done.length
  const stats = projectTodoStats(todos, today)
  const owner = team.find((p) => p.id === plan.ownerProfileId) ?? null
  const holders = stats.holders.flatMap((h) => {
    const person = team.find((p) => p.id === h.id)
    return person ? [{ id: h.id, open: h.open, name: person.name, avatarUrl: person.avatarUrl ?? null }] : []
  })
  const overdue = isProjectOverdue(plan, today)
  const status = plan.status ?? 'active'
  const nameOf = (id: string | null) => (id ? (team.find((p) => p.id === id)?.name ?? '') : '')
  const mentionPeople = team.map((p) => ({ value: p.id, label: p.name }))
  const collaborator = collaboratorId !== null
  const reading = text.trim() ? readQuickAdd(text, collaborator ? team.filter((p) => p.id === collaboratorId) : team, today) : null

  const run = (work: () => Promise<ActionResult<unknown>>, after?: () => void) => {
    setError(null)
    start(async () => {
      const res = await work().catch(() => fail('We could not confirm that was saved. Try again.'))
      if (isError(res)) {
        setError(res.error)
        return
      }
      after?.()
      router.refresh()
    })
  }
  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!reading?.title) return
    run(
      () => quickAddTodo(slug, list ? `${list}: ${text}` : text, plan.id),
      () => setText(''),
    )
  }

  const row = (t: CrmTask, title: string) => {
    const done = t.status === 'done'
    const dueDay = t.dueAt ? t.dueAt.slice(0, 10) : null
    const late = !done && dueDay !== null && dueDay < today
    const isOpen = openId === t.id
    const who = nameOf(t.assigneeProfileId)
    const mine = !collaborator || t.assigneeProfileId === collaboratorId
    return (
      <li key={t.id} className="plan-todo" data-done={done || undefined} data-overdue={late || undefined} data-open={isOpen || undefined}>
        <div className="plan-todo-line">
          {mine ? (
            <Checkbox
              checked={done}
              disabled={pending}
              aria-label={`Done: ${t.title}`}
              wrapperClassName="plan-todo-check"
              onChange={(e) => run(() => setTodoStatus(slug, t.id, e.target.checked ? 'done' : 'open'))}
            />
          ) : (
            <span className="plan-todo-check inline-block w-5" aria-hidden />
          )}
          <button type="button" className="plan-todo-open" aria-expanded={isOpen} onClick={() => setOpenId((cur) => (cur === t.id ? null : t.id))}>
            <span className="plan-todo-title" title={t.title}>
              {title}
            </span>
            {t.priority ? <span className="plan-todo-hints">{TASK_PRIORITY_LABELS[t.priority]} priority</span> : null}
          </button>
          {isOpen ? null : <TodoLinkPills notes={t.notes} collapsed inline />}
          <span className="plan-todo-meta">
            {late ? (
              <Badge tone="danger" size="sm">
                Overdue · {quickAddDayLabel(dueDay)}
              </Badge>
            ) : dueDay ? (
              <span className="plan-todo-due">{quickAddDayLabel(dueDay)}</span>
            ) : null}
            {who ? <span className="plan-todo-whoname">{who.split(/\s+/)[0]}</span> : null}
            {mine ? (
              <Select
                aria-label={`Status of "${t.title}"`}
                wrapperClassName="inline-block w-max max-w-full"
                value={t.status === 'snoozed' ? 'open' : t.status}
                options={STATUS_OPTIONS}
                disabled={pending}
                onChange={(e) => run(() => setTodoStatus(slug, t.id, e.target.value))}
              />
            ) : (
              <span className="plan-todo-due">{TODO_STATUS_LABELS[t.status === 'snoozed' ? 'open' : t.status]}</span>
            )}
          </span>
        </div>
        {isOpen ? null : (
          <div className="lg:hidden">
            <TodoLinkPills notes={t.notes} collapsed />
          </div>
        )}
        {isOpen ? (
          <div className="plan-todo-fold">
            <PlanTodoDetails key={`${t.id}-${t.notes ?? ''}`} slug={slug} taskId={t.id} title={t.title} notes={t.notes} readOnly={collaborator} onSaved={() => router.refresh()} />
            <LabelsField labels={t.labels ?? []} what={`"${t.title}"`} readOnly={collaborator} onSave={(next) => setTodoLabels(slug, t.id, next)} />
            {collaborator ? null : (
              <PlanCommentThread
                slug={slug}
                planId={plan.id}
                taskId={t.id}
                comments={comments}
                onChanged={() => router.refresh()}
                placeholder="Add a note on this to-do"
                people={mentionPeople}
              />
            )}
          </div>
        ) : null}
      </li>
    )
  }

  return (
    <div className="space-y-6" data-project-page>
      {/* THE HEADER (owner 2026-12-16: "This page needs a way cleaner layout. Improve the header and show more
          stats like project owner + image"). Who owns it, with their face; where it stands; the people on it;
          then the project in numbers. Every number is counted from the to-dos listed below. */}
      <header className="space-y-4 rounded-card border border-border bg-surface-elevated p-4" data-project-header>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 items-center gap-3" data-project-owner>
            <Avatar src={owner?.avatarUrl ?? null} name={owner?.name ?? 'No owner'} size="lg" />
            <div className="min-w-0">
              <p className="text-meta text-muted">Owner</p>
              {collaborator ? (
                <p className="text-body-sm font-semibold text-text">{nameOf(plan.ownerProfileId) || 'Not set'}</p>
              ) : (
                <PlanOwnerField
                  key={`${plan.id}-${plan.ownerProfileId ?? ''}`}
                  slug={slug}
                  planId={plan.id}
                  ownerProfileId={plan.ownerProfileId ?? null}
                  people={team.map((m) => ({ value: m.id, label: m.name }))}
                  onSaved={() => router.refresh()}
                />
              )}
            </div>
          </div>
          <div>
            <p className="text-meta text-muted">Status</p>
            {collaborator ? (
              <p className="text-body-sm font-semibold text-text" data-project-facts>
                {overdue ? 'Overdue' : PROJECT_STATUS_LABELS[status]}
              </p>
            ) : (
              <Select
                aria-label="Project status"
                wrapperClassName="inline-block w-max max-w-full"
                value={status}
                tone={overdue ? 'active' : 'default'}
                disabled={pending}
                onChange={(e) => run(() => setProjectStatus(slug, plan.id, e.target.value))}
                options={PROJECT_STATUSES.map((s) => ({ value: s, label: s === 'active' && overdue ? 'Overdue' : PROJECT_STATUS_LABELS[s] }))}
              />
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-4">
            {holders.length > 0 ? (
              <div data-project-people>
                <p className="text-meta text-muted">On it</p>
                <ul className="flex items-center -space-x-2" aria-label="People with open to-dos here">
                  {holders.slice(0, MAX_FACES).map((h) => (
                    <li key={h.id} title={`${h.name} · ${h.open} open`}>
                      <Avatar src={h.avatarUrl} name={h.name} size="sm" ring />
                    </li>
                  ))}
                  {holders.length > MAX_FACES ? <li className="pl-3 text-meta text-muted">+{holders.length - MAX_FACES}</li> : null}
                </ul>
              </div>
            ) : null}
            {collaborator ? null : (
              <Button type="button" variant="secondary" size="sm" onClick={() => setSettingsOpen(true)} data-project-settings>
                Project settings
              </Button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ProgressTrack value={stats.done} max={Math.max(stats.total, 1)} label={`${stats.done} of ${stats.total} to-dos done`} size="sm" className="flex-1" />
          <span className="whitespace-nowrap text-meta text-muted">
            {stats.done} of {stats.total} done
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-project-stats>
          <StatCard size="xs" label="Open" value={stats.open} detail={stats.undated ? `${stats.undated} with no day` : 'All dated'} />
          <StatCard size="xs" label="Overdue" value={stats.overdue} detail={stats.overdue ? 'Past their day' : 'Nothing late'} />
          <StatCard size="xs" label="Due this week" value={stats.thisWeek} detail="Today and the next six days" />
          <StatCard size="xs" label="Due" value={plan.dueOn ? quickAddDayLabel(plan.dueOn) : 'No due date'} detail={dueDistance(plan.dueOn, today) ?? (collaborator ? 'None set' : 'Set one in Project settings')} />
        </div>
      </header>
      {teamPanel}
      {plan.visibility === 'private' && (
        <p className="flex flex-wrap items-center gap-2 text-meta text-muted" data-project-private>
          <Badge tone="neutral" size="sm">
            Private
          </Badge>
          {seesAsAdmin ? 'You see this as an Admin. The team does not see this project.' : 'Only the people on this project and Space Admins see it.'}
        </p>
      )}
      <div data-project-labels>
        <LabelsField labels={plan.labels ?? []} what="this project" readOnly={collaborator} onSave={(next) => setProjectLabels(slug, plan.id, next)} />
      </div>

      <form onSubmit={add} className="space-y-1" data-project-add>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input aria-label="Add a to-do" placeholder={collaborator ? 'Add a to-do, such as: Call venue fri' : 'Add a to-do, such as: Call venue @emily fri'} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} className="flex-1" />
          {listNames.length ? (
            <Select
              aria-label="List"
              wrapperClassName="inline-block w-max max-w-full"
              value={list}
              onChange={(e) => setList(e.target.value)}
              options={[{ value: NO_LIST, label: 'No list' }, ...listNames.map((n) => ({ value: n, label: n }))]}
            />
          ) : null}
          <Button type="submit" disabled={pending || !reading?.title}>
            Add
          </Button>
        </div>
        {reading?.title ? (
          <p className="text-meta text-muted" aria-live="polite">
            Will add <span className="font-semibold text-text">{reading.title}</span>
            {reading.assignee ? ` for ${reading.assignee.name}` : ''}
            {reading.dueDay ? `, due ${quickAddDayLabel(reading.dueDay)}` : ''}
            {reading.priority ? `, ${TASK_PRIORITY_LABELS[reading.priority].toLowerCase()} priority` : ''}.
            {reading.assignee && askHints?.[reading.assignee.id] ? (
              <span className="block" data-project-ask-hint>
                How to ask {reading.assignee.name.split(/\s+/)[0]}: {askHints[reading.assignee.id]}
              </span>
            ) : null}
          </p>
        ) : (
          <p className="text-meta text-muted">Start two to-dos with the same word and a colon, such as “Venue: call them”, and they become a list.</p>
        )}
        {error ? (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        ) : null}
      </form>

      {todos.length === 0 ? (
        <EmptyState variant="first-use" title="No to-dos yet" description="Write the first one in the box above. Add a name and a day and it lands with that person on that day." />
      ) : (
        <div className="plan-todos space-y-5" data-project-lists>
          {lists.map((g) => (
            <section key={g.name ?? ''} aria-label={g.name ?? 'To-dos'} data-project-list={g.name ?? ''}>
              <h2 className="mb-1 flex items-baseline gap-2 text-body font-semibold text-text">
                {g.name ?? (lists.length > 1 ? 'Everything else' : 'To-dos')}
                <span className="text-meta font-normal text-muted">{g.todos.length}</span>
              </h2>
              <ul className="plan-todo-list">{g.todos.map(({ todo, title }) => row(todo, title))}</ul>
            </section>
          ))}
          {order.open.length === 0 ? <p className="text-body-sm text-muted">Everything here is done.</p> : null}
          {doneCount ? (
            <details className="plan-todo-done" data-project-done>
              <summary>Done · {doneCount}</summary>
              <ul className="plan-todo-list">{order.done.map((t) => row(t, t.title))}</ul>
            </details>
          ) : null}
        </div>
      )}

      {collaborator ? null : (
        <section aria-label="Comments" className="space-y-2" data-project-comments>
          <h2 className="text-body font-semibold text-text">Comments</h2>
          <PlanCommentThread
            slug={slug}
            planId={plan.id}
            taskId={null}
            comments={comments}
            onChanged={() => router.refresh()}
            placeholder="Write a comment for the team"
            people={mentionPeople}
          />
        </section>
      )}

      {collaborator ? null : (
        <PlanDrawer
          slug={slug}
          plan={plan}
          open={settingsOpen}
          settingsOnly
          settingsExtra={canSetPrivacy ? <ProjectPrivacy slug={slug} planId={plan.id} visibility={plan.visibility ?? 'team'} /> : null}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => router.refresh()}
          onArchived={() => router.push(`/spaces/${slug}/settings/plans`)}
        />
      )}
    </div>
  )
}
