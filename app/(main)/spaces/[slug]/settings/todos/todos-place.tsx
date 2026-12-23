'use client'

import { useState, useTransition, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { LabelsField } from '@/components/work-views/labels-field'
import { SavedViews } from '@/components/work-views/saved-views'
import { ViewBar } from '@/components/work-views/view-bar'
import { fail, isError } from '@/lib/action-result'
import { TASK_PRIORITY_LABELS, type TaskStatus } from '@/lib/crm/tasks-core'
import { quickAddDayLabel, readQuickAdd } from '@/lib/work-views/quick-add'
import { savedViewHref, viewQueryFromParams } from '@/lib/work-views/saved-views'
import { MY_WORK_VIEW, parseMyWorkGrouping, type MyWorkItem } from '@/lib/work-views/my-work'
import { TEAM_LOAD_VIEW } from '@/lib/work-views/team-load'
import {
  TODO_DEFAULT_GROUP,
  TODO_GROUPS,
  TODO_SORTS,
  TODO_STATUS_FILTERS,
  TODO_STATUS_FILTER_LABELS,
  TODO_STATUS_LABELS,
  TODOS_STARTER_VIEWS,
  groupTodoRows,
  matchesTodoView,
  parseTodoOwner,
  sortTodoRows,
  todoOverdue,
  todoViewQuery,
  TODO_COLUMNS,
  TODO_COLUMN_LABELS,
  TODO_HIDDEN,
  estimateLabel,
  type TodoRow,
} from '@/lib/work-views/todo-view'
import { hiddenColumnsWord, OWNER_ME, parseHiddenColumns, parseWorkView, type WorkView } from '@/lib/work-views/view'
import { PlanTodoDetails } from '../calendar/plan-todo-details'
import { TodoLinkPills } from '../calendar/plan-todo-links'
import { quickAddTodo, setTodoLabels, setTodoStatus } from './actions'
import { MyWork } from './my-work'
import { TeamLoad } from './team-load'

// THE TO-DOS SCREEN (Projects redesign build brief, step 2). Every to-do in the Space on one list: it
// opens on the viewer's own, grouped by due week, with one line on top that adds a to-do from plain
// words. The view (group, who, status, sort) lives in the address, so any view is a link and can be
// saved (components/work-views). Rows are crm_tasks; nothing here is a second copy of them.

export interface TodoItem extends TodoRow {
  notes: string | null
  estMinutes?: number | null
  /** The to-do belongs to this Space (not to a project another Space shared in), so it can be described here. */
  own: boolean
  /** This person may tick and move it: the team any to-do, a Collaborator only their own. Absent reads as yes. */
  canChange?: boolean
}

interface Person {
  id: string
  name: string
  handle?: string | null
  avatarUrl?: string | null
}

const TODO_COLUMN_OPTIONS = TODO_COLUMNS.map((key) => ({ key, label: TODO_COLUMN_LABELS[key] }))

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: 'open', label: TODO_STATUS_LABELS.open },
  { value: 'doing', label: TODO_STATUS_LABELS.doing },
  { value: 'done', label: TODO_STATUS_LABELS.done },
]

export function TodosPlace({
  slug,
  todos,
  team,
  viewerId,
  today,
  projects,
  collaborator = false,
  myWork = null,
  spaceId = null,
}: {
  slug: string
  todos: readonly TodoItem[]
  team: readonly Person[]
  viewerId: string | null
  today: string
  /** The projects a new to-do can go on. */
  projects: readonly { id: string; title: string }[]
  /** A Collaborator's To-dos: a new to-do needs one of their projects and goes to their own name, saved
   *  views and the project's page are left out, and only their own to-dos tick. */
  collaborator?: boolean
  /** The viewer's open to-dos across every Space they have a seat in. The server reads them only when the
   *  address asks for My work, so this is null on every other view. */
  myWork?: readonly MyWorkItem[] | null
  spaceId?: string | null
}) {
  const router = useRouter()
  const params = useSearchParams()
  const base = `/spaces/${slug}/settings/todos`
  const loose = params.get('kind') === 'loose'
  // TEAM LOAD (build brief step 7): the board by owner. The team's to read; a Collaborator has no team view.
  const load = !collaborator && params.get('view') === TEAM_LOAD_VIEW
  const view: WorkView = { ...parseWorkView((k) => params.get(k), TODO_DEFAULT_GROUP), owner: parseTodoOwner(params.get('owner')) }
  const hidden = parseHiddenColumns(params.get('hide'), TODO_COLUMNS, TODO_HIDDEN)
  const shows = (c: (typeof TODO_COLUMNS)[number]) => !hidden.includes(c)
  const setView = (next: WorkView, nextHidden: readonly string[] = hidden) => {
    const hide = hiddenColumnsWord(TODO_COLUMNS.filter((c) => nextHidden.includes(c)), TODO_COLUMNS, TODO_HIDDEN)
    const qs = new URLSearchParams(todoViewQuery(next, loose, hide)).toString()
    window.history.replaceState(null, '', qs ? `${base}?${qs}` : base)
  }
  // MY WORK (build brief step 7) is read on the server, so opening it is a real visit, not an address edit.
  const mine = params.get('view') === MY_WORK_VIEW
  const openView = (q: Record<string, string>) => {
    if (q.view === MY_WORK_VIEW) router.push(savedViewHref(base, q))
    else window.history.replaceState(null, '', savedViewHref(base, q))
  }

  const [text, setText] = useState('')
  const [project, setProject] = useState(collaborator ? (projects[0]?.id ?? '') : '')
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const nameOf = (id: string | null) => (id ? (team.find((p) => p.id === id)?.name ?? '') : '')
  // A Collaborator's to-do goes to their own name, so the reader is told of nobody else (the server does the same).
  const readTeam = collaborator ? team.filter((p) => p.id === viewerId) : team
  const reading = text.trim() ? readQuickAdd(text, readTeam, today) : null

  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!reading?.title) return
    setError(null)
    start(async () => {
      const res = await quickAddTodo(slug, text, project || null).catch(() => fail('We could not confirm that was added. Try again.'))
      if (isError(res)) {
        setError(res.error)
        return
      }
      setText('')
      router.refresh()
    })
  }
  const move = (id: string, status: TaskStatus) => {
    setError(null)
    start(async () => {
      const res = await setTodoStatus(slug, id, status).catch(() => fail('That did not save. Check your connection and try again.'))
      if (isError(res)) setError(res.error)
      router.refresh()
    })
  }

  const shown = sortTodoRows(
    todos.filter((t) => matchesTodoView(t, view, viewerId, today, loose)),
    view.sort,
    nameOf,
  )
  const groups = groupTodoRows(shown, view.group, { today, ownerName: nameOf })
  const byId = new Map(todos.map((t) => [t.id, t] as const))

  return (
    <div className="space-y-5" data-todos-place>
      {collaborator && projects.length === 0 ? null : (
      <form onSubmit={add} className="space-y-2" data-quick-add>
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <Input
            aria-label="Add a to-do"
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            placeholder={collaborator ? 'Add a to-do, such as: Call venue fri' : 'Add a to-do, such as: Call venue @emily fri'}
            className="md:flex-1"
          />
          {projects.length > 0 ? (
            <Select
              aria-label="Project for the new to-do"
              wrapperClassName="inline-block w-max max-w-full"
              value={project}
              emptyLabel={collaborator ? undefined : 'No project'}
              options={projects.map((p) => ({ value: p.id, label: p.title }))}
              onChange={(e) => setProject(e.target.value)}
            />
          ) : null}
          <Button type="submit" disabled={pending || !reading?.title}>
            Add
          </Button>
        </div>
        {/* WHAT IT UNDERSTOOD, before anything is saved: the title, and each word that set something. */}
        {reading?.title ? (
          <p className="flex flex-wrap items-center gap-2 text-body-sm text-muted" aria-live="polite" data-quick-add-reading>
            <span>
              Will add <strong className="text-text">{reading.title}</strong>
            </span>
            {reading.assignee ? <Badge size="sm">{reading.assignee.name}</Badge> : null}
            {reading.dueDay ? <Badge size="sm">{quickAddDayLabel(reading.dueDay)}</Badge> : null}
            {reading.priority ? <Badge size="sm">{TASK_PRIORITY_LABELS[reading.priority]} priority</Badge> : null}
            {reading.unknownPeople.length > 0 ? <span>Nobody here is called {reading.unknownPeople.join(' or ')}, so it stays in the title.</span> : null}
            <span>Press Enter to save. Remove a word to undo what it set.</span>
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-body-sm text-danger">
            {error}
          </p>
        ) : null}
      </form>
      )}

      {collaborator ? null : <SavedViews slug={slug} screen="todos" query={viewQueryFromParams((k) => params.get(k))} starters={TODOS_STARTER_VIEWS} allLabel="Mine" onOpen={openView} />}

      {collaborator && !mine ? (
        <p className="text-body-sm">
          <Link href={`${base}?view=${MY_WORK_VIEW}`} className="font-semibold text-primary-strong hover:underline" data-my-work-link>
            My work across Spaces
          </Link>
        </p>
      ) : null}

      {mine ? (
        myWork ? (
          <MyWork
            items={myWork}
            grouping={parseMyWorkGrouping(params.get('group'))}
            today={today}
            hereSpaceId={spaceId}
            onGroup={(next) => window.history.replaceState(null, '', savedViewHref(base, next === 'week' ? { view: MY_WORK_VIEW, group: 'week' } : { view: MY_WORK_VIEW }))}
          />
        ) : (
          <EmptyState
            variant="no-results"
            title="My work across Spaces"
            description="Your to-dos from every Space you are part of."
            action={
              <Link href={`${base}?view=${MY_WORK_VIEW}`} className="font-semibold text-primary-strong hover:underline">
                Open My work
              </Link>
            }
          />
        )
      ) : load ? (
        <TeamLoad todos={todos} team={team} today={today} onOpenPerson={(id) => openView({ owner: id })} />
      ) : (
        <>
      <ViewBar
        view={view}
        onChange={setView}
        people={team}
        viewerId={viewerId}
        groups={TODO_GROUPS}
        defaultGroup={TODO_DEFAULT_GROUP}
        statuses={TODO_STATUS_FILTERS}
        statusLabels={TODO_STATUS_FILTER_LABELS}
        sorts={TODO_SORTS}
        defaultSortLabel="Due date"
        defaultOwner={OWNER_ME}
        columns={TODO_COLUMN_OPTIONS}
        hidden={hidden}
        onHiddenChange={(next) => setView(view, next)}
      />

      {groups.length === 0 ? (
        <EmptyState
          variant={todos.length === 0 ? 'first-use' : 'no-results'}
          title={todos.length === 0 ? 'No to-dos yet' : 'Nothing in this view'}
          description={todos.length === 0 ? 'Write one in the box above. Add a name and a day and it lands with that person on that day.' : 'Try Everyone, or another status.'}
        />
      ) : (
        <div className="plan-todos space-y-5">
          {groups.map((g) => (
            <section key={g.key} aria-label={g.label} data-todo-group={g.key}>
              <h2 className="mb-1 flex items-baseline gap-2 text-body font-semibold text-text">
                {g.label}
                <span className="text-meta text-muted">{g.rows.length}</span>
              </h2>
              <ul className="plan-todo-list">
                {g.rows.map((row) => {
                  const t = byId.get(row.id)!
                  const done = t.status === 'done'
                  const late = todoOverdue(t, today)
                  const isOpen = openId === t.id
                  const who = nameOf(t.assigneeId)
                  const mayChange = t.canChange !== false
                  const hints = [
                    t.planTitle,
                    t.priority && shows('priority') ? `${TASK_PRIORITY_LABELS[t.priority]} priority` : null,
                    shows('estimate') ? estimateLabel(t.estMinutes) : null,
                  ].filter(Boolean)
                  return (
                    <li key={t.id} className="plan-todo" data-done={done || undefined} data-overdue={late || undefined} data-open={isOpen || undefined}>
                      <div className="plan-todo-line">
                        {mayChange ? (
                          <Checkbox
                            checked={done}
                            disabled={pending}
                            aria-label={`Done: ${t.title}`}
                            wrapperClassName="plan-todo-check"
                            onChange={(e) => move(t.id, e.target.checked ? 'done' : 'open')}
                          />
                        ) : (
                          <span className="plan-todo-check inline-block w-5" aria-hidden />
                        )}
                        <button type="button" className="plan-todo-open" aria-expanded={isOpen} onClick={() => setOpenId((cur) => (cur === t.id ? null : t.id))}>
                          <span className="plan-todo-title" title={t.title}>
                            {t.title}
                          </span>
                          {hints.length ? <span className="plan-todo-hints">{hints.join(' · ')}</span> : null}
                        </button>
                        {isOpen ? null : <TodoLinkPills notes={t.notes} collapsed inline />}
                        <span className="plan-todo-meta">
                          {shows('labels')
                            ? (t.labels ?? []).map((l) => (
                                <Badge key={l} size="sm">
                                  {l}
                                </Badge>
                              ))
                            : null}
                          {!shows('due') ? null : late ? (
                            <Badge tone="danger" size="sm">
                              Overdue · {quickAddDayLabel(t.dueDay!)}
                            </Badge>
                          ) : t.dueDay ? (
                            <span className="plan-todo-due">{quickAddDayLabel(t.dueDay)}</span>
                          ) : null}
                          {who && shows('owner') ? <span className="plan-todo-whoname">{who.split(/\s+/)[0]}</span> : null}
                          {shows('status') && !mayChange ? <span className="plan-todo-due">{TODO_STATUS_LABELS[t.status === 'snoozed' ? 'open' : t.status]}</span> : null}
                          {shows('status') && mayChange ? (
                          <Select
                            aria-label={`Status of "${t.title}"`}
                            wrapperClassName="inline-block w-max max-w-full"
                            value={t.status === 'snoozed' ? 'open' : t.status}
                            options={STATUS_OPTIONS}
                            disabled={pending}
                            onChange={(e) => move(t.id, e.target.value as TaskStatus)}
                          />
                          ) : null}
                        </span>
                      </div>
                      {isOpen ? null : (
                        <div className="lg:hidden">
                          <TodoLinkPills notes={t.notes} collapsed />
                        </div>
                      )}
                      {isOpen ? (
                        <div className="plan-todo-fold">
                          <PlanTodoDetails key={`${t.id}-${t.notes ?? ''}`} slug={slug} taskId={t.id} title={t.title} notes={t.notes} readOnly={!t.own || collaborator} onSaved={() => router.refresh()} />
                          <LabelsField key={`labels-${t.id}-${(t.labels ?? []).join('|')}`} labels={t.labels ?? []} what={`"${t.title}"`} readOnly={!t.own || collaborator} onSave={(next) => setTodoLabels(slug, t.id, next)} />
                          <dl className="plan-todo-facts">
                            <div>
                              <dt>Due</dt>
                              <dd>{t.dueDay ? quickAddDayLabel(t.dueDay) : 'No date'}</dd>
                            </div>
                            <div>
                              <dt>Who</dt>
                              <dd>{who || 'Nobody yet'}</dd>
                            </div>
                            <div>
                              <dt>Status</dt>
                              <dd>{late ? 'Overdue' : TODO_STATUS_LABELS[t.status]}</dd>
                            </div>
                            {t.planId ? (
                              <div>
                                <dt>Project</dt>
                                <dd>
                                  <Link href={t.own ? `/spaces/${slug}/settings/plans/${t.planId}?todo=${t.id}&from=todos` : `/spaces/${slug}/settings/plans?plan=${t.planId}`} className="font-semibold text-primary-strong hover:underline">
                                    {t.planTitle ?? 'Open the project'}
                                  </Link>
                                </dd>
                              </div>
                            ) : null}
                          </dl>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  )
}
