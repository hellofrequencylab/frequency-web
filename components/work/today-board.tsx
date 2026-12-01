'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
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
import { assignPlanTodo, setSpaceTaskDone } from '@/app/(main)/spaces/[slug]/settings/calendar/task-actions'
import { addQuickItem } from '@/app/(main)/spaces/[slug]/settings/calendar/pencil-actions'
import { archiveNotice } from '@/app/(main)/inbox/actions'

// TODAY, the client half (SCAN-1399; the one inbox, Phase 4 of the unified Projects plan). Draws the one
// needs-you model (lib/work/needs-you-core.ts) as compact rows, in the plan's order: Overdue, Today,
// Tagged me, Waiting on others, Not scheduled yet, Decide, Coming up. Every write goes through the
// existing actions (tick off, claim and quick add are the calendar's to-do actions; Done on a tag is the
// Inbox's own Done), so Today is a view over the same rows and never a second store. A write that fails
// puts the row back and says so.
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
  overdue: 'warning',
  today: 'primary',
  tagged: 'primary',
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
    <li className={cn('flex items-center gap-3 px-4 py-3 transition-opacity motion-reduce:transition-none', done && 'opacity-60')} data-today-row="todo">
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
}: {
  model: NeedsYouModel
  viewerId: string | null
  viewer: { name: string; avatarUrl: string | null }
  canEdit: boolean
  /** The Console's Today names each row's Space. */
  showSpace?: boolean
  emptyAction?: { href: string; label: string }
}) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const [claimed, setClaimed] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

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

  if (shown.length === 0) {
    return (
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
    )
  }

  return (
    <div className="flex flex-col gap-6" data-today-board>
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
      {shown.map((section) => (
        <AdminFrameSection
          key={section.key}
          title={
            <span className="inline-flex items-center gap-2">
              {section.title}
              <Badge size="sm" tone={SECTION_TONE[section.key] ?? 'neutral'}>
                {section.rows.length}
              </Badge>
            </span>
          }
        >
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
                />
              ),
            )}
          </ul>
        </AdminFrameSection>
      ))}
    </div>
  )
}
