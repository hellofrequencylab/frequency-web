'use client'

// THE REBUILT FOCUS VIEW (JRN-037; Claude Design "Frequency Journeys", FocusDesktop + FocusPhone + StepBar,
// PlaceBar, WhatsLeft, Outline parts). One step at a time inside the member shell: the header and both rails
// stay, folded quiet (lib/layout/page-chrome.ts journeyRailPlan). Three bands: the PlaceBar (the way back to
// Course and what's left), the step (the only part that scrolls), and the StepBar (Back, Up next and the one
// action, which never moves and never covers the work).
//
// Same spot, two taps: Mark complete turns into Next step, with Undo and "Was this clear?" in between, after
// the work. Progress is one line saying what's left this week (lib/journeys/whats-left.ts, the count Library
// and Course read too). A week that has not opened shows its date and what is coming; there are no locks.
// Served to staff, and to members once JOURNEY_V3 is on (lib/journeys/v3.ts); the old LearnPlayer is the
// switch-off branch.

import { useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import { useMindless } from '@/components/on-air/mindless'
import { PracticeCard, usePracticeTimer, type FocusPracticeMeta } from '@/components/journey/v3/focus/step-practice'
import { MilestoneView, type FocusMilestone } from '@/components/journey/v3/focus/milestone'
import { StepsDone } from '@/components/journey/v3/steps-done'
import { completeJourneyLessonAction, uncompleteJourneyLessonAction } from '@/app/(main)/journeys/[slug]/learn/actions'
import { reportUnclearStepAction } from '@/app/(main)/journeys/[slug]/play/task-actions'
import { logPracticeAction } from '@/app/(main)/practices/actions'
import { Input } from '@/components/ui/field'
import { Radio } from '@/components/ui/radio'
import { isError } from '@/lib/action-result'
import { formatDateWeekday } from '@/lib/format-date'
import { parseVideoEmbed } from '@/lib/video-embed'
import { cadenceUnit, phaseLockStates } from '@/lib/journeys/schedule'
import { phaseHeading, splitTitle } from '@/lib/journeys/lesson-markdown'
import { orderWaitingOn, type StepOrder } from '@/lib/journeys/step-order'
import { whatsLeft, whatsLeftLine, WHATS_LEFT_MAX_CIRCLES } from '@/lib/journeys/whats-left'
import type { JourneyTree } from '@/lib/journeys/tree'
import type { LessonContent, CheckConfig } from '@/lib/journeys/store'
import type { PartialToday } from '@/lib/practices'

interface PhaseEvent {
  slug: string
  title: string
  startsAt: string
}

export interface FocusPlayerProps {
  slug: string
  title: string
  tree: JourneyTree
  lessonsById: Record<string, LessonContent>
  /** Pre-rendered step detail (practice write-up, team task beats), keyed by lesson id. */
  detailById?: Record<string, ReactNode>
  /** Each open step's body, pre-rendered as a lesson (LessonProse), keyed by lesson id. */
  bodyById?: Record<string, ReactNode>
  phaseFocusById?: Record<string, string>
  pillarByLesson?: Record<string, string>
  practiceIdByLesson?: Record<string, string>
  usesTimerByLesson?: Record<string, boolean>
  anchorLessonId?: string | null
  phaseEventsById?: Record<string, { meetup: PhaseEvent | null; gathering: PhaseEvent | null }>
  loggedPracticeIds?: string[]
  partialByPractice?: Record<string, PartialToday>
  /** The learner's name, for the certificate. */
  memberName?: string | null
  /** 'free' (any order, the default) or 'in_order' (the host's "Steps in order", JRN-044). */
  stepOrder?: StepOrder
  /** The practice's length, cadence and pay, keyed by lesson id (the PracticeCard). */
  practiceMetaByLesson?: Record<string, FocusPracticeMeta>
  certificateEnabled?: boolean
  /** A course that certifies by review (the Community Book): where to send it in. Null for every other Journey. */
  certifyHref?: string | null
  anchorStart?: string | null
  dripIntervalDays?: number
  initialLessonId?: string | null
  /** Team onboarding steps are Tasks (their kind and icon). */
  isTeamTrack?: boolean
}

// README "Icons": the kind of step, its sprite icon, and the words in its kind line.
const KIND: Record<string, { label: string; icon: FqIconName }> = {
  lesson: { label: 'Reading', icon: 'lesson' },
  reading: { label: 'Reading', icon: 'lesson' },
  video: { label: 'Video', icon: 'camera' },
  exercise: { label: 'Exercise', icon: 'edit' },
  reflection: { label: 'Reflection', icon: 'tip' },
  check: { label: 'Knowledge check', icon: 'goal' },
  resource: { label: 'Resource', icon: 'download' },
  practice: { label: 'Practice', icon: 'breath' },
}
const TASK = { label: 'Task', icon: 'flag' as FqIconName }

const opensLine = (d: Date | null) =>
  d ? `Opens ${formatDateWeekday(d)}` : 'Opens soon'

/** "2 steps left this week" with one circle per step: the one progress line, and the door to the outline. */
function WhatsLeftButton({
  steps,
  currentId,
  line,
  short,
  onOpen,
}: {
  steps: { id: string; done: boolean }[]
  currentId: string | null
  line: string
  short: string
  onOpen: () => void
}) {
  const many = steps.length > WHATS_LEFT_MAX_CIRCLES.phone
  const tooMany = steps.length > WHATS_LEFT_MAX_CIRCLES.desktop
  return (
    <button type="button" className="jy-left" onClick={onOpen} aria-haspopup="dialog">
      {!tooMany && steps.length > 0 && (
        <span className={many ? 'dots many' : 'dots'} aria-hidden>
          {steps.map((s) => (
            <i key={s.id} className={s.done ? 'd' : s.id === currentId ? 'n' : ''} />
          ))}
        </span>
      )}
      <span className="tx">
        <span className="hidden sm:inline">{line}</span>
        <span className="sm:hidden">{short}</span>
      </span>
      <span className="sr-only">Open the outline</span>
      <FqIcon name="chevron" />
    </button>
  )
}

/** "Was this clear?" after the work. Yes thanks and sends nothing; Not quite takes one short line. */
function Clarity({ slug, itemId }: { slug: string; itemId: string }) {
  const [state, setState] = useState<'ask' | 'note' | 'thanks'>('ask')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  if (state === 'thanks') return <span className="jy-fb"><span className="q">Thanks, that helps.</span></span>
  if (state === 'note')
    return (
      <form
        className="jy-fb flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          start(async () => {
            const res = await reportUnclearStepAction(slug, itemId, note)
            if (isError(res)) setError(res.error)
            else setState('thanks')
          })
        }}
      >
        <Input
          className="jy-fbin"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={400}
          aria-label="What was unclear?"
          placeholder="What was unclear?"
          aria-invalid={error ? true : undefined}
          autoFocus
        />
        <button type="submit" className="btn txt" disabled={pending || !note.trim()}>
          {pending ? 'Sending' : 'Send'}
        </button>
        {error && <span role="alert" className="q">{error}</span>}
      </form>
    )
  return (
    <span className="jy-fb">
      <span className="q">Was this clear?</span>
      <button type="button" className="btn txt" onClick={() => setState('thanks')}>
        Yes
      </button>
      <button type="button" className="btn txt" onClick={() => setState('note')}>
        Not quite
      </button>
    </span>
  )
}

export function FocusPlayer({
  slug,
  title,
  tree,
  lessonsById,
  detailById = {},
  bodyById = {},
  phaseFocusById = {},
  pillarByLesson = {},
  practiceIdByLesson = {},
  usesTimerByLesson = {},
  anchorLessonId = null,
  phaseEventsById = {},
  loggedPracticeIds = [],
  partialByPractice = {},
  practiceMetaByLesson = {},
  stepOrder = 'free',
  memberName = null,
  certificateEnabled = false,
  certifyHref = null,
  anchorStart = null,
  dripIntervalDays = 7,
  initialLessonId = null,
  isTeamTrack = false,
}: FocusPlayerProps) {
  const router = useRouter()
  const mindless = useMindless()
  const [pending, start] = useTransition()
  const unit = cadenceUnit(dripIntervalDays)
  const order = tree.lessonOrder

  // Done marks change on the spot (the server catches up on refresh), so the circle fills at once.
  const [localDone, setLocalDone] = useState<Map<string, boolean>>(new Map())
  const [locallyLogged, setLocallyLogged] = useState<Set<string>>(new Set())
  // A refused check-off says what happened and offers the move that fixes it (README "Refused").
  const [refusal, setRefusal] = useState<{ text: string; from: 'complete' | 'log' } | null>(null)
  const [skipLog, setSkipLog] = useState(false)
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [finish, setFinish] = useState<FocusMilestone | null>(null)
  const [milestone, setMilestone] = useState<FocusMilestone | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [checked, setChecked] = useState<'right' | 'wrong' | null>(null)
  const actRef = useRef<HTMLButtonElement>(null)
  const headRef = useRef<HTMLHeadingElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const outlineRef = useRef<HTMLDivElement>(null)

  const live = useMemo<JourneyTree>(() => {
    if (localDone.size === 0) return tree
    return {
      ...tree,
      phases: tree.phases.map((p) => ({
        ...p,
        modules: p.modules.map((m) => ({
          ...m,
          lessons: m.lessons.map((l) => (localDone.has(l.id) ? { ...l, done: localDone.get(l.id)! } : l)),
        })),
      })),
    }
  }, [tree, localDone])

  const { doneOf, phaseIndexOf } = useMemo(() => {
    const doneOf = new Map<string, boolean>()
    const phaseIndexOf = new Map<string, number>()
    live.phases.forEach((p, i) =>
      p.modules.forEach((m) =>
        m.lessons.forEach((l) => {
          doneOf.set(l.id, l.done)
          phaseIndexOf.set(l.id, i)
        }),
      ),
    )
    return { doneOf, phaseIndexOf }
  }, [live])

  const locks = useMemo(() => phaseLockStates(tree.phases.length, anchorStart, dripIntervalDays), [tree.phases.length, anchorStart, dripIntervalDays])
  const lockedAt = (id: string | null) => (id ? locks[phaseIndexOf.get(id) ?? -1]?.locked ?? false : false)

  const firstOpenTodo = () => order.find((id) => !doneOf.get(id) && !lockedAt(id)) ?? null
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (initialLessonId && order.includes(initialLessonId)) return initialLessonId
    return firstOpenTodo() ?? [...order].reverse().find((id) => !lockedAt(id)) ?? order[0] ?? null
  })

  const idx = selectedId ? order.indexOf(selectedId) : -1
  const lesson = selectedId ? lessonsById[selectedId] ?? null : null
  const isDone = selectedId ? doneOf.get(selectedId) ?? false : false
  const nextId = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : null
  const prevId = idx > 0 ? order[idx - 1] : null
  const locked = lockedAt(selectedId)
  // Strict order: each step waits on the first required step still to do (never a lock icon, just words).
  const waitingOn = useMemo(() => orderWaitingOn(live, stepOrder), [live, stepOrder])
  const waitId = selectedId && !locked ? waitingOn.get(selectedId) ?? null : null
  const waitTitle = waitId ? splitTitle(lessonsById[waitId]?.title ?? live.phases.flatMap((p) => p.modules.flatMap((m) => m.lessons)).find((l) => l.id === waitId)?.title ?? '').name : null
  const phaseIndex = selectedId ? phaseIndexOf.get(selectedId) ?? 0 : 0
  const phase = live.phases[phaseIndex] ?? null
  const weekName = phase ? phaseHeading(phase.title, phaseIndex, unit) : null
  const left = whatsLeft(live, selectedId)
  // The whole Journey's count, on the outline (owner 2026-12-15: clear progress on every view).
  const requiredAll = live.phases.flatMap((p) => p.modules.flatMap((m) => m.lessons)).filter((l) => l.required)
  const stepsDoneCount = requiredAll.filter((l) => l.done).length
  const leftLine = whatsLeftLine(left, unit)
  const leftShort = whatsLeftLine(left, unit, { short: true })

  const practiceId = selectedId && !locked ? practiceIdByLesson[selectedId] : undefined
  const usesTimer = selectedId ? usesTimerByLesson[selectedId] ?? true : true
  const practiceLogged = practiceId ? loggedPracticeIds.includes(practiceId) || locallyLogged.has(practiceId) : true
  const gateOnLog = !!practiceId && !practiceLogged && !isDone
  const openTimer = usePracticeTimer(practiceId, practiceId ? partialByPractice[practiceId] ?? null : null, lesson?.warmupMessage)
  // A timer practice only logs from its timer (the server refuses a one-tap log), so its bar offers the timer.
  const timerGate = gateOnLog && usesTimer
  const timerLabel = practiceId && partialByPractice[practiceId] ? 'Continue the timer' : 'Start the timer'
  const isCheck = lesson?.type === 'check' && !!lesson.check
  const checkOpen = isCheck && !isDone && checked !== 'right'

  // After Mark complete, focus moves to Next step (README "Access"), and a new step brings focus to its title.
  const wasDone = useRef(isDone)
  useEffect(() => {
    if (isDone && !wasDone.current) actRef.current?.focus()
    wasDone.current = isDone
  }, [isDone])

  function goTo(id: string | null) {
    if (!id) return
    setSelectedId(id)
    setRefusal(null)
    setSkipLog(false)
    setPicked(null)
    setChecked(null)
    setFinish(null)
    setOutlineOpen(false)
    window.history.replaceState(null, '', `?lesson=${encodeURIComponent(id)}`)
    scrollRef.current?.scrollTo({ top: 0 })
    requestAnimationFrame(() => headRef.current?.focus())
  }

  function complete() {
    if (!selectedId || locked) return
    const id = selectedId
    start(async () => {
      const res = await completeJourneyLessonAction(slug, id)
      if (isError(res)) {
        setRefusal({ text: res.error, from: 'complete' })
        return
      }
      setRefusal(null)
      setLocalDone((m) => new Map(m).set(id, true))
      const ev = res.data.events
      const gems = res.data.granted.reduce((s, g) => s + g.gems, 0)
      const j = ev.find((e) => e.kind === 'journey_complete')
      const ph = ev.find((e) => e.kind === 'phase_complete')
      // The finish waits behind one more tap in the same spot ("Finish Week 1"), not a pop-up mid-step.
      // Which weeks are done once this step counts (the filled rings on the milestone).
      const weeksDone = live.phases.map((p) => p.modules.every((m) => m.lessons.every((l) => !l.required || l.done || l.id === id)))
      if (j) {
        setFinish({
          kind: 'journey', title, gems, unit, weekIndex: phaseIndex, weeksDone, steps: order.length,
          certificate: certificateEnabled, nextUp: [], credentialId: res.data.credentialId, certifyHref,
        })
      } else if (ph) {
        const after = tree.phases[phaseIndex + 1]
        const events = after ? phaseEventsById[after.id] : undefined
        const meet = events?.meetup ?? events?.gathering ?? null
        const opensAt = locks[phaseIndex + 1]?.unlockAt ?? null
        const nextUp = [
          ...(meet ? [{ at: new Date(meet.startsAt), title: meet.title, sub: null }] : []),
          ...(after
            ? [{
                at: opensAt && locks[phaseIndex + 1]?.locked ? opensAt : null,
                title: `${phaseHeading(after.title, phaseIndex + 1, unit).split(' · ')[0]} ${locks[phaseIndex + 1]?.locked ? 'opens soon' : 'is open'}`,
                sub: `${phaseHeading(after.title, phaseIndex + 1, unit).split(' · ').slice(1).join(' · ') || ''}`.trim() || null,
              }]
            : []),
        ]
        setFinish({
          kind: 'phase', gems, unit, weekIndex: phaseIndex, weeksDone, steps: order.length, certificate: false, nextUp,
          title: phase ? phaseHeading(phase.title, phaseIndex, unit).split(' · ')[0] : unit === 'month' ? 'This month' : 'This week',
        })
      }
      router.refresh()
    })
  }

  function logAndFinish() {
    if (!practiceId) return
    const pid = practiceId
    start(async () => {
      const res = await logPracticeAction(pid)
      if (isError(res)) {
        setRefusal({ text: res.error, from: 'log' })
        return
      }
      setLocallyLogged((s) => new Set(s).add(pid))
      complete()
    })
  }

  /** "Continued, not logged": the step is done, the practice can still be logged afterwards. */
  function logOnly() {
    if (!practiceId) return
    const pid = practiceId
    start(async () => {
      const res = await logPracticeAction(pid)
      if (isError(res)) {
        setRefusal({ text: res.error, from: 'log' })
        return
      }
      setLocallyLogged((s) => new Set(s).add(pid))
      router.refresh()
    })
  }

  function undo() {
    if (!selectedId) return
    const id = selectedId
    start(async () => {
      const res = await uncompleteJourneyLessonAction(slug, id)
      if (isError(res)) return
      setLocalDone((m) => new Map(m).set(id, false))
      setFinish(null)
      setChecked(null)
      setPicked(null)
      router.refresh()
    })
  }

  // The outline is a dialog: Escape closes it, and focus goes into it on open.
  useEffect(() => {
    if (!outlineOpen) return
    outlineRef.current?.querySelector<HTMLElement>('[aria-current], button, a')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOutlineOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [outlineOpen])

  // ── The step ─────────────────────────────────────────────────────────────
  const named = splitTitle(lesson?.title ?? '')
  const kind = isTeamTrack ? TASK : KIND[lesson?.type ?? 'lesson'] ?? KIND.lesson
  const kindWords = [
    named.kind && !isTeamTrack ? named.kind : kind.label,
    lesson?.estMinutes ? `${lesson.estMinutes} min` : null,
    lesson && !lesson.required ? 'Optional' : null,
    selectedId && selectedId === anchorLessonId ? 'Daily anchor' : null,
    selectedId ? pillarByLesson[selectedId] ?? null : null,
    lesson?.extraCredit ? `Extra credit${lesson.bonusZaps > 0 ? `, ${lesson.bonusZaps} Zaps` : ''}` : null,
  ].filter(Boolean)
  const video = lesson?.body && !locked ? parseVideoEmbed(lesson.body) : null
  const body = selectedId && !locked ? bodyById[selectedId] : null
  const detail = selectedId && !locked ? detailById[selectedId] : null
  const nextLesson = nextId ? lessonsById[nextId] : null

  // The week the member is in, for "Back to this week" from a step that has not opened.
  const backToWeek = firstOpenTodo() ?? order.find((id) => !lockedAt(id)) ?? null

  function step(): ReactNode {
    if (!lesson) return <p className="t2">This Journey has no steps yet.</p>
    if (locked) {
      const at = locks[phaseIndex]?.unlockAt ?? null
      return (
        <article className="jy-step">
          <header>
            <span className="jy-kind">
              <FqIcon name="clock" />
              {weekName}
            </span>
            <h1 className="h1" ref={headRef} tabIndex={-1}>
              {opensLine(at)}
            </h1>
          </header>
          <div className="jy-note big">
            <span className="grow">
              <span className="t1">One {unit} opens at a time, so each one gets its days.</span>
              {phase && phaseFocusById[phase.id] && <span className="t2">{phaseFocusById[phase.id]}</span>}
            </span>
          </div>
        </article>
      )
    }
    if (waitId) {
      return (
        <article className="jy-step">
          <header>
            <span className="jy-kind">{weekName}</span>
            <h1 className="h1" ref={headRef} tabIndex={-1}>
              {splitTitle(lesson.title).name}
            </h1>
          </header>
          <div className="jy-note big">
            <span className="grow">
              <span className="t1">This Journey goes in order. This step opens after “{waitTitle}”.</span>
              <span className="t2">Finish that one and this step is ready.</span>
            </span>
          </div>
        </article>
      )
    }
    return (
      <article className="jy-step">
        <header>
          <span className="jy-kind">
            <FqIcon name={kind.icon} />
            {kindWords.join(' · ')}
          </span>
          <h1 className="h1" ref={headRef} tabIndex={-1}>
            {named.name}
          </h1>
        </header>
        {video && (
          <div className="jy-video">
            {video.provider === 'file' ? (
              <video src={video.url} controls className="h-full w-full" />
            ) : (
              <iframe
                src={video.src}
                title={lesson.title}
                allowFullScreen
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />
            )}
          </div>
        )}
        {lesson.body && !video && (body ? <div className="jy-prose">{body}</div> : <div className="jy-prose whitespace-pre-wrap">{lesson.body}</div>)}
        {detail}
        {practiceId && (
          <PracticeCard
            key={practiceId}
            practiceId={practiceId}
            usesTimer={usesTimer}
            meta={selectedId ? practiceMetaByLesson[selectedId] ?? null : null}
            logged={practiceLogged}
            partial={partialByPractice[practiceId] ?? null}
            warmupMessage={lesson.warmupMessage}
            onLogged={(pid) => setLocallyLogged((s) => new Set(s).add(pid))}
            onSkip={isDone || pending ? undefined : complete}
          />
        )}
        {isCheck && lesson.check && <KnowledgeCheck config={lesson.check} picked={isDone ? lesson.check.answer : picked} result={isDone ? 'right' : checked} onPick={(i) => {
              setPicked(i)
              setChecked(null)
            }} />}
        {lesson.coachingPrompt && (
          <aside className="jy-vera">
            <span className="orb" aria-hidden />
            <p className="why grow">{lesson.coachingPrompt}</p>
          </aside>
        )}
      </article>
    )
  }

  // ── The StepBar: Back, Up next and the one action, in the same place in every state ──
  function bar(): ReactNode {
    const back = (
      <button type="button" className="btn bk" aria-label="Back one step" onClick={() => goTo(prevId)} disabled={!prevId}>
        <FqIcon name="chevron" className="rotate-180" />
        <span className="lbl">Back</span>
      </button>
    )
    const upNext = nextLesson ? (
      <div className="next">
        <span className="t2">{lockedAt(nextId) ? opensLine(locks[phaseIndex + 1]?.unlockAt ?? null) : 'Up next'}</span>
        <span className="t1">{splitTitle(nextLesson.title).name}</span>
        {nextLesson.estMinutes ? <span className="t2 tm">{nextLesson.estMinutes} min</span> : null}
      </div>
    ) : (
      <div className="next">
        <span className="t2">Last step</span>
        <span className="t1">The end of the path</span>
      </div>
    )

    if (!lesson) return null
    if (locked) {
      return (
        <div className="jy-bar solo">
          <div className="next">
            <span className="t2">{opensLine(locks[phaseIndex]?.unlockAt ?? null)}</span>
            <span className="t1">{weekName}</span>
          </div>
          <div className="act">
            <button ref={actRef} type="button" className="btn pa lg" onClick={() => goTo(backToWeek)} disabled={!backToWeek}>
              Back to this {unit}
            </button>
          </div>
        </div>
      )
    }

    if (waitId) {
      return (
        <div className="jy-bar solo">
          <div className="next">
            <span className="t2">Opens after</span>
            <span className="t1">{waitTitle}</span>
          </div>
          <div className="act">
            <button ref={actRef} type="button" className="btn pa lg" onClick={() => goTo(waitId)}>
              Go to that step
            </button>
          </div>
        </div>
      )
    }

    if (isDone) {
      const finishLabel = finish ? (finish.kind === 'journey' ? 'Finish the Journey' : `Finish ${weekName?.split(' · ')[0] ?? `this ${unit}`}`) : null
      return (
        <div className="jy-bar" data-step="done">
          {refusal && (
            <p className="msg" role="alert">
              <FqIcon name="tip" />
              <span className="grow">{refusal.text}</span>
            </p>
          )}
          {back}
          <div className="did">
            <span className="jy-did" role="status">
              <i>
                <FqIcon name="check" />
              </i>
              Done
            </span>
            <button type="button" className="btn txt" onClick={undo} disabled={pending}>
              Undo
            </button>
            {practiceId && !practiceLogged ? (
              <button type="button" className="btn txt" onClick={usesTimer ? openTimer : logOnly} disabled={pending}>
                {usesTimer ? timerLabel : 'Log it'}
              </button>
            ) : (
              selectedId && <Clarity key={selectedId} slug={slug} itemId={selectedId} />
            )}
          </div>
          <div className="act">
            {finishLabel ? (
              <button
                ref={actRef}
                type="button"
                className="btn pa lg"
                onClick={() => {
                  setMilestone(finish)
                  setFinish(null)
                }}
              >
                {finishLabel}
              </button>
            ) : nextId ? (
              <button ref={actRef} type="button" className="btn pa lg" onClick={() => goTo(nextId)}>
                Next step
                <FqIcon name="arrow" />
              </button>
            ) : (
              <Link href={`/journeys/${slug}/learn`} className="btn lg">
                Back to Course
              </Link>
            )}
          </div>
        </div>
      )
    }

    if (refusal) {
      return (
        <div className="jy-bar" data-step="refused">
          <p className="msg" role="alert">
            <FqIcon name="tip" />
            <span className="grow">{refusal.text}</span>
          </p>
          {back}
          {upNext}
          <div className="act">
            {refusal.from === 'log' && usesTimer ? (
              <button ref={actRef} type="button" className="btn pa lg" onClick={openTimer}>
                {timerLabel}
              </button>
            ) : (
              <button ref={actRef} type="button" className="btn pa lg" onClick={refusal.from === 'log' ? logAndFinish : complete} disabled={pending}>
                {pending ? 'Saving' : 'Try again'}
              </button>
            )}
          </div>
        </div>
      )
    }

    if (gateOnLog && skipLog) {
      return (
        <div className="jy-bar" data-step="unlogged">
          <p className="msg">
            <FqIcon name="tip" />
            <span className="grow">This one isn’t logged yet. Log it if you did the practice, or move on and come back to it.</span>
            <button type="button" className="btn txt" onClick={complete} disabled={pending}>
              Continue without logging
            </button>
          </p>
          {back}
          {upNext}
          <div className="act">
            {usesTimer ? (
              <button ref={actRef} type="button" className="btn pa lg" onClick={openTimer}>
                {timerLabel}
              </button>
            ) : (
              <button ref={actRef} type="button" className="btn pa lg" onClick={logAndFinish} disabled={pending}>
                {pending ? 'Saving' : 'Log it and finish'}
              </button>
            )}
          </div>
        </div>
      )
    }

    if (checkOpen && lesson.check) {
      const wrong = checked === 'wrong'
      return (
        <div className="jy-bar" data-step="question">
          {back}
          {upNext}
          <div className="act">
            <button
              ref={actRef}
              type="button"
              className="btn pa lg"
              disabled={picked === null}
              onClick={() => {
                if (wrong) {
                  setPicked(null)
                  setChecked(null)
                } else setChecked(picked === lesson.check!.answer ? 'right' : 'wrong')
              }}
            >
              {wrong ? 'Try again' : 'Check answer'}
            </button>
          </div>
        </div>
      )
    }

    if (timerGate) {
      return (
        <div className="jy-bar" data-step="practice">
          {back}
          {upNext}
          <div className="act">
            <button ref={actRef} type="button" className="btn pa lg" onClick={openTimer}>
              {timerLabel}
            </button>
          </div>
        </div>
      )
    }

    return (
      <div className="jy-bar" data-step="todo">
        {back}
        {upNext}
        <div className="act">
          <button
            ref={actRef}
            type="button"
            className="btn pa lg"
            onClick={gateOnLog ? () => setSkipLog(true) : complete}
            disabled={pending}
          >
            <FqIcon name="check" />
            <span className="tl">{pending ? 'Saving' : 'Mark complete'}</span>
          </button>
        </div>
      </div>
    )
  }

  // ── The outline: every week, module and step; this week open, the rest folded ──
  const weekQueue = (lessonIds: string[]) =>
    lessonIds.filter((id) => (usesTimerByLesson[id] ?? false) && practiceIdByLesson[id]).map((id) => practiceIdByLesson[id])
  const queue = phase ? weekQueue(phase.modules.flatMap((m) => m.lessons.map((l) => l.id))) : []

  return (
    <div className="jy-root jy-focusview">
      {milestone ? (
        <div className="jy-focus">
          <MilestoneView
            milestone={milestone}
            memberName={memberName}
            courseHref={`/journeys/${slug}/learn`}
            libraryHref="/journeys/library"
            nextStep={nextId && !lockedAt(nextId) && !waitingOn.has(nextId) ? () => {
              setMilestone(null)
              goTo(nextId)
            } : null}
          />
        </div>
      ) : (
      <div className="jy-focus">
        <div className="jy-place">
          <Link className="back" href={`/journeys/${slug}/learn`}>
            <FqIcon name="arrow" />
            Course
          </Link>
          <span className="where grow">{[title, weekName].filter(Boolean).join(' · ')}</span>
          <WhatsLeftButton steps={left.steps} currentId={left.steps.some((x) => x.id === selectedId) ? selectedId : left.currentId} line={leftLine} short={leftShort} onOpen={() => setOutlineOpen(true)} />
        </div>
        <div className="jy-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label="Step">
          {step()}
        </div>
        {bar()}
        <p className="sr-only" aria-live="polite">
          {isDone ? `Done. ${leftLine}.` : ''}
        </p>
      </div>
      )}

      {outlineOpen && (
        <>
          <div className="jy-scrim" onClick={() => setOutlineOpen(false)} aria-hidden />
          <div className="jy-outline jy-pop" role="dialog" aria-modal="true" aria-label="Outline" ref={outlineRef}>
            <div className="top">
              <div className="grow">
                <h2 className="h3">{title}</h2>
                <StepsDone done={stepsDoneCount} total={requiredAll.length} />
              </div>
              <button type="button" className="jy-ic" onClick={() => setOutlineOpen(false)} aria-label="Close the outline">
                <FqIcon name="close" />
              </button>
            </div>
            <div className="in">
              {live.phases.map((p, pi) => {
                const lock = locks[pi]
                const lessons = p.modules.flatMap((m) => m.lessons)
                const leftHere = lessons.filter((l) => l.required && !l.done).length
                const status = lock?.locked
                  ? `${opensLine(lock.unlockAt)} · ${lessons.length} ${lessons.length === 1 ? 'step' : 'steps'}`
                  : pi === phaseIndex
                    ? `This ${unit}`
                    : leftHere === 0
                      ? 'Done'
                      : `${leftHere} ${leftHere === 1 ? 'step' : 'steps'} left`
                const events = phaseEventsById[p.id]
                return (
                  <details key={p.id} className="jy-wk" open={pi === phaseIndex}>
                    <summary>
                      <span>
                        <span className="t1">{phaseHeading(p.title, pi, unit)}</span>
                        <span className="t2">{status}</span>
                      </span>
                      <FqIcon name="chevron" />
                    </summary>
                    {phaseFocusById[p.id] && <p className="focus">{phaseFocusById[p.id]}</p>}
                    {!lock?.locked &&
                      p.modules.map((m) => (
                        <div key={m.id}>
                          {m.title && p.modules.length > 1 && (
                            <div className="jy-mod">
                              <span className="k">{m.title}</span>
                            </div>
                          )}
                          <ol className="jy-steps">
                            {m.lessons.map((l) => {
                              const c = lessonsById[l.id]
                              const k = isTeamTrack ? TASK : KIND[l.type] ?? KIND.lesson
                              const line = [
                                splitTitle(l.title).kind && !isTeamTrack ? splitTitle(l.title).kind : k.label,
                                l.estMinutes ? `${l.estMinutes} min` : null,
                                l.id === anchorLessonId ? 'Daily anchor' : null,
                                pillarByLesson[l.id] ?? null,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                              const here = l.id === selectedId
                              const after = waitingOn.get(l.id)
                              const shown = after ? `Opens after ${splitTitle(lessonsById[after]?.title ?? '').name || 'the step before'}` : line
                              return (
                                <li key={l.id}>
                                  <a
                                    href={`?lesson=${encodeURIComponent(l.id)}`}
                                    aria-current={here ? 'step' : undefined}
                                    onClick={(e) => {
                                      e.preventDefault()
                                      goTo(l.id)
                                    }}
                                  >
                                    <span className={l.done ? 'jy-dot d' : here ? 'jy-dot n' : 'jy-dot'}>
                                      <FqIcon name="check" />
                                    </span>
                                    <span className="grow">
                                      <span className="sr-only">{l.done ? 'Done. ' : here ? 'You are here. ' : ''}</span>
                                      <span className="t1">{splitTitle(c?.title ?? l.title).name}</span>
                                      <span className="t2">{shown}</span>
                                    </span>
                                  </a>
                                </li>
                              )
                            })}
                          </ol>
                        </div>
                      ))}
                    {(['meetup', 'gathering'] as const).map((key) => {
                      const ev = events?.[key]
                      if (!ev) return null
                      const d = new Date(ev.startsAt)
                      return (
                        <Link key={key} className="jy-meet" href={`/events/${ev.slug}`}>
                          <span className="jy-date" aria-hidden>
                            {formatDateWeekday(d).split(',')[0]}
                            <b>{d.getDate()}</b>
                          </span>
                          <span className="grow">
                            <span className="t1">{ev.title}</span>
                            <span className="t2">{formatDateWeekday(d)}</span>
                          </span>
                        </Link>
                      )
                    })}
                  </details>
                )
              })}
            </div>
            {queue.length > 1 && (
              <div className="ft">
                <button
                  type="button"
                  className="btn w-full"
                  onClick={() => {
                    setOutlineOpen(false)
                    mindless.open({ queue })
                  }}
                >
                  Start all {queue.length} as one session
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** A question in the step's path. The answer comes back with its reason, right under the choice, and a
 *  wrong answer gets another go. Never a score, never a red cross; words as well as a border. */
function KnowledgeCheck({
  config,
  picked,
  result,
  onPick,
}: {
  config: CheckConfig
  picked: number | null
  result: 'right' | 'wrong' | null
  onPick: (i: number) => void
}) {
  const uid = useId()
  return (
    <fieldset className="jy-check">
      <legend>{config.question}</legend>
      {config.options.map((opt, i) => {
        const chosen = picked === i
        const state = chosen && result ? (result === 'right' ? 'yes' : 'no') : ''
        const locked = result === 'right'
        // The whole row picks (the design's tap area); the ring is the shared Radio, named by the row text.
        return (
          <div key={i} className={`jy-opt ${state}`.trim()} onClick={() => !locked && onPick(i)}>
            <Radio
              className="jy-tick"
              name={`${uid}-check`}
              aria-labelledby={`${uid}-opt-${i}`}
              checked={chosen}
              onChange={() => onPick(i)}
              disabled={locked}
            />
            <span id={`${uid}-opt-${i}`}>
              {opt}
              <span className="why2">
                <span className="vd">{state === 'yes' ? 'That’s it.' : 'Not this one.'}</span>
                {state === 'yes'
                  ? config.explanation ? ` ${config.explanation}` : ''
                  : ` ${config.reasons?.[i] ?? 'Have another look and try again.'}`}
              </span>
            </span>
          </div>
        )
      })}
    </fieldset>
  )
}
