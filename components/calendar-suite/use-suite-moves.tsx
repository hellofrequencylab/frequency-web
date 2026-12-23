'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, TriangleAlert } from 'lucide-react'
import { SeriesSaveDialog } from '@/app/(main)/spaces/[slug]/settings/calendar/series-choice-dialog'
import { Button } from '@/components/ui/button'
import type { DetailsActions } from './suite-details-actions'
import { MoveConflictDialog } from './move-conflict-dialog'
import { nearbyTimes, reviewMove } from '@/lib/calendar/planner/clash'
import { Toast } from '@/components/ui/toast'
import type { AdaptedCalendar } from '@/lib/calendar/planner/adapters'
import { addDays } from '@/lib/calendar/planner/days'
import {
  overlayItems,
  overlayTasks,
  planAfter,
  planItemDrop,
  planTodoDrop,
  runWrite,
  type DropOutcome,
  type DropTarget,
  type ItemPlace,
  type MovePlan,
  type TodoPlace,
  type WriteDeps,
} from '@/lib/calendar/planner/drop'
import { STAGES } from '@/lib/calendar/planner/board'
import { overlayPlans, planStageDrop, runStageWrite, type StageDeps, type StageTarget } from '@/lib/calendar/planner/stage-drop'
import type { PlanStage, PlannerItem } from '@/lib/calendar/planner/types'
import { SNAP_MINUTES } from '@/lib/calendar/planner/week-layout'
import { useSuiteDnd, type DragSource, type SuiteDnd } from './use-suite-dnd'

// MOVING THINGS ON THE CALENDAR. The one place a drop becomes a change a person sees and can take
// back: the drop is planned (lib/calendar/planner/drop.ts), a repeating date asks which dates it
// reaches, the grid shows the move at once, the existing server action writes it, and a toast offers
// Undo, which is the one write that restores the snapshot. If the server refuses, the grid goes back
// and the toast says why. The records stay the page's: this only lays moved places OVER them until the
// page reloads with the truth, and drops the overlay then.

/** The writes a drop makes: a date or a to-do moving, and a Plan changing stage (absent on a page that cannot restage). */
export type SuiteActions = WriteDeps & Partial<StageDeps> & Pick<DetailsActions, 'reviewDates'>

const NONE = { items: {}, todos: {}, plans: {} } as const
interface Overlay {
  items: Readonly<Record<string, ItemPlace>>
  todos: Readonly<Record<string, TodoPlace>>
  /** Plans that changed stage, until the page comes back with the truth. */
  plans: Readonly<Record<string, PlanStage>>
}

interface ToastState {
  id: number
  line: string
  tone: 'success' | 'danger' | 'neutral'
  undo: (() => void) | null
}

/** How long the toast stays, long enough to read the sentence and reach Undo. */
const TOAST_MS = 7000

export interface SuiteMoves {
  /** The calendar with moved places laid over it. */
  data: AdaptedCalendar
  dnd: SuiteDnd
  /** Puts a cancelled Plan back where it was (the Kanban card's Undo). */
  restore: (planId: string) => void
  /** The series question and the toast, to render once inside the calendar. */
  layer: ReactNode
  history: ReactNode
  /** Say one line in the toast, with an Undo when there is something to take back. */
  say: (line: string, tone: 'success' | 'danger' | 'neutral', undo?: (() => void) | null) => void
}

export function useSuiteMoves({
  base,
  actions,
  canEdit,
  ownSpaceId = '',
}: {
  base: AdaptedCalendar
  actions: SuiteActions
  canEdit: boolean
  /** The Space looking at its own calendar, so another Space's Plan is not restaged from here. */
  ownSpaceId?: string
}): SuiteMoves {
  const [overlay, setOverlay] = useState<Overlay>(NONE)
  const [review, setReview] = useState<{
    plan: MovePlan
    conflicts: ReturnType<typeof reviewMove>
    calendar: AdaptedCalendar
    choices?: number[]
  } | null>(null)
  const [recent, setRecent] = useState<{ id: string; line: string; undo: () => void }[]>([])
  const [context, setContext] = useState({ ownSpaceId, canEdit })
  if (context.ownSpaceId !== ownSpaceId || context.canEdit !== canEdit) {
    setContext({ ownSpaceId, canEdit })
    setRecent([])
    setReview(null)
  }
  const [seen, setSeen] = useState(base)
  // The page came back with the truth: the overlay has done its job.
  if (seen !== base) {
    setSeen(base)
    setReview(null)
    setOverlay(NONE)
  }
  const [toast, setToast] = useState<ToastState | null>(null)
  const [ask, setAsk] = useState<Extract<DropOutcome, { kind: 'ask' }> | null>(null)
  const counter = useRef(0)

  const data = useMemo<AdaptedCalendar>(
    () =>
      overlay === NONE || (!Object.keys(overlay.items).length && !Object.keys(overlay.todos).length && !Object.keys(overlay.plans).length)
        ? base
        : {
            ...base,
            items: overlayItems(base.items, overlay.items),
            tasks: overlayTasks(base.tasks, overlay.todos),
            plans: overlayPlans(base.plans, overlay.plans),
          },
    [base, overlay],
  )
  const latest = useRef(data)
  const actionsRef = useRef(actions)
  const ctxSpaceId = useRef(ownSpaceId)
  useEffect(() => {
    latest.current = data
    actionsRef.current = actions
    ctxSpaceId.current = ownSpaceId
  })

  const say = useCallback((line: string, tone: ToastState['tone'], undo: (() => void) | null = null) => {
    counter.current += 1
    setToast({ id: counter.current, line, tone, undo })
  }, [])

  const show = useCallback((plan: { items: Record<string, ItemPlace>; todo: Record<string, TodoPlace> }) => {
    setOverlay((o) => ({ ...o, items: { ...o.items, ...plan.items }, todos: { ...o.todos, ...plan.todo } }))
  }, [])
  const hide = useCallback((plan: MovePlan) => {
    setOverlay((o) => {
      const items = { ...o.items }
      const todos = { ...o.todos }
      for (const c of plan.items) delete items[c.id]
      if (plan.todo) delete todos[plan.todo.id]
      return { ...o, items, todos }
    })
  }, [])
  const showStage = useCallback((planId: string, stage: PlanStage) => {
    setOverlay((o) => ({ ...o, plans: { ...o.plans, [planId]: stage } }))
  }, [])
  const hideStage = useCallback((planId: string) => {
    setOverlay((o) => {
      const plans = { ...o.plans }
      delete plans[planId]
      return { ...o, plans }
    })
  }, [])

  // One move, whatever it moves: shown at once, written, and offered back with Undo. Undo is the one
  // write that restores the snapshot; the view shows it back at once and goes forward again if the
  // server says no.
  const land = useCallback(
    async (m: { historyKey?: string; apply: () => void; revert: () => void; write: () => Promise<string | null>; undo: (() => Promise<string | null>) | null; line: string }) => {
      m.apply()
      const error = await m.write()
      if (error) {
        m.revert()
        say(`Nothing moved. ${error}`, 'danger')
        return
      }
      const undo = m.undo
      let used = false
      const reverse = undo ? async () => {
        if (used) return
        used = true
        if (m.historyKey) setRecent(rows => rows.filter(row => row.undo !== reverse))
        m.revert()
        const failed = await undo()
        if (failed) {
          m.apply()
          say(`Could not undo that. ${failed}`, 'danger')
        } else {
          say('Put it back.', 'neutral')
        }
      } : null
      const id = m.historyKey
      if (id && reverse) setRecent(rows => [{ id, line: m.line, undo: reverse }, ...rows.filter(row => row.id !== id)].slice(0, 5))
      say(m.line, 'success', reverse)
    },
    [say],
  )

  const commit = useCallback(
    (plan: MovePlan) => {
      // Undo may only reverse this move. Never take a newer revision from a refreshed grid.
      let savedRevision = false
      let undo = plan.undo
      return land({
        // Only retain moves whose inverse is bound to the exact version saved.
        get historyKey() { return undo?.type === 'entry' && savedRevision ? undo.entryId : undefined },
        apply: () => show(planAfter(plan)),
        revert: () => hide(plan),
        write: () => runWrite(plan.write, actionsRef.current, revision => {
          savedRevision = true
          if (undo?.type === 'entry') undo = { ...undo, input: { ...undo.input, revision } }
        }),
        undo: undo ? () => runWrite(undo!, actionsRef.current) : null,
        line: plan.line,
      })
    },
    [hide, land, show],
  )

  // Where a cancelled Plan came from, so its Undo goes back there. A Plan cancelled in an earlier visit
  // is not in here, and goes back to Planning.
  const cancelledFrom = useRef(new Map<string, PlanStage>())
  const restage = useCallback(
    (planId: string, to: PlanStage) => {
      const card = latest.current.plans.find((p) => p.id === planId)
      if (!card) return
      const out = planStageDrop(card, to, ctxSpaceId.current)
      if (out.kind === 'refused') say(out.line, 'neutral')
      else if (out.kind === 'ready') {
        const { move } = out
        if (move.to === 'cancelled') cancelledFrom.current.set(move.planId, move.from)
        void land({
          apply: () => showStage(move.planId, move.to),
          revert: () => hideStage(move.planId),
          write: () => runStageWrite(move.write, actionsRef.current),
          undo: () => runStageWrite(move.undo, actionsRef.current),
          line: move.line,
        })
      }
    },
    [hideStage, land, say, showStage],
  )
  const restore = useCallback(
    (planId: string) => {
      if (!canEdit) return
      const from = cancelledFrom.current.get(planId) ?? 'planning'
      // A Plan that was live is a Production again: Go live is what publishes it, not Undo.
      restage(planId, from === 'event' ? 'production' : from)
    },
    [canEdit, restage],
  )

  // A keyboard move can cross a window edge. A whole series can do that even
  // when the dragged card lands inside this week. Check the full shifted span.
  const reviewId = useRef(0)
  useEffect(() => () => { reviewId.current += 1 }, [canEdit, ownSpaceId])
  const reviewOrCommit = useCallback(async (plan: MovePlan) => {
    if (!canEdit) return
    const id = ++reviewId.current
    const calendar = latest.current
    const { reviewDates } = actionsRef.current
    const { write } = plan
    let checked: readonly PlannerItem[] = calendar.items
    if (write.type !== 'todo' && plan.items.length && reviewDates) {
      const dates = plan.items.flatMap(({ after }) => [after.date, after.end ?? after.date]).sort()
      try {
        const result = await reviewDates(write.entryId, dates[0], dates[dates.length - 1])
        if (id !== reviewId.current) return
        if (calendar !== latest.current) return say('The calendar changed. Please move the entry again.', 'neutral')
        if ('error' in result) return say(result.error, 'danger')
        const combined = new Map<string, PlannerItem>(calendar.items.map(row => [row.id, row]))
        for (const row of result.data) combined.set(row.id, { ...row, title: combined.get(row.id)?.title ?? row.title })
        checked = [...combined.values()]
      } catch {
        if (id === reviewId.current) say('Could not check availability. Nothing moved. Try again.', 'danger')
        return
      }
    }
    const conflicts = reviewMove(checked, plan.items)
    if (conflicts.length) {
      const change = plan.items.length === 1 ? plan.items[0] : undefined
      const item = change && calendar.items.find(row => row.id === change.id)
      const choices = change && item && !item.series && !item.entryInput?.repeat && change.after.startMin != null && !change.after.end
        ? nearbyTimes(checked, item, change.after) : undefined
      setReview({ plan, conflicts, calendar, choices })
    }
    else await commit(plan)
  }, [canEdit, commit, say])

  const onDrop = useCallback(
    (src: DragSource, target: DropTarget | StageTarget) => {
      if (!canEdit) return
      const cur = latest.current
      if (src.kind === 'plan') {
        if (target.zone === 'stage') restage(src.id, target.stage)
        return
      }
      if (target.zone === 'stage') return
      let outcome: DropOutcome | null = null
      if (src.kind === 'item') {
        const item = cur.items.find((i) => i.id === src.id)
        outcome = item ? planItemDrop(item, target, cur.items) : null
      } else {
        const task = cur.tasks.find((t) => t.id === src.id)
        outcome = task ? planTodoDrop(task, target) : null
      }
      if (!outcome || outcome.kind === 'noop') return
      if (outcome.kind === 'refused') say(outcome.line, 'neutral')
      else if (outcome.kind === 'ask') setAsk(outcome)
      else void reviewOrCommit(outcome.plan)
    },
    [canEdit, reviewOrCommit, restage, say],
  )

  // The keyboard is the equal path: Shift with an arrow moves the focused date. Left and Right a day,
  // Up and Down a week on a day grid, or 15 minutes on the time grid. On a Kanban card, Left and Right
  // step the Plan one stage.
  const keyTarget = useCallback(
    (kind: DragSource['kind'], id: string, e: KeyboardEvent<HTMLElement>, grid: boolean): DropTarget | StageTarget | null => {
      if (e.ctrlKey || e.metaKey || e.altKey || !e.shiftKey) return null
      const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
      const vertical = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      if (!step && !vertical) return null
      const cur = latest.current
      if (kind === 'plan') {
        const at = STAGES.findIndex((s) => s.key === cur.plans.find((p) => p.id === id)?.stage)
        const next = step ? STAGES[at + step] : undefined
        return at < 0 || !next ? null : { zone: 'stage', stage: next.key }
      }
      const it = kind === 'item' ? cur.items.find((i) => i.id === id) : null
      const tk = kind === 'todo' ? cur.tasks.find((t) => t.id === id) : null
      const day = it?.date ?? tk?.due
      if (!day) return null
      const startMin = it ? it.startMin : (tk?.startMin ?? null)
      if (step) return { zone: 'day', day: addDays(day, step) }
      if (grid && startMin != null && !it?.end) {
        return { zone: 'time', day, startMin: Math.max(0, Math.min(1439 - SNAP_MINUTES, startMin + vertical * SNAP_MINUTES)) }
      }
      return { zone: 'day', day: addDays(day, vertical * 7) }
    },
    [],
  )

  const dnd = useSuiteDnd(canEdit, onDrop, keyTarget)

  const onChoose = useCallback(
    (choice: 'thisDate' | 'series' | 'keep') => {
      const pending = ask
      setAsk(null)
      const plan = pending?.choose(choice) ?? null
      if (plan) void reviewOrCommit(plan)
    },
    [ask, reviewOrCommit],
  )
  const dismiss = useCallback(() => setToast(null), [])

  const layer = (
    <>
      {ask ? <SeriesSaveDialog open title={ask.title} plan={ask.series} onChoose={onChoose} /> : null}
      {review && canEdit && (
        <MoveConflictDialog
          conflicts={review.conflicts}
          choices={review.choices}
          onChoose={time => {
            setReview(null)
            if (review.calendar !== data) return say('The calendar changed. Please move the entry again.', 'neutral')
            const change = review.plan.items[0]
            onDrop({ kind: 'item', id: change.id, grabPx: 0 }, { zone: 'time', day: change.after.date, startMin: time })
          }}
          onCancel={() => setReview(null)}
          onConfirm={() => {
            setReview(null)
            if (review.calendar !== data) return say('The calendar changed. Please move the entry again.', 'neutral')
            void commit(review.plan)
          }}
        />
      )}
      {toast ? (
        <div className="cal-toast" key={toast.id}>
          <Toast
            tone={toast.tone === 'danger' ? 'danger' : toast.tone === 'success' ? 'success' : 'neutral'}
            icon={toast.tone === 'danger' ? <TriangleAlert className="h-5 w-5" /> : <Check className="h-5 w-5" />}
            title={toast.line}
            duration={TOAST_MS}
            onDismiss={dismiss}
            footer={
              canEdit && toast.undo ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const undo = toast.undo
                    dismiss()
                    undo?.()
                  }}
                >
                  Undo
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : null}
    </>
  )

  const history = canEdit && recent.length > 0 ? <details className="shrink-0 border-b border-border bg-surface px-4 text-body-sm text-text">
    <summary className="cursor-pointer py-3 font-semibold">Recent moves · {recent.length}</summary>
    <ul className="max-h-44 divide-y divide-border overflow-auto">{recent.map(row =>
      <li className="flex items-center justify-between gap-2 py-2" key={row.id}>
        <span className="min-w-0 break-words">{row.line}</span>
        <Button type="button" variant="secondary" size="sm" onClick={row.undo}>Undo move</Button>
      </li>)}</ul>
  </details> : null
  return { data, dnd, layer, history, say, restore }
}
