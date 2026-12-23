'use client'

import { useCallback, useEffect, useId, useRef, useState, useTransition, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { Dialog } from '@/components/ui/dialog'
import { DrawerResizeHandle } from '@/components/ui/drawer-resize-handle'
import { Button } from '@/components/ui/button'
import { Input, labelClasses } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { RailManifestFields } from '@/components/admin/rail/rail-manifest-fields'
import { RailManifestRepeat } from '@/components/admin/rail/rail-manifest-repeat'
import type { RepeatRow } from '@/components/admin/rail/rail-field-value'
import { fail, isError } from '@/lib/action-result'
import { PROJECT_CATEGORIES, projectCategory, projectShape } from '@/lib/calendar/plans-place'
import {
  CLIENT_STAGES,
  CLIENT_STAGE_START,
  PLAN_MAX_FILES,
  PLAN_MAX_LINKS,
  isClientPlan,
  planTargetDef,
  type SpacePlan,
} from '@/lib/calendar/plans'
import { assetRefFromField, assetRefToField } from '@/lib/library/asset-ref'
// The drawer is a rail composed from this declaration (ADR-1468, PROG-CAL2): the eyebrow, the
// section headings and every field come from the manifest, through PLAN_RAIL. No field is declared
// in this file; plan-rail-plan.test.ts fails if one is.
import { SPACE_PLAN_MANIFEST } from '@/lib/studio/entities/space-plan'
import { PLAN_RAIL, planStageLabel } from './plan-rail-plan'
import { REPEAT_ITEM_SELF } from '@/lib/studio/kernel/manifest'
import type { CrmTask } from '@/lib/crm/tasks'
import {
  acceptVeraChecklist,
  addPlanTodo,
  archiveSpacePlan,
  deleteSpacePlan,
  attachEventToPlan,
  listPlanLinkableEvents,
  listPlanTodos,
  planReadiness,
  reanchorPlanTodos,
  runPlanAgain,
  saveSpacePlan,
  setPlanTodoDone,
  listPlanShares,
  revokePlanShare,
  sharePlanWithSpace,
  veraPlanProposal,
  listPlanComments,
  listPlanActivity,
  setPlanHold,
} from './plan-actions'
import { pickPencilDate } from './entry-actions'
import { actorWords, type PlanActivityView } from '@/lib/calendar/plan-activity'
import { assignPlanTodo, listPlanAssignees } from './task-actions'
import type { AssigneeChoice } from '@/lib/calendar/shared-tasks-core'
import { PlanCommentThread } from './plan-comment-thread'
import { PlanTodoDetails } from './plan-todo-details'
import { TodoLinkPills } from './plan-todo-links'
import { groupTodos, todoDetails, type TodoGroup } from '@/lib/calendar/todo-details'
import { PlanCollaborators } from './plan-collaborators'
import { PlanOwnerField } from './plan-owner-field'
import { setProjectStatus } from './project-deal-actions'
import type { ProjectStatus } from '@/lib/calendar/project-status'
import { DealFactsPanel } from '../plans/deal-facts-panel'
import type { DealFacts } from '@/lib/crm/deal-facts-core'
import { PlanCategoryField } from './plan-category-field'
import { ProjectLinkChips } from './project-link-chips'
import { ProjectDealSection } from './project-deal-section'
import { DealConversation } from './deal-conversation'
import { ProjectScheduleFields } from './project-schedule-fields'
import { askDeleteProject } from './project-delete-confirm'
import { useThreadLive } from '@/components/threads/use-thread-live'
import { threadTopic } from '@/lib/threads/subjects'
import { markThreadRead } from '@/lib/threads/actions'
import { FindATimePanel } from './find-a-time-panel'
import { countByTask, type PlanCommentView } from '@/lib/calendar/plan-comments'
import { describeOffset, offsetFromForm } from '@/lib/calendar/relative-schedule'
import { shortDateLabel } from '@/lib/calendar/short-date'
import { isOverdueTodo, orderPlanTodos, todayDayKey } from '@/lib/calendar/plan-todo-order'
import { isActiveShare, shareStateWords, type PlanShareView } from '@/lib/calendar/plan-shares'
import type { VeraPlanProposal } from '@/lib/calendar/vera-plan'

export function PlanDrawer({
  slug,
  plan,
  entryId,
  open,
  onClose,
  onSaved,
  onArchived,
  deepSettingsHref,
  readOnly = false,
  sharedFrom = null,
  heldDates = [],
  hasDeal = false,
  inline = false,
  dealFacts = null,
  settingsOnly = false,
  settingsExtra = null,
}: {
  slug: string
  plan: SpacePlan | null
  entryId?: string | null
  open: boolean
  onClose: () => void
  onSaved?: (planId: string, stage: SpacePlan['stage']) => void
  /** The Plan was put away (HYG-120): drop it, and its tentative dates, from every view. */
  onArchived?: (planId: string) => void
  deepSettingsHref?: string
  /** A Plan shared with this Space (PROG-CAL7, LIVE-541): the record shows, nothing here writes.
   *  The host keeps every door; the guest reads until a later child says otherwise. */
  readOnly?: boolean
  /** The host Space's name, when the Plan is one shared with this Space. */
  sharedFrom?: string | null
  /** The candidate dates of a Pencil, A, B, C (SCAN-1404): the host knows them from the calendar it
   *  already read, so the drawer offers "Keep this date" without a read of its own. */
  heldDates?: readonly PlanHeldDate[]
  /** The project carries a deal: Delete then asks whether the deal goes too. */
  hasDeal?: boolean
  /** THE MESSAGES VIEW (owner 2026-12-02: "Click the user on the left with the full card on the right"):
   *  the same card drawn in place on the page, not as a side drawer. Close then clears the pick. */
  inline?: boolean
  /** A Deal's facts (LIVE-3195): where it came from, the email, what they do and its dates. */
  dealFacts?: DealFacts | null
  /** One more settings row from the host, drawn above the More fold (the project page's Private switch). */
  settingsExtra?: ReactNode
  /** THE PROJECT HAS ITS OWN PAGE (owner 2026-12-15: "When the side rail opens, it should only open the
   *  settings for the project"). Opened from that page, the panel leaves the to-dos and the comments to it. */
  settingsOnly?: boolean
}) {
  const [pending, start] = useTransition()
  // The manifest fields' values, keyed by manifest path, and the one repeat's rows. Both are built
  // from the Plan by helpers below so the key-reset block and the initial state cannot drift.
  const [values, setValues] = useState<Record<string, string>>(() => planValues(plan))
  // The repeat groups' rows, keyed by the group's own path. ONE bag rather than one useState per
  // collection: the manifest decides which groups exist (links, and since PROG-CAL14 images), and a
  // drawer that named them one at a time is the hand-built drawer PROG-CAL2 deleted.
  const [rows, setRows] = useState<Record<string, RepeatRow[]>>(() => planRepeatRows(plan))
  const [todoTitle, setTodoTitle] = useState('')
  // RELATIVE SCHEDULING (ADR-1386 P5). '' means this to-do has a fixed date, or none: the offset is
  // opt-in, because a checklist where every row must be anchored is a worse checklist.
  const [todoOffsetDays, setTodoOffsetDays] = useState('')
  const [todoOffsetDir, setTodoOffsetDir] = useState<'before' | 'after'>('before')
  const [todos, setTodos] = useState<CrmTask[]>([])
  // READINESS IS NULL UNTIL IT IS KNOWN (LIVE-467). An empty list read as "Ready for the next step"
  // for the whole round trip planReadiness took, and for good once it failed, because the call had
  // no catch. Null is "Checking"; a failed read says so instead of saying ready.
  const [gaps, setGaps] = useState<string[] | null>(null)
  const [readinessFailed, setReadinessFailed] = useState(false)
  const [href, setHref] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** What the last action did, for the buttons that used to write a row and say nothing. */
  const [notice, setNotice] = useState<string | null>(null)
  const [proposal, setProposal] = useState<VeraPlanProposal | null>(null)
  const [guestSpaceId, setGuestSpaceId] = useState('')
  // THE HANDSHAKE (LIVE-541): who may still be offered this Plan, and every share it has made.
  const [shareChoices, setShareChoices] = useState<{ value: string; label: string }[]>([])
  const [shares, setShares] = useState<PlanShareView[]>([])
  // THE THREAD (LIVE-542): every comment of the Plan, and which to-do's thread is unfolded.
  const [comments, setComments] = useState<PlanCommentView[]>([])
  const [openThread, setOpenThread] = useState<string | null>(null)
  // THE RECORD (LIVE-543): the latest things anyone did to the Plan, newest first.
  const [activity, setActivity] = useState<PlanActivityView[]>([])
  // WHO A TO-DO CAN GO TO (LIVE-544): both teams when the Plan is shared, this team alone otherwise.
  const [assignees, setAssignees] = useState<AssigneeChoice[]>([])
  // The names arrive a moment after the panel opens. Until they do, the owner reads as loading, never
  // as "A past teammate" (owner 2026-12-15: an active teammate showed as past while the list loaded).
  const [assigneesReady, setAssigneesReady] = useState(false)
  const [linkableEvents, setLinkableEvents] = useState<
    { id: string; title: string; whenLabel: string; planId: string | null }[]
  >([])
  const [linkEventId, setLinkEventId] = useState('')
  const planKey = plan?.id ?? ''
  // ONE PAGE (SCAN-1504, owner 2026-12-01 simplify audit): the four tabs are gone. The project reads
  // top to bottom: who and when, to-dos, notes, talk; the rest waits under More and History.
  const [shareOpen, setShareOpen] = useState(false)
  const [syncedKey, setSyncedKey] = useState(planKey)
  // THE PENCIL'S END DATE (SCAN-1404), as the field shows it: yyyy-mm-dd or ''.
  const [pencilEnds, setPencilEnds] = useState(plan?.holdUntil ?? '')
  // SAVES AS YOU GO (build brief 2026-12-15: "fields save on change, revert on refusal, no Save button").
  // `saved` is what the server last accepted: a refusal puts the fields back to it.
  const [saved, setSaved] = useState(() => ({ key: draftKey(planValues(plan), planRepeatRows(plan)), values: planValues(plan), rows: planRepeatRows(plan) }))
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  // An archive can be taken back from the notice for as long as the panel stays open.
  const [undoArchive, setUndoArchive] = useState<{ planId: string; status: ProjectStatus } | null>(null)
  if (planKey !== syncedKey) {
    setSyncedKey(planKey)
    setSaved({ key: draftKey(planValues(plan), planRepeatRows(plan)), values: planValues(plan), rows: planRepeatRows(plan) })
    setSaveState('idle')
    setUndoArchive(null)
    setPencilEnds(plan?.holdUntil ?? '')
    setShareOpen(false)
    setValues(planValues(plan))
    setRows(planRepeatRows(plan))
    setProposal(null)
    setTodoTitle('')
    setTodoOffsetDays('')
    setTodoOffsetDir('before')
    setTodos([])
    setGaps(null)
    setReadinessFailed(false)
    setHref(null)
    setError(null)
    setNotice(null)
    setGuestSpaceId('')
    setShareChoices([])
    setShares([])
    setComments([])
    setOpenThread(null)
    setActivity([])
    setAssignees([])
    setAssigneesReady(false)
    setLinkableEvents([])
    setLinkEventId('')
  }

  // The thread loads for BOTH sides: a guest reading the Plan read only still talks on it.
  useEffect(() => {
    if (!open || !plan) return
    let live = true
    listPlanComments(slug, plan.id)
      .then((res) => {
        if (live && !isError(res)) setComments(res.data)
      })
      .catch(() => {
        if (live) setComments([])
      })
    listPlanActivity(slug, plan.id)
      .then((res) => {
        if (live && !isError(res)) setActivity(res.data)
      })
      .catch(() => {
        if (live) setActivity([])
      })
    // The to-dos and the people they can go to load for both sides too (LIVE-544): a guest sees
    // the shared Plan's list, ticks one, and hands one across.
    listPlanTodos(slug, plan.id)
      .then((next) => {
        if (live) setTodos(next)
      })
      .catch(() => {
        if (live) setTodos([])
      })
    listPlanAssignees(slug, plan.id)
      .then((res) => {
        if (!live) return
        if (!isError(res)) setAssignees(res.data)
        setAssigneesReady(true)
      })
      .catch(() => {
        if (!live) return
        setAssignees([])
        setAssigneesReady(true)
      })
    return () => {
      live = false
    }
  }, [open, plan, slug])

  useEffect(() => {
    if (!open || !plan || readOnly) return
    let live = true
    listPlanShares(slug, plan.id)
      .then((res) => {
        if (!live || isError(res)) return
        setShareChoices(res.data.options)
        setShares(res.data.shares)
      })
      .catch(() => {
        if (live) setShareChoices([])
      })
    planReadiness(slug, plan.id, entryId ?? null)
      .then((r) => {
        if (!live) return
        setGaps(r.gaps)
        setReadinessFailed(false)
        setHref(r.href)
      })
      .catch(() => {
        if (!live) return
        setGaps(null)
        setReadinessFailed(true)
      })
    listPlanLinkableEvents(slug)
      .then((next) => {
        if (live) setLinkableEvents(next)
      })
      .catch(() => {
        if (live) setLinkableEvents([])
      })
    return () => {
      live = false
    }
  }, [open, plan, slug, entryId, readOnly])

  // A new comment from either team lands without a reload (LIVE-2528), and opening the Plan marks
  // its thread read, so the "New" line counts from here next time.
  const livePlanId = open && plan ? plan.id : null
  const onLiveComment = useCallback(() => {
    if (!livePlanId) return
    void listPlanComments(slug, livePlanId).then((res) => {
      if (!isError(res)) setComments(res.data)
    })
  }, [slug, livePlanId])
  useThreadLive(livePlanId ? threadTopic('plan', livePlanId) : null, onLiveComment)
  useEffect(() => {
    if (livePlanId) void markThreadRead('plan', livePlanId)
  }, [livePlanId, comments.length])
  // ONE WRITE PER PAUSE. The fields save themselves a moment after the last change; a save the server
  // refuses puts every field back to what it last accepted and says why. A blank title waits: it is a
  // person mid-retype, not a rename to nothing.
  const draft = draftKey(values, rows)
  const dirty = plan !== null && !readOnly && draft !== saved.key && (values.title ?? '').trim() !== ''
  const persist = (): Promise<void> => {
    if (!plan) return Promise.resolve()
    const client = isClientPlan(plan)
    const snapshot = { key: draft, values, rows }
    // A client Plan sends its client stage (SCAN-1405); the action writes it only when it changed.
    // The callback still hears the event-side stage, which is what every caller keys its views by.
    const stage = (client ? plan.stage : values.stage || plan.stage) as SpacePlan['stage']
    setSaveState('saving')
    return saveSpacePlan(slug, plan.id, {
      title: values.title ?? '',
      notes: values.notes ?? '',
      stage: client ? values.stage || plan.clientStage || CLIENT_STAGE_START : stage,
      targetKind: values.targetKind ?? plan.targetKind,
      // The repeats' rows, as the action's own shapes. parsePlanLinks keeps only http(s) urls and
      // parsePlanFiles only real Loom references; both cap where the controls' `max` stops Add.
      links: (rows.links ?? []).map((row) => ({ url: row.url ?? '', label: row.label ?? '' })),
      files: (rows.files ?? [])
        .map((row) => assetRefFromField(row[REPEAT_ITEM_SELF]))
        .filter((ref): ref is NonNullable<typeof ref> => ref !== null),
    }).then(
      (res) => {
        if (isError(res)) {
          setError(res.error)
          setValues(saved.values)
          setRows(saved.rows)
          setSaveState('idle')
        } else {
          setError(null)
          setSaved(snapshot)
          setSaveState('saved')
          onSaved?.(plan.id, stage)
        }
      },
      () => {
        setError('That did not save. Check your connection and change it again.')
        setValues(saved.values)
        setRows(saved.rows)
        setSaveState('idle')
      },
    )
  }
  const persistRef = useRef(persist)
  useEffect(() => {
    persistRef.current = persist
  })
  useEffect(() => {
    if (!dirty || saveState === 'saving') return
    const timer = setTimeout(() => void persistRef.current(), SAVE_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [dirty, draft, saveState])
  // Closing never drops the last keystrokes: what is unsaved goes out as the panel shuts.
  const close = () => {
    if (dirty && saveState !== 'saving') void persist()
    // An archive is told to the page as the panel shuts, so Undo stays in reach until then.
    if (undoArchive) onArchived?.(undoArchive.planId)
    onClose()
  }

  if (!plan) return null

  // One place both halves of the to-do list re-read from: the readiness bar counts OPEN to-dos, so
  // ticking one off has to move the bar in the same pass or the drawer would still say what is
  // missing after the person fixed it.
  const refreshReadiness = async (planId: string) => {
    try {
      const next = await planReadiness(slug, planId, entryId ?? null)
      setGaps(next.gaps)
      setReadinessFailed(false)
      setHref(next.href)
    } catch {
      setGaps(null)
      setReadinessFailed(true)
    }
  }
  const refresh = async (planId: string) => {
    setTodos(await listPlanTodos(slug, planId))
    await refreshReadiness(planId)
  }
  const refreshActivity = async (planId: string) => {
    const res = await listPlanActivity(slug, planId)
    if (!isError(res)) setActivity(res.data)
  }
  const refreshComments = async (planId: string) => {
    const res = await listPlanComments(slug, planId)
    if (!isError(res)) setComments(res.data)
  }
  const noteCounts = countByTask(comments)
  const todoOrder = orderPlanTodos(todos)
  const today = todayDayKey()
  // HEADERS FROM THE TITLES (owner 2026-12-15): "Get oriented: Sign in" sits under a "Get oriented"
  // header and reads "Sign in". A lead counts only when two to-dos share it.
  const openGroups = groupTodos(todoOrder.open, todos)
  const doneGroups = groupTodos(todoOrder.done, todos)
  const todoRow = (t: CrmTask, shownTitle: string = t.title) => {
    // An anchored to-do says so (in the date's tooltip and in its fold). Without it the person
    // has no way to tell which rows will follow the event when it moves.
    const anchor = describeOffset(t.dueOffsetDays)
    const notes = noteCounts.get(t.id) ?? 0
    const done = t.status === 'done'
    const overdue = isOverdueTodo(t, today)
    const who = t.assigneeProfileId ? assignees.find((a) => a.value === t.assigneeProfileId) ?? null : null
    const whoName = who ? who.label.replace(/\s*\(.*\)\s*$/, '').trim() : null
    const follows = anchor
      ? `Due ${anchor === 'on the day' ? 'on the day' : `${anchor} the date`}, and moves when the date moves.`
      : null
    const isOpen = openThread === t.id
    const linkCount = todoDetails(t.notes).links.length
    const hints = [
      linkCount > 0 ? (linkCount === 1 ? '1 link' : `${linkCount} links`) : null,
      notes > 0 ? (notes === 1 ? '1 note' : `${notes} notes`) : null,
    ].filter(Boolean)
    return (
      <li key={t.id} className="plan-todo" data-done={done || undefined} data-overdue={overdue || undefined} data-open={isOpen || undefined}>
        <div className="plan-todo-line">
          <Checkbox
            checked={done}
            disabled={pending}
            aria-label={`Done: ${t.title}`}
            wrapperClassName="plan-todo-check"
            onChange={(e) => toggleTodo(t.id, e.target.checked)}
          />
          {/* THE TITLE OPENS THE TO-DO (owner 2026-12-15): its description, its links, who and when,
              and its own thread (LIVE-542) fold out underneath. */}
          <button
            type="button"
            className="plan-todo-open"
            aria-expanded={isOpen}
            data-plan-todo-open={t.id}
            onClick={() => setOpenThread((cur) => (cur === t.id ? null : t.id))}
          >
            <span className="plan-todo-title" title={t.title}>
              {shownTitle}
            </span>
            {hints.length > 0 ? (
              <span className="plan-todo-hints" data-plan-todo-hints>
                {hints.join(' · ')}
              </span>
            ) : null}
          </button>
          <span className="plan-todo-meta">
            {t.dueAt ? (
              <span className="plan-todo-due" title={follows ?? undefined}>
                {overdue ? 'Late · ' : ''}
                {shortDateLabel(t.dueAt)}
              </span>
            ) : null}
            {/* WHO DOES IT (LIVE-544): a person on either team, by name, or nobody yet. The line
                shows their first name and their initials in a small circle; the real picker sits over
                the circle, invisible, so a click or a tap opens the native list of names and the
                keyboard reaches it as ever. */}
            {whoName ? <span className="plan-todo-whoname">{whoName.split(/\s+/)[0]}</span> : null}
            <span className="plan-todo-who" title={who ? who.label : 'Nobody yet'} data-empty={who ? undefined : true}>
              <span className="plan-todo-face" aria-hidden>
                {who ? initialsOf(who.label) : '+'}
              </span>
              <Select
                aria-label={`Assign "${t.title}"`}
                data-plan-todo-assignee={t.id}
                value={t.assigneeProfileId ?? ''}
                emptyLabel="Nobody yet"
                options={assignees}
                disabled={pending}
                onChange={(e) => assignTodo(t.id, e.target.value)}
                onKeyDown={enterDoesNothing}
              />
            </span>
          </span>
        </div>
        {isOpen ? null : <TodoLinkPills notes={t.notes} collapsed />}
        {isOpen && plan && (
          <div className="plan-todo-fold" data-plan-todo-comments={t.id}>
            <PlanTodoDetails
              key={`${t.id}-${t.notes ?? ''}`}
              slug={slug}
              taskId={t.id}
              title={t.title}
              notes={t.notes}
              readOnly={readOnly}
              onSaved={(next) => {
                setTodos((cur) => cur.map((x) => (x.id === t.id ? { ...x, notes: next } : x)))
                void refreshActivity(plan.id)
              }}
            />
            <dl className="plan-todo-facts" data-plan-todo-facts>
              <div>
                <dt>Due</dt>
                <dd>{t.dueAt ? `${overdue ? 'Late · ' : ''}${shortDateLabel(t.dueAt)}` : 'No date'}</dd>
              </div>
              <div>
                <dt>Who</dt>
                <dd>{whoName ?? 'Nobody yet'}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{done ? 'Done' : overdue ? 'Late' : 'To do'}</dd>
              </div>
            </dl>
            {follows ? <p className="text-meta text-muted">{follows}</p> : null}
            <PlanCommentThread
              slug={slug}
              planId={plan.id}
              taskId={t.id}
              comments={comments}
              onChanged={() => refreshComments(plan.id)}
              people={assignees}
              placeholder="A note on this to-do. Type @ to tag someone."
            />
          </div>
        )}
      </li>
    )
  }
  const todoGroups = (groups: TodoGroup<CrmTask>[]) =>
    groups.map((g) => (
      <li key={g.name ?? ''} className="plan-todo-group" data-plan-todo-group={g.name ?? ''}>
        {g.name ? (
          <p className="plan-todo-grouphead">
            {g.name}
            <span>{` · ${g.todos.length}`}</span>
          </p>
        ) : groups.length > 1 ? (
          <p className="plan-todo-grouphead">Other<span>{` · ${g.todos.length}`}</span></p>
        ) : null}
        <ul className="plan-todo-list">{g.todos.map((x) => todoRow(x.todo, x.title))}</ul>
      </li>
    ))
  const refreshShares = async (planId: string) => {
    const res = await listPlanShares(slug, planId)
    if (isError(res)) return
    setShareChoices(res.data.options)
    setShares(res.data.shares)
  }

  // ADD A TO-DO (LIVE-467). One function for the Add button and for Enter in the to-do inputs. Those
  // inputs sit inside the Save Plan form, so Enter used to submit it and close the drawer with the
  // to-do never added; Enter now adds the to-do and nothing else.
  const addTodo = () => {
    if (!plan || pending || !todoTitle.trim()) return
    setError(null)
    start(async () => {
      const res = await addPlanTodo(slug, plan.id, todoTitle, null, offsetFromForm(todoOffsetDays, todoOffsetDir))
        .catch(() => fail('We could not confirm that was added. Try again.'))
      if (isError(res)) setError(res.error)
      else {
        setTodoTitle('')
        setTodoOffsetDays('')
        await refresh(plan.id)
      }
    })
  }
  const enterAddsTodo = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    addTodo()
  }
  /** Enter in a text field that is not the Plan itself never saves and closes the drawer. */
  const enterDoesNothing = (e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (e.key === 'Enter') e.preventDefault()
  }

  // A client Plan (SCAN-1405) moves Setup, Launch, Running, Done, and is never made a Production.
  const client = isClientPlan(plan)
  // THE TYPE DECIDES THE BLOCKS (SCAN-1504): an event keeps its dates and readiness, a deal its deal,
  // and every other project is who, when, to-dos, notes and talk. The event steps mean nothing off an event.
  // The CATEGORY decides it (owner 2026-12-02): a project moved off Deals reads as its new category even
  // while its deal stays linked (the deal is still under More).
  const shape = projectShape(plan.targetKind, client)
  // The Category picker sets the type. Only an event keeps "Production opens", to pick which Production
  // (Event, Journey, Program) it becomes; every other project would only see the same choice twice.
  const railFields = shape === 'event'
    ? PLAN_RAIL.fields
    : PLAN_RAIL.fields.filter((f) => f.path !== 'stage' && f.path !== 'targetKind')
  const dealSection = <ProjectDealSection key={`deal-${plan.id}`} slug={slug} planId={plan.id} readOnly={readOnly} onSaved={() => onSaved?.(plan.id, plan.stage)} />

  // THE DEAL SHAPE (owner 2026-12-02: "clarify and minimize the options"). A deal leads with its own
  // workspace (stage, money, the message box), and its days, collaborators, saved links and comments wait
  // under one fold. Every other project keeps these blocks where they always were.
  const isDeal = shape === 'deal'
  const goesLive = !client && plan.targetKind === 'event'
  // Only an event that holds a Pencil or is in Production is on its way to a published page (build brief 2026-12-15).
  const publishes = goesLive && ((values.stage || plan.stage) === 'pencil' || (values.stage || plan.stage) === 'production')
  const scheduleEl = (
    <ProjectScheduleFields key={`schedule-${plan.id}`} slug={slug} planId={plan.id} startOn={plan.startOn ?? null} dueOn={plan.dueOn ?? null} status={plan.status} readOnly={readOnly} onSaved={() => onSaved?.(plan.id, plan.stage)} />
  )
  const collaboratorsEl = (
    <>
      {/* Who is working this project, beside its owner (SCAN-1411). Keyed by the project so it reloads. */}
      <PlanCollaborators key={plan.id} slug={slug} planId={plan.id} readOnly={readOnly} />
    </>
  )
  const repeatsEl = (
    <>
      {PLAN_RAIL.repeats.filter((def) => !isDeal || def.arrayPath === 'links').map((def) => (
        <div key={def.arrayPath} className="space-y-2">
          <RailManifestRepeat
            def={def}
            rows={rows[def.arrayPath] ?? []}
            onChange={(next) => setRows((cur) => ({ ...cur, [def.arrayPath]: next }))}
            max={REPEAT_CAP[def.arrayPath]}
            disabled={pending || readOnly}
          />
          {REPEAT_NOTE[def.arrayPath] && <p className="text-meta text-muted">{REPEAT_NOTE[def.arrayPath]}</p>}
        </div>
      ))}
    </>
  )
  const commentsEl = (
    <div className="grid gap-1" data-plan-comments>
      <p className={labelClasses}>Comments</p>
      <PlanCommentThread
        slug={slug}
        planId={plan.id}
        taskId={null}
        comments={comments}
        onChanged={() => refreshComments(plan.id)}
        people={assignees}
        placeholder={sharedFrom ? `A word for ${sharedFrom} and your team. Type @ to tag someone.` : 'A word for everyone on this project. Type @ to tag someone.'}
      />
    </div>
  )

  const readinessLabel = readOnly
    ? 'Held by the host Space'
    : readinessFailed
    ? 'Could not be checked'
    : gaps === null
      ? 'Checking'
      : gaps.length === 0
        ? 'Ready for the next step'
        : `${gaps.length} ${gaps.length === 1 ? 'item' : 'items'} still needed`

  // HAND IT OVER (LIVE-544). The row shows the new name at once and puts the old one back if the
  // server refused, so the picker never claims a hand-over that did not land.
  const assignTodo = (todoId: string, profileId: string) => {
    if (!plan) return
    setError(null)
    const was = todos.find((t) => t.id === todoId)?.assigneeProfileId ?? null
    setTodos((cur) => cur.map((t) => (t.id === todoId ? { ...t, assigneeProfileId: profileId || null } : t)))
    start(async () => {
      const res = await assignPlanTodo(slug, todoId, profileId || null)
      if (isError(res)) {
        setError(res.error)
        setTodos((cur) => cur.map((t) => (t.id === todoId ? { ...t, assigneeProfileId: was } : t)))
      } else await refreshActivity(plan.id)
    })
  }
  const toggleTodo = (todoId: string, done: boolean) => {
    if (!plan) return
    setError(null)
    setTodos((cur) => cur.map((t) => (t.id === todoId ? { ...t, status: done ? 'done' : 'open' } : t)))
    start(async () => {
      const res = await setPlanTodoDone(slug, plan.id, todoId, done)
      if (isError(res)) setError(res.error)
      await refresh(plan.id)
    })
  }

  const archive = () => {
    if (!plan) return
    setError(null)
    setNotice(null)
    const was = plan.status ?? 'active'
    start(async () => {
      const res = await archiveSpacePlan(slug, plan.id)
      if (isError(res)) setError(res.error)
      else {
        setUndoArchive({ planId: plan.id, status: was === 'deferred' ? 'active' : was })
        setNotice('Archived. It is off every list, and its penciled dates are gone.')
      }
    })
  }
  const takeArchiveBack = () => {
    if (!undoArchive) return
    const { planId, status } = undoArchive
    setError(null)
    start(async () => {
      const res = await setProjectStatus(slug, planId, status)
      if (isError(res)) setError(res.error)
      else {
        setUndoArchive(null)
        setNotice('Back on your lists.')
        onSaved?.(planId, plan.stage)
      }
    })
  }
  // People and sharing sits under More: the menu row unfolds it and brings it into view.
  const openSharing = () => {
    setShareOpen(true)
    setTimeout(() => document.querySelector('[data-plan-shares]')?.scrollIntoView?.({ block: 'center' }), 0)
  }
  const askVera = () =>
    start(async () => {
      setProposal(await veraPlanProposal(slug, plan.id))
    })

  async function remove() {
    if (!plan) return
    const asked = await askDeleteProject(hasDeal)
    if (!asked) return
    setError(null)
    start(async () => {
      const res = await deleteSpacePlan(slug, plan.id, asked.withDeal)
      if (isError(res)) setError(res.error)
      else {
        onArchived?.(plan.id)
        onClose()
      }
    })
  }

  return (
    // ONE PLAN, ONE SIDE DRAWER (owner 2026-12-01: "this view is trash and only scrolls this far"). The
    // Plan opens as a full-height drawer on the right, full width on a phone: the title stays pinned at
    // the top, the body scrolls on its own all the way down, and Save sits pinned at the bottom, so no
    // part of a long Plan is ever out of reach behind the page's own scroll.
    <PlanCardShell inline={inline} open={open} onClose={close}>
      <form onSubmit={(e: FormEvent) => e.preventDefault()} className="flex min-h-0 flex-1 flex-col" data-plan-drawer>
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-meta font-semibold uppercase tracking-wide text-muted">{SPACE_PLAN_MANIFEST.label}</p>
            <h2 id="plan-drawer-title" className="break-words text-lead font-bold text-text">{plan.title}</h2>
            <p className="text-meta text-muted">{shape === 'event' ? planSubtitle(planTargetDef(plan.targetKind).label, values.stage || plan.stage) : planTargetDef(plan.targetKind).label}</p>
            {readOnly && (
              <p className="text-meta text-muted" data-plan-shared-from>
                {sharedFrom ? `Shared with you by ${sharedFrom}. ` : 'Shared with you. '}The host keeps the controls; ask them for a change.
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!readOnly && (
              <PlanActionsMenu
                trigger={(menu) => (
                  <Button type="button" variant="secondary" size="sm" disabled={pending} {...menu}>
                    Actions
                  </Button>
                )}
                items={[
                  // Waits out its round trip and says what it made (LIVE-467): the menu is off while pending.
                  {
                    key: 'again',
                    run: () => {
                      setError(null)
                      setNotice(null)
                      start(async () => {
                        const res = await runPlanAgain(slug, plan.id)
                        if (isError(res)) setError(res.error)
                        else setNotice(`New project started: "${res.data.title}". Find it on Projects under Pencil.`)
                      })
                    },
                    label: 'Run it again',
                  },
                  { key: 'vera', label: 'Ask Vera', run: askVera },
                  { key: 'share', label: 'People and sharing', run: openSharing },
                  { key: 'archive', label: 'Archive', run: archive },
                  { key: 'delete', label: 'Delete forever', run: remove, danger: true },
                ]}
              />
            )}
            <Button type="button" variant="ghost" size="sm" onClick={close} disabled={pending} aria-label="Close this project">
              Close
            </Button>
          </div>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4" data-plan-drawer-body>
        <div className="space-y-3" data-plan-production-summary>
          <dl className="grid grid-cols-2 gap-3 rounded-control border border-border bg-surface-elevated p-3 text-body-sm">
            {shape === 'event' && <div><dt className="text-meta text-muted">Stage</dt><dd className="font-semibold text-text">{planStageLabel(values.stage || plan.stage)}</dd></div>}
            <div><dt className="text-meta text-muted">Owner</dt><dd className="font-semibold text-text">{!assigneesReady && plan.ownerProfileId ? <span className="text-muted" data-plan-owner-loading>Loading</span> : readOnly ? ownerName(plan.ownerProfileId, assignees) : <PlanOwnerField key={plan.id} slug={slug} planId={plan.id} ownerProfileId={plan.ownerProfileId ?? null} people={assignees} onSaved={() => onSaved?.(plan.id, plan.stage)} />}</dd></div>
            {/* THE CATEGORY (owner 2026-12-02: "I need to be able to categorize each project"): To Do, Events or Deals. */}
            <div><dt className="text-meta text-muted">Category</dt><dd className="font-semibold text-text">{readOnly ? (PROJECT_CATEGORIES.find((c) => c.key === projectCategory(plan.targetKind))?.label ?? 'To Do') : <PlanCategoryField key={`category-${plan.id}-${plan.targetKind}`} slug={slug} planId={plan.id} targetKind={plan.targetKind} onSaved={(targetKind) => { setValues((v) => ({ ...v, targetKind })); onSaved?.(plan.id, plan.stage) }} />}</dd></div>
            {shape === 'event' && <div className="col-span-2"><dt className="text-meta text-muted">Readiness</dt><dd className="font-semibold text-text" data-plan-readiness={readinessFailed ? 'failed' : gaps === null ? 'checking' : 'known'}>{readinessLabel}</dd></div>}
            {shape === 'event' && <div className="col-span-2"><dt className="text-meta text-muted">Next action</dt><dd className="font-semibold text-text">{readOnly ? 'Talk to the host' : href ? 'Open the production Studio' : gaps?.[0] ?? 'Keep the Plan current'}</dd></div>}
          </dl>
          {shape === 'deal' && dealFacts && <DealFactsPanel facts={dealFacts} />}
          {/* The project's days and the owner's status, with the automatic Overdue flag (SCAN-1417). */}
          {!isDeal && scheduleEl}
          {shape === 'event' && readinessFailed && (
            <p className="text-body-sm text-muted">Readiness could not be checked. Close the project and open it again.</p>
          )}
          {/* "BEFORE THIS CAN GO LIVE" IS AN EVENT'S SENTENCE (owner 2026-12-15, a team onboarding project
              read "Still needed before this can go live"). Only an event goes live; any other project
              says "Still to do", and says nothing when all that is left is the to-dos listed below. */}
          {!isDeal && shape !== 'simple' && gaps && gaps.length > 0 && (publishes || !gaps.every(isOpenTodoGap)) && (
            <div className="rounded-control bg-info-bg px-3 py-2 text-body-sm text-info" data-plan-gaps={publishes ? 'live' : 'todo'}>
              <p className="font-medium">{publishes ? 'Before this event can publish' : 'Still to do'}</p>
              <ul className="mt-1 list-disc pl-5">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
            </div>
          )}
          {deepSettingsHref && <Link href={deepSettingsHref} className="inline-flex text-body-sm font-semibold text-primary-strong hover:underline">Open deep settings</Link>}
        </div>
        {/* Every link the project holds, one tap away: saved links and anything in the notes (owner ask 2026-12-02). */}
        <ProjectLinkChips notes={values.notes} links={(rows.links ?? []).map((row) => ({ url: row.url ?? '', label: row.label ?? '' }))} />
        {!isDeal && collaboratorsEl}
        {/* A deal's own block sits near the top on a deal; any other project keeps the offer under More (SCAN-1504). */}
        {shape === 'deal' && dealSection}
        {/* The emails with this person, as People & Messages shows them (owner 2026-12-02, the Messages tab). */}
        {shape === 'deal' && !readOnly && <DealConversation key={`talk-${plan.id}`} slug={slug} planId={plan.id} />}

        {/* ONE LINE PER TO-DO (2026-11-25). The list read as a wall: a full-width picker and a
            Notes button under every row, done and open mixed in the order they were added. Now
            each to-do is one line (box, title, due day, who, notes), open ones first with the
            overdue at the top, and the done ones folded under "Done (n)". Styles: .plan-todo* in
            app/themes/frequency/admin-pages.css. */}
        {settingsOnly ? null : (
        <div className="space-y-2 plan-todos" data-plan-todos>
          <p className={labelClasses}>
            To-dos{todoOrder.open.length > 0 ? <span className="text-muted">{` · ${todoOrder.open.length} open`}</span> : null}
          </p>
          {todoOrder.open.length > 0 && <ul className="plan-todo-groups">{todoGroups(openGroups)}</ul>}
          {todoOrder.done.length > 0 && (
            <details className="plan-todo-done" data-plan-todos-done>
              <summary>{`Done (${todoOrder.done.length})`}</summary>
              <ul className="plan-todo-groups">{todoGroups(doneGroups)}</ul>
            </details>
          )}
          {!readOnly && (<>
          <div className="flex gap-2">
            <Input
              aria-label="New to-do"
              value={todoTitle}
              onChange={(e) => setTodoTitle(e.target.value)}
              onKeyDown={enterAddsTodo}
              placeholder="Add a to-do"
            />
            <Button type="button" size="sm" variant="secondary" disabled={pending || !todoTitle.trim()} onClick={addTodo}>
              Add
            </Button>
          </div>
          {/* A deal's to-dos are dated one by one; the count-from-the-date tools are an event's (owner 2026-12-02: minimize). */}
          {!isDeal && (<>
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid gap-1">
              <label htmlFor="plan-todo-offset" className={labelClasses}>
                Due, counting from the date
              </label>
              <Input
                id="plan-todo-offset"
                type="number"
                min={0}
                max={400}
                inputMode="numeric"
                className="w-24"
                value={todoOffsetDays}
                onChange={(e) => setTodoOffsetDays(e.target.value)}
                onKeyDown={enterAddsTodo}
                placeholder="Days"
              />
            </div>
            <Select
              aria-label="Before or after the date"
              className="w-32"
              value={todoOffsetDir}
              options={[
                { value: 'before', label: 'days before' },
                { value: 'after', label: 'days after' },
              ]}
              onChange={(e) => setTodoOffsetDir(e.target.value === 'after' ? 'after' : 'before')}
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await reanchorPlanTodos(slug, plan.id)
                  if (isError(res)) setError(res.error)
                  await refresh(plan.id)
                })
              }
            >
              Move to-dos to the date
            </Button>
          </div>
          <p className="text-meta text-muted">
            Leave the days blank for a to-do that stays where you put it. Anything with a count moves
            when the date moves.
          </p>
          </>)}
          </>)}
        </div>
        )}

        {/* THE MANIFEST FORM (PROG-CAL2). Field order, labels, kinds and option lists are
            SPACE_PLAN_MANIFEST's; the ids keep the `plan-` prefix the e2e spec and the workspace
            render test point at. Stage sits beside "Production opens" because both are short kinds
            and RailManifestFields pairs consecutive short fields, not because this file says so. */}
        {railFields.length > 0 && (
          <div className="space-y-3">
            {SPACE_PLAN_MANIFEST.sections?.[0] && (
              <p className={labelClasses}>{SPACE_PLAN_MANIFEST.sections[0].title}</p>
            )}
            <RailManifestFields
              idPrefix="plan-"
              fields={railFields}
              values={values}
              onChange={(path, next) => setValues((v) => ({ ...v, [path]: next }))}
              disabled={pending || readOnly}
            />
            {/* THE CLIENT STAGES (SCAN-1405): a client Plan moves between its own four stages here,
                in place of the event steps and the "Production opens" picker. */}
            {client && !isDeal && (
              <div className="grid gap-1">
                <label htmlFor="plan-client-stage" className={labelClasses}>
                  Stage
                </label>
                <Select
                  id="plan-client-stage"
                  data-plan-client-stage
                  value={values.stage || CLIENT_STAGE_START}
                  options={CLIENT_STAGES.map((s) => ({ value: s.key, label: s.label }))}
                  disabled={pending || readOnly}
                  onChange={(e) => setValues((v) => ({ ...v, stage: e.target.value }))}
                />
                <p className="text-meta text-muted">{CLIENT_STAGES.find((s) => s.key === (values.stage || CLIENT_STAGE_START))?.hint}</p>
              </div>
            )}
          </div>
        )}
        {/* EVERY REPEAT THE PLAN DECLARES (PROG-CAL2, PROG-CAL14). The group's heading, its rows'
            fields and its controls are the manifest's; what this file says is only the server cap
            and the one line naming what the parser will drop, because the repeat has no per-row
            error channel yet. A group added to the manifest and written by the action appears
            here with nothing to change. */}
        {!isDeal && repeatsEl}

        {/* THE THREAD (PROG-CAL7 Together, LIVE-542). Both teams talk about the Plan here, and the
            guest reads and writes it from the read-only drawer too: it is the one door a guest has
            from the day the share is accepted. A written comment is a record (no update policy);
            the author may take their own back and the thread says so in place. */}
        {!isDeal && !settingsOnly && commentsEl}
        {/* A DEAL KEEPS ITS EXTRAS ONE FOLD DOWN (owner 2026-12-02: "clarify and minimize the options"): the
            days and status, who else works it, its saved links and the team's comments. */}
        {isDeal && (
          <details className="rounded-control border border-border px-3 py-2" data-plan-deal-details>
            <summary className="cursor-pointer text-body-sm font-semibold text-text">Details, links and comments</summary>
            <div className="mt-3 space-y-4">
              {scheduleEl}
              {collaboratorsEl}
              {repeatsEl}
              {settingsOnly ? null : commentsEl}
            </div>
          </details>
        )}

        {/* DATES ARE AN EVENT'S BUSINESS (SCAN-1504): the Pencil's dates, Find a time and the calendar link show on
            a project that lands on a date, and nowhere else. */}
        {/* THE PENCIL AND THE SPACES (SCAN-1404). What the calendar's Details pane used to show beside
            this drawer: when the Pencil ends, its candidate dates with "Pick this", and the Spaces on
            the Plan. They live here now, so a Plan is worked in one place. */}
        {shape === 'event' && (plan.stage === 'pencil' || heldDates.length > 1) && (
          <section aria-label="Pencil dates" className="space-y-2" data-plan-pencil>
            <p className={labelClasses}>Pencil dates</p>
            {pencilEnds ? (
              <p className="text-body-sm text-muted" data-plan-pencil-ends>{pencilEndsLine(pencilEnds, todayDayKey())}</p>
            ) : null}
            {plan.stage === 'pencil' && !readOnly && (
              <div className="grid gap-1">
                <label htmlFor="plan-pencil-ends" className={labelClasses}>
                  Lapses on
                </label>
                <Input
                  id="plan-pencil-ends"
                  type="date"
                  value={pencilEnds}
                  disabled={pending}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault()
                  }}
                  onChange={(e) => {
                    const day = e.target.value
                    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return
                    setPencilEnds(day)
                    setError(null)
                    start(async () => {
                      const res = await setPlanHold(slug, plan.id, day || null)
                      if (isError(res)) setError(res.error)
                      else {
                        setNotice(day ? `The Pencil now ends ${shortDateLabel(day)}.` : 'The Pencil has no end date now.')
                        onSaved?.(plan.id, plan.stage)
                      }
                    })
                  }}
                />
              </div>
            )}
            {heldDates.length > 1 && (
              <ul className="space-y-1 text-body-sm text-text" aria-label="Held dates" data-plan-held-dates>
                {heldDates.map((d) => (
                  <li key={d.entryId} className="flex items-center justify-between gap-2 rounded-control border border-border px-3 py-2">
                    <span>
                      <span className="font-semibold">Option {d.option}</span>
                      <span className="text-muted"> · {shortDateLabel(d.date)}</span>
                    </span>
                    {!readOnly && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => {
                          setError(null)
                          start(async () => {
                            const res = await pickPencilDate(slug, d.entryId)
                            if (isError(res)) setError(res.error)
                            else {
                              setNotice(`Kept Option ${d.option}, ${shortDateLabel(d.date)}. The other dates are removed.`)
                              onSaved?.(plan.id, plan.stage)
                            }
                          })
                        }}
                      >
                        Keep this date
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {(readOnly || shares.some((sh) => isActiveShare(sh.status))) && (
          <section aria-label="Spaces" className="space-y-1" data-plan-spaces>
            <p className={labelClasses}>Spaces</p>
            <ul className="space-y-1 text-body-sm text-text">
              {readOnly ? (
                <>
                  <li className="flex justify-between gap-2"><span>{sharedFrom ?? 'The host Space'}</span><span className="text-muted">Host</span></li>
                  <li className="flex justify-between gap-2"><span>Your Space</span><span className="text-muted">Co-host</span></li>
                </>
              ) : (
                <>
                  <li className="flex justify-between gap-2"><span>Your Space</span><span className="text-muted">Host</span></li>
                  {shares.filter((sh) => isActiveShare(sh.status)).map((sh) => (
                    <li key={sh.id} className="flex justify-between gap-2" data-plan-space={sh.status}>
                      <span>{sh.guestName ?? 'A Space that left'}</span>
                      <span className="text-muted">{sh.status === 'accepted' ? 'Co-host' : 'Invited'}</span>
                    </li>
                  ))}
                </>
              )}
            </ul>
          </section>
        )}

        {!readOnly && (<>
        {shape === 'event' && (<>
        {/* FIND A TIME (LIVE-2531): the team answers each candidate date and the best shows first. */}
        <FindATimePanel slug={slug} planId={plan.id} />

        {/* THE REPAIR DOOR (PROG-CAL3). `plan_id` was create-only: `updateEvent` never touched it and
            nothing could put an event back on its Plan, so one wrong link could only be fixed in
            SQL. An event that is already on another Plan is offered too, labelled, because moving
            one is the same repair. */}
        <div className="grid gap-1">
          <label htmlFor="plan-link-event" className={labelClasses}>
            Link an event already on the calendar
          </label>
          <div className="flex gap-2">
            <Select
              id="plan-link-event"
              value={linkEventId}
              options={[
                { value: '', label: 'Pick an event' },
                ...linkableEvents.map((ev) => ({
                  value: ev.id,
                  label:
                    ev.planId && ev.planId !== plan.id
                      ? `${ev.whenLabel} · ${ev.title} (on another Plan)`
                      : `${ev.whenLabel} · ${ev.title}`,
                })),
              ]}
              onChange={(e) => setLinkEventId(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={pending || !linkEventId}
              onClick={() =>
                start(async () => {
                  const res = await attachEventToPlan(slug, plan.id, linkEventId)
                  if (isError(res)) setError(res.error)
                  else {
                    setLinkEventId('')
                    await refreshReadiness(plan.id)
                  }
                })
              }
            >
              Link it
            </Button>
          </div>
        </div>
        </>)}

        <div className="flex flex-wrap gap-2">
          {href && (
            <Button asChild size="sm">
              <Link href={href}>Make it a Production</Link>
            </Button>
          )}
        </div>

        {settingsExtra}

        {/* MORE (SCAN-1504): what a project needs once in a while waits behind one fold. */}
        <details className="rounded-control border border-border px-3 py-2" data-plan-more open={shareOpen || proposal !== null || undefined}>
          <summary className="cursor-pointer text-body-sm font-semibold text-text">More</summary>
          <div className="mt-3 space-y-3">
        {proposal && (
          <div className="rounded-control border border-border px-3 py-2 text-body-sm">
            <p className="font-medium">Proposal. Nothing here is published.</p>
            <ul className="mt-1 list-disc pl-5">
              {proposal.checklist.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            {proposal.suggestedDayKeys.length > 0 && (
              <p className="mt-2 text-muted">Dates to try: {proposal.suggestedDayKeys.map((d) => shortDateLabel(d)).join(' · ')}</p>
            )}
            {proposal.recap && <p className="mt-2">{proposal.recap}</p>}
            <Button
              type="button"
              size="sm"
              className="mt-2"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await acceptVeraChecklist(slug, plan.id, proposal.checklist)
                  if (isError(res)) setError(res.error)
                  setProposal(null)
                  await refresh(plan.id)
                })
              }
            >
              Add these to-dos
            </Button>
          </div>
        )}

        {/* THE HANDSHAKE (PROG-CAL7, LIVE-541). The picker is the host's accepted collaborators by
            name, never a text field for an id; a share lands pending and the guest answers it from
            their own calendar. The list below says where each share stands, and an active one can
            be taken back. */}
        {!shareOpen && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setShareOpen(true)} data-plan-share-open>
            {shares.some((s) => isActiveShare(s.status)) ? `Share this project · ${shares.filter((s) => isActiveShare(s.status)).length}` : 'Share this project'}
          </Button>
        )}
        <div className="grid gap-1" data-plan-shares hidden={!shareOpen}>
          <label htmlFor="plan-share" className={labelClasses}>
            Share with a co-host Space
          </label>
          {shareChoices.length === 0 ? (
            <p className="text-meta text-muted">
              {shares.some((s) => isActiveShare(s.status))
                ? 'Every Space you collaborate with already has this project.'
                : 'No Spaces to pick from yet. Collaborations are made on the Collaborators page; once one is accepted, that Space shows up here.'}
            </p>
          ) : (
            <div className="flex gap-2">
              <Select
                id="plan-share"
                value={guestSpaceId}
                emptyLabel="Pick a Space"
                options={shareChoices}
                onChange={(e) => setGuestSpaceId(e.target.value)}
                onKeyDown={enterDoesNothing}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={pending || !guestSpaceId}
                onClick={() => {
                  setError(null)
                  setNotice(null)
                  start(async () => {
                    const res = await sharePlanWithSpace(slug, plan.id, guestSpaceId)
                    if (isError(res)) setError(res.error)
                    else {
                      setGuestSpaceId('')
                      setNotice('Shared. That Space can say yes from their own calendar.')
                      await refreshShares(plan.id)
                    }
                  })
                }}
              >
                Share
              </Button>
            </div>
          )}
          {shares.length > 0 && (
            <ul className="space-y-1 text-body-sm text-text" data-plan-share-list>
              {shares.map((share) => (
                <li key={share.id} className="flex items-center justify-between gap-2" data-plan-share={share.status}>
                  <span>
                    {share.guestName ?? 'A Space that left'}
                    <span className="text-muted"> {`· ${shareStateWords(share.status)}`}</span>
                  </span>
                  {isActiveShare(share.status) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => {
                        setError(null)
                        setNotice(null)
                        start(async () => {
                          const res = await revokePlanShare(slug, share.id)
                          if (isError(res)) setError(res.error)
                          else {
                            setNotice('Taken back. That Space no longer sees this project.')
                            await refreshShares(plan.id)
                          }
                        })
                      }}
                    >
                      Take back
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        {shape !== 'deal' && dealSection}
          </div>
        </details>
        </>)}

        {/* THE RECORD (PROG-CAL7 Together, LIVE-543). What anyone on either side did to the Plan,
            written by the door that did it, newest first. Read only by design: the record is a
            fact about what happened, never a sentence to edit. */}
        <details className="grid gap-1" data-plan-history>
          <summary className="cursor-pointer text-body-sm font-semibold text-text">History</summary>
        {activity.length === 0 && <p className="text-body-sm text-muted">Nothing has happened to this project yet.</p>}
        {activity.length > 0 && (
          <div className="grid gap-1" data-plan-activity>
            <p className={labelClasses}>Activity</p>
            <ul className="space-y-1 text-body-sm text-text">
              {activity.map((a) => (
                <li key={a.id} data-plan-activity-row={a.kind}>
                  <span className="text-muted">{`${actorWords(a)} · ${shortDateLabel(a.createdAt)} · `}</span>
                  {a.summary}
                </li>
              ))}
            </ul>
          </div>
        )}
        </details>

        </div>

        <footer className="space-y-2 border-t border-border bg-surface px-5 py-3">
        {notice && (
          <p role="status" className="flex flex-wrap items-center gap-2 text-body-sm text-text" data-plan-notice>
            <span>{notice}</span>
            {undoArchive && (
              <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={takeArchiveBack} data-plan-archive-undo>
                Undo
              </Button>
            )}
          </p>
        )}
        {error && (
          <p role="alert" className="text-body-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-meta text-muted" aria-live="polite" data-plan-save-state={saveState}>
            {readOnly ? '' : saveState === 'saving' ? 'Saving' : dirty ? 'Saving in a moment' : saveState === 'saved' ? 'Saved' : 'Changes save as you make them'}
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={close} disabled={pending}>
            Close
          </Button>
        </div>
        </footer>
      </form>
    </PlanCardShell>
  )
}

/** How long the fields wait after the last change before they save. */
const SAVE_PAUSE_MS = 900

/** What a save would send, as one string: the fields differ from the saved ones when this does. */
function draftKey(values: Record<string, string>, rows: Record<string, RepeatRow[]>): string {
  return JSON.stringify([values.title ?? '', values.notes ?? '', values.stage ?? '', values.targetKind ?? '', rows.links ?? [], rows.files ?? []])
}

interface PlanAction {
  key: string
  label: string
  run: () => void
  danger?: boolean
}

/** THE ONE ACTIONS MENU (build brief 2026-12-15): what a project needs once in a while, behind one
 *  button in the header. Escape or a click outside closes it; picking a row closes it and runs it. */
function PlanActionsMenu({
  items,
  trigger,
}: {
  items: readonly PlanAction[]
  trigger: (menu: { onClick: () => void; 'aria-haspopup': 'menu'; 'aria-expanded': boolean; 'aria-controls': string | undefined }) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuId = useId()
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative" data-plan-actions>
      {trigger({ onClick: () => setOpen((v) => !v), 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? menuId : undefined })}
      {open ? (
        <ul id={menuId} role="menu" aria-label="Project actions" className="absolute right-0 top-full z-50 mt-1 flex w-max min-w-44 flex-col rounded-card border border-border bg-surface p-1 shadow-pop">
          {items.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitem"
                data-plan-action={item.key}
                className={`block w-full rounded-control-nested px-3 py-2 text-left text-body-sm font-semibold hover:bg-surface-elevated ${item.danger ? 'text-danger' : 'text-text'}`}
                onClick={() => {
                  setOpen(false)
                  item.run()
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/** The side drawer, or the same card in place on the page (the Messages view). */
function PlanCardShell({ inline, open, onClose, children }: { inline: boolean; open: boolean; onClose: () => void; children: ReactNode }) {
  if (inline) {
    return open ? (
      <section aria-labelledby="plan-drawer-title" className="flex min-h-[60vh] flex-col overflow-hidden rounded-card border border-border bg-surface lg:h-[calc(100dvh-13rem)] lg:min-h-0" data-plan-card-inline>
        {children}
      </section>
    ) : null
  }
  return (
    // DRAG TO RESIZE (owner 2026-12-02: "make the drawer draggable to make larger / smaller"): the left edge
    // pulls it wider or narrower, and the width is remembered; a phone keeps it full screen.
    <Dialog open={open} onClose={onClose} align="drawer" ariaLabelledBy="plan-drawer-title" className="relative flex w-full max-w-xl flex-col bg-surface shadow-pop sm:max-w-[var(--drawer-w,36rem)]">
      <DrawerResizeHandle storageKey="fq-project-drawer-width" label="Resize this project" />
      {children}
    </Dialog>
  )
}

/** The manifest fields' current values, from the Plan. Null columns read as empty. */
function planValues(plan: SpacePlan | null): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of PLAN_RAIL.fields) {
    const v = plan ? (plan as unknown as Record<string, unknown>)[f.path] : null
    out[f.path] = typeof v === 'string' ? v : v == null ? '' : String(v)
  }
  // A client Plan's stage field holds its client stage (SCAN-1405), not the event step it reads as.
  if (plan && isClientPlan(plan)) out.stage = plan.clientStage ?? CLIENT_STAGE_START
  return out
}

/** The SERVER's cap per repeat group, so Add stops where the parser stops. A row typed past the
 *  cap would be dropped on save with nothing said, which is what `max` exists to prevent. */
const REPEAT_CAP: Record<string, number | undefined> = {
  links: PLAN_MAX_LINKS,
  files: PLAN_MAX_FILES,
}

/** What each repeat's parser silently drops, said out loud under the group. */
const REPEAT_NOTE: Record<string, string | undefined> = {
  links: 'Web addresses starting with http:// or https://.',
  files: 'Pictures you have already put in the Loom. Upload one in the picker and it shows up here.',
}

/** The Plan's repeat collections as the controls' rows, keyed by the manifest's own paths. An
 *  image is carried as the reference transport its control reads (lib/library/asset-ref.ts), so
 *  the id survives the round trip instead of the drawer keeping a url the Loom cannot trace. */
function planRepeatRows(plan: SpacePlan | null): Record<string, RepeatRow[]> {
  return {
    links: (plan?.links ?? []).map((l) => ({ url: l.url, label: l.label })),
    files: (plan?.files ?? []).map((f) => ({ [REPEAT_ITEM_SELF]: assetRefToField(f) })),
  }
}

/** "DT" for "Daniel Tyack (Frequency)": the name without its Space, first and last word. */
/** One candidate date of a Pencil: its entry, its letter and its day (yyyy-mm-dd). */
export interface PlanHeldDate {
  entryId: string
  option: string
  date: string
}

/** "The Pencil ends Tue, Dec 8 · 9 days left", or that it ended. NAMING: a Pencil ends; it is never a hold. */
export function pencilEndsLine(day: string, today: string): string {
  const ms = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)
  const left = Math.round(ms / 86_400_000)
  if (left < 0) return `The Pencil ended ${shortDateLabel(day)}. Pick a date or let it go.`
  if (left === 0) return `The Pencil ends today, ${shortDateLabel(day)}.`
  return `The Pencil ends ${shortDateLabel(day)} · ${left === 1 ? '1 day left' : `${left} days left`}`
}

/** The readiness line that only counts open to-dos ("3 open to-dos"), which the list below already shows. */
function isOpenTodoGap(gap: string): boolean {
  return /^\d+ open to-dos?$/.test(gap)
}

function initialsOf(label: string): string {
  const words = label.replace(/\s*\(.*\)\s*$/, '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = words[0][0] ?? ''
  const last = words.length > 1 ? (words[words.length - 1][0] ?? '') : ''
  return (first + last).toUpperCase()
}

/** The line under the title: a Plan says "Plan" until it reaches Production (SCAN-1342). */
function planSubtitle(targetLabel: string, stage: string): string {
  return stage === 'production' ? `${targetLabel} in production` : `${targetLabel} Plan`
}

/** The owner by name, from the people the to-dos can go to. */
function ownerName(ownerProfileId: string | null | undefined, people: readonly AssigneeChoice[]): string {
  if (!ownerProfileId) return 'Unassigned'
  return people.find((p) => p.value === ownerProfileId)?.label ?? 'A teammate'
}
