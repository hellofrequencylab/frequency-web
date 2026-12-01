'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition, type DragEvent, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { AdminFrameSection } from '@/components/frequency/admin/admin-page-frame'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { EmptyState } from '@/components/ui/empty-state'
import { Field, Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import { cn } from '@/lib/utils'
import type { NeedsYouDecision, NeedsYouModel, NeedsYouSpace, NeedsYouTag, NeedsYouTodo } from '@/lib/work/needs-you-core'
import { canPlanTodo, planLine, type WeekPlace } from '@/lib/work/today-week-core'
import { assignPlanTodo, moveSpaceTodo, setSpaceTaskDone } from '@/app/(main)/spaces/[slug]/settings/calendar/task-actions'
import { addQuickItem } from '@/app/(main)/spaces/[slug]/settings/calendar/pencil-actions'
import { archiveNotice } from '@/app/(main)/inbox/actions'
import { TodayWeek, type WeekHands } from './today-week'

// TODAY, the client half (SCAN-1399; the one inbox, Phase 4 of the unified Projects plan). Draws the one
// needs-you model (lib/work/needs-you-core.ts) as compact rows in three sections (owner 2026-12-01, the
// simplify audit): Do now, Decide, and Later, which stays folded until it is opened. To-dos nobody has
// are one line on Mine that opens Everyone, where each can be claimed. Every write goes through the
// existing actions (tick off, claim and quick add are the calendar's to-do actions; Done on a tag is the
// Inbox's own Done), so Today is a view over the same rows and never a second store. A write that fails
// puts the row back and says so. Beside the list on a wide screen sits the coming week (today-week.tsx):
// drag a to-do onto a time to plan it, through the calendar's own moveSpaceTodo. Each row's Plan button
// does the same with a day and a time, for a phone and the keyboard.
//
// Styled by the console kit and semantic tokens only: Space themes never reach a console page.

const DECISION_ICON: Record<NeedsYouDecision['decision'], FqIconName> = {
  invite: 'invite',
  'pencil-ending': 'edit',
  'pencil-ended': 'clock',
  publish: 'event',
  'project-overdue': 'clock',
  blocked: 'flag',
  'at-risk': 'flag',
}

const SECTION_TONE: Partial<Record<NeedsYouModel['sections'][number]['key'], 'warning' | 'primary'>> = {
  now: 'primary',
  decide: 'primary',
}

/** The primary "Add to-do" button with its small composer beneath it. Lives in the page head. */
export function AddTodoButton({ spaces }: { spaces: readonly NeedsYouSpace[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [day, setDay] = useState('')
  const [slug, setSlug] = useState(spaces[0]?.slug ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  if (spaces.length === 0) return null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    start(async () => {
      const res = await addQuickItem(slug, { kind: 'todo', title, day: day || null })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setTitle('')
      setDay('')
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <div ref={box} className="relative">
      <Button type="button" size="sm" className="w-full sm:w-auto" aria-expanded={open} aria-controls="today-add" onClick={() => setOpen((v) => !v)}>
        <FqIcon name="plus" size={16} /> Add to-do
      </Button>
      {open ? (
        <form
          id="today-add"
          onSubmit={submit}
          className="card absolute inset-x-0 top-full z-20 mt-2 flex flex-col gap-3 p-4 shadow-pop sm:inset-x-auto sm:right-0 sm:w-80"
          data-today-add
        >
          <Field label="To-do">
            <Input ref={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Call the venue about Saturday" maxLength={200} required />
          </Field>
          <Field label="Due" hint="Leave it empty for no date.">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
          {spaces.length > 1 ? (
            <Field label="Space">
              <Select value={slug} onChange={(e) => setSlug(e.target.value)} options={spaces.map((s) => ({ value: s.slug, label: s.name }))} />
            </Field>
          ) : null}
          {error ? (
            <p role="alert" className="text-body-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={pending} disabled={!title.trim()}>
              Add to-do
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  )
}

function DecisionRow({ row, showSpace }: { row: NeedsYouDecision; showSpace: boolean }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3" data-today-row="decision">
      <span
        aria-hidden
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-pill',
          row.late ? 'bg-warning-bg text-warning' : 'bg-surface-elevated text-muted',
        )}
      >
        <FqIcon name={DECISION_ICON[row.decision]} size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={row.href} className="block truncate text-body-sm font-semibold text-text hover:underline">
          {row.title}
        </Link>
        <p className={cn('truncate text-body-sm', row.late ? 'font-medium text-warning' : 'text-muted')}>
          {row.sub}
          {showSpace ? <span className="text-muted">{` · ${row.space.name}`}</span> : null}
        </p>
      </div>
      <Button asChild variant="secondary" size="sm">
        <Link href={row.href}>{row.action}</Link>
      </Button>
    </li>
  )
}

function TagRow({ row, showSpace, done, busy, onDone }: { row: NeedsYouTag; showSpace: boolean; done: boolean; busy: boolean; onDone: (row: NeedsYouTag) => void }) {
  return (
    <li className={cn('flex items-center gap-3 px-4 py-3 transition-opacity motion-reduce:transition-none', done && 'opacity-60')} data-today-row="tag">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-primary-bg text-primary-strong">
        <FqIcon name="message" size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={row.href} className="block truncate text-body-sm font-semibold text-text hover:underline">
          {row.title}
        </Link>
        <p className="truncate text-body-sm text-muted">
          {row.sub}
          {showSpace ? ` · ${row.space.name}` : null}
        </p>
      </div>
      <span className="hidden shrink-0 text-body-sm tabular-nums text-muted sm:inline">{row.whenLabel}</span>
      <Button type="button" variant="ghost" size="xs" disabled={busy || done} onClick={() => onDone(row)} aria-label={`Done: tag on ${row.title}`}>
        Done
      </Button>
    </li>
  )
}

/** The keyboard and phone path to the Week: pick a day and, if you like, a time. */
function PlanButton({ row, today, place, busy, onPlan }: { row: NeedsYouTodo; today: string; place: WeekPlace; busy: boolean; onPlan: (row: NeedsYouTodo, day: string | null, startMin: number | null) => void }) {
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState(place.due ?? today)
  const [time, setTime] = useState(place.startMin == null ? '' : `${String(Math.floor(place.startMin / 60)).padStart(2, '0')}:${String(place.startMin % 60).padStart(2, '0')}`)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!day) return
    const [h, m] = time.split(':').map(Number)
    setOpen(false)
    onPlan(row, day, time && Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null)
  }

  return (
    <div ref={box} className="relative shrink-0">
      <Button type="button" variant="ghost" size="xs" disabled={busy} aria-expanded={open} aria-label={`Plan: ${row.title}`} title="Plan a day and time" onClick={() => setOpen((v) => !v)}>
        <FqIcon name="clock" size={14} />
      </Button>
      {open ? (
        <form onSubmit={submit} className="card absolute right-0 top-full z-20 mt-2 flex w-64 flex-col gap-3 p-4 shadow-pop" data-today-plan>
          <Field label="Day">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
          </Field>
          <Field label="Time" hint="Leave it empty for all day.">
            <Input type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!day}>
              Plan it
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  )
}

function TodoRow({
  row,
  showSpace,
  canEdit,
  done,
  claimedByMe,
  busy,
  onDone,
  onClaim,
  viewer,
  plan,
}: {
  row: NeedsYouTodo
  showSpace: boolean
  canEdit: boolean
  done: boolean
  claimedByMe: boolean
  busy: boolean
  onDone: (row: NeedsYouTodo, done: boolean) => void
  onClaim: (row: NeedsYouTodo) => void
  viewer: { name: string; avatarUrl: string | null }
  /** Set when this to-do can be planned on the Week: its place, the drag, and the Plan button's write. */
  plan?: { today: string; place: WeekPlace; dragProps: Record<string, unknown>; onPlan: (row: NeedsYouTodo, day: string | null, startMin: number | null) => void }
}) {
  const context = [
    row.parent ? (
      <Link key="p" href={row.parent.href} className="hover:text-text hover:underline">
        {row.parent.title}
      </Link>
    ) : null,
    row.sharedFrom ? <span key="s">{`with ${row.sharedFrom}`}</span> : null,
    showSpace ? <span key="sp">{row.space.name}</span> : null,
  ].filter(Boolean)
  return (
    <li
      {...(plan?.dragProps ?? {})}
      className={cn('flex items-center gap-3 px-4 py-3 transition-opacity motion-reduce:transition-none', done && 'opacity-60', plan && 'xl:cursor-grab')}
      data-today-row="todo"
    >
      {canEdit ? (
        <Checkbox checked={done} disabled={busy} onChange={(e) => onDone(row, e.target.checked)} aria-label={`Done: ${row.title}`} />
      ) : (
        <span aria-hidden className="size-5 shrink-0 rounded-pill border border-border" />
      )}
      <div className="min-w-0 flex-1">
        <Link href={row.href} className={cn('block truncate text-body-sm font-semibold text-text hover:underline', done && 'line-through')}>
          {row.title}
        </Link>
        {context.length ? (
          <p className="flex min-w-0 items-center gap-1.5 truncate text-body-sm text-muted">
            {context.flatMap((node, i) => (i ? [<span key={`d${i}`} aria-hidden>·</span>, node] : [node]))}
          </p>
        ) : null}
      </div>
      {row.dueLabel ? (
        <span className={cn('shrink-0 text-body-sm tabular-nums', row.overdue ? 'font-semibold text-warning' : 'text-muted')}>
          {row.overdue ? <span className="sr-only">Overdue, due </span> : null}
          {row.dueLabel}
        </span>
      ) : null}
      {claimedByMe ? (
        <Avatar src={viewer.avatarUrl} name={viewer.name} size="xs" />
      ) : row.assignee ? (
        <span title={row.assignee.name} className="shrink-0">
          <Avatar src={row.assignee.avatarUrl} name={row.assignee.name} size="xs" />
        </span>
      ) : canEdit && row.claimable ? (
        <Button type="button" variant="secondary" size="xs" disabled={busy} onClick={() => onClaim(row)}>
          Claim
        </Button>
      ) : null}
      {plan && !done ? <PlanButton row={row} today={plan.today} place={plan.place} busy={busy} onPlan={plan.onPlan} /> : null}
    </li>
  )
}

/** The sections, as compact rows in the console's card. */
export function TodayBoard({
  model,
  viewerId,
  viewer,
  canEdit,
  showSpace = false,
  emptyAction,
  unclaimedHref,
}: {
  model: NeedsYouModel
  viewerId: string | null
  viewer: { name: string; avatarUrl: string | null }
  canEdit: boolean
  /** The Console's Today names each row's Space. */
  showSpace?: boolean
  emptyAction?: { href: string; label: string }
  /** On Mine: where the to-dos nobody has are listed (Everyone). Absent on Everyone, which lists them. */
  unclaimedHref?: string
}) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const [claimed, setClaimed] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  // Where a planned to-do now sits, until the server's answer redraws the page; and the last move's line.
  const [moves, setMoves] = useState<Readonly<Record<string, WeekPlace>>>({})
  const [planned, setPlanned] = useState<{ line: string; undo: () => void } | null>(null)
  const inHand = useRef<NeedsYouTodo | null>(null)
  const [dragging, setDragging] = useState(false)

  const flip = (set: ReadonlySet<string>, id: string, on: boolean) => {
    const next = new Set(set)
    if (on) next.add(id)
    else next.delete(id)
    return next
  }

  const onDone = (row: NeedsYouTodo, isDone: boolean) => {
    setError(null)
    setDone((cur) => flip(cur, row.id, isDone))
    start(async () => {
      const res = await setSpaceTaskDone(row.space.slug, row.id, isDone)
      if (isError(res)) {
        // Put the row back: the box must never claim a write that did not land.
        setDone((cur) => flip(cur, row.id, !isDone))
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  const onClaim = (row: NeedsYouTodo) => {
    if (!viewerId) return
    setError(null)
    setClaimed((cur) => flip(cur, row.id, true))
    start(async () => {
      const res = await assignPlanTodo(row.space.slug, row.id, viewerId)
      if (isError(res)) {
        setClaimed((cur) => flip(cur, row.id, false))
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  // The latest moves, for a write started from an older render (Undo runs after the move it undoes).
  const movesNow = useRef(moves)
  useEffect(() => {
    movesNow.current = moves
  })
  const placeOf = (row: NeedsYouTodo): WeekPlace => moves[row.id] ?? { due: row.due, startMin: row.startMin }

  const onPlan = (row: NeedsYouTodo, day: string | null, startMin: number | null) => {
    const before = movesNow.current[row.id] ?? { due: row.due, startMin: row.startMin }
    if (before.due === day && before.startMin === startMin) return
    setError(null)
    setPlanned(null)
    setMoves((cur) => ({ ...cur, [row.id]: { due: day, startMin } }))
    start(async () => {
      const res = await moveSpaceTodo(row.space.slug, row.id, day, startMin)
      if (isError(res)) {
        // Put it back where it was: the grid must never show a move that did not land.
        setMoves((cur) => ({ ...cur, [row.id]: before }))
        setError(res.error)
        return
      }
      setPlanned({ line: planLine(day, startMin), undo: () => onPlan(row, before.due, before.startMin) })
      router.refresh()
    })
  }

  const dragProps = (row: NeedsYouTodo): Record<string, unknown> =>
    canPlanTodo(row, canEdit)
      ? {
          draggable: true,
          onDragStart: (e: DragEvent<HTMLElement>) => {
            inHand.current = row
            e.dataTransfer.effectAllowed = 'move'
            // Some text, because a drag with an empty payload is cancelled on the spot in Firefox.
            try {
              e.dataTransfer.setData('text/plain', row.title)
            } catch {
              // The to-do in hand is in the ref either way.
            }
            // After the browser has taken the drag image: re-rendering mid-start can cancel the drag.
            setTimeout(() => inHand.current && setDragging(true), 0)
          },
          onDragEnd: () => {
            inHand.current = null
            setDragging(false)
          },
        }
      : {}

  const hands: WeekHands = {
    dragProps,
    dragging,
    onDrop: (day, startMin) => {
      const row = inHand.current
      inHand.current = null
      setDragging(false)
      if (row) onPlan(row, day, startMin)
    },
  }

  const onTagDone = (row: NeedsYouTag) => {
    setError(null)
    setDone((cur) => flip(cur, row.id, true))
    start(async () => {
      try {
        const form = new FormData()
        form.set('id', row.id)
        await archiveNotice(form)
        router.refresh()
      } catch {
        setDone((cur) => flip(cur, row.id, false))
        setError('That tag could not be marked done. Try again.')
      }
    })
  }

  const shown = model.sections.filter((s) => s.rows.length > 0)
  // One quiet line for the to-dos nobody has: they are handed out on Everyone, never stacked under Decide.
  const unclaimed =
    unclaimedHref && model.unclaimed > 0 ? (
      <p className="text-body-sm text-muted" data-today-unclaimed>
        {model.unclaimed === 1 ? '1 to-do nobody has yet.' : `${model.unclaimed} to-dos nobody has yet.`}{' '}
        <Link href={unclaimedHref} className="font-semibold text-text hover:underline">
          Hand them out
        </Link>
      </p>
    ) : null

  if (shown.length === 0) {
    return (
      <div className="flex flex-col gap-4">
      <EmptyState
        variant="cleared"
        title="You're clear for today."
        description="Nothing is waiting on you. To-dos and tags from your projects land here."
        action={
          emptyAction ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={emptyAction.href}>{emptyAction.label}</Link>
            </Button>
          ) : undefined
        }
      />
      {unclaimed}
      </div>
    )
  }

  const rowsOf = (section: NeedsYouModel['sections'][number]) => (
    <ul className="card divide-y divide-border" data-today-section={section.key} aria-label={section.title}>
      {section.rows.map((row) =>
        row.kind === 'decision' ? (
          <DecisionRow key={row.id} row={row} showSpace={showSpace} />
        ) : row.kind === 'tag' ? (
          <TagRow key={row.id} row={row} showSpace={showSpace} done={done.has(row.id)} busy={busy} onDone={onTagDone} />
        ) : (
          <TodoRow
            key={row.id}
            row={row}
            showSpace={showSpace}
            canEdit={canEdit}
            done={done.has(row.id)}
            claimedByMe={claimed.has(row.id)}
            busy={busy}
            onDone={onDone}
            onClaim={onClaim}
            viewer={viewer}
            plan={canPlanTodo(row, canEdit) && model.today ? { today: model.today, place: placeOf(row), dragProps: dragProps(row), onPlan } : undefined}
          />
        ),
      )}
    </ul>
  )
  const headOf = (section: NeedsYouModel['sections'][number]) => (
    <span className="inline-flex items-center gap-2">
      {section.title}
      <Badge size="sm" tone={SECTION_TONE[section.key] ?? 'neutral'}>
        {section.rows.length}
      </Badge>
    </span>
  )

  const list = (
    <div className="flex min-w-0 flex-col gap-6" data-today-board>
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
      {planned ? (
        <p role="status" className="flex items-center gap-2 text-body-sm text-muted">
          {planned.line}
          <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={planned.undo}>
            Undo
          </Button>
        </p>
      ) : null}
      {shown.map((section) =>
        section.key === 'later' ? (
          // Later stays folded: what is coming up, what has no day yet and what waits on someone else are
          // one click away and never crowd what needs doing now.
          <details key={section.key} className="group flex flex-col" data-today-later>
            <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-text [&::-webkit-details-marker]:hidden">
              <FqIcon name="chevron" size={16} className="shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" />
              <h2 className="h3">{headOf(section)}</h2>
            </summary>
            <div className="mt-3">{rowsOf(section)}</div>
          </details>
        ) : (
          <AdminFrameSection key={section.key} title={headOf(section)}>
            {rowsOf(section)}
          </AdminFrameSection>
        ),
      )}
      {unclaimed}
    </div>
  )

  if (!model.today) return list
  // Wide screens: the list and the week side by side, the week held in view while the list scrolls.
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(22rem,2fr)] xl:items-start">
      {list}
      <aside className="hidden xl:sticky xl:top-4 xl:block">
        <TodayWeek model={model} moves={moves} done={done} hands={hands} />
      </aside>
    </div>
  )
}
