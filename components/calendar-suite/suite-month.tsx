'use client'

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import type { AstroMarker } from '@/lib/calendar/astro-markers'
import { notesForDay, type DayNote } from '@/lib/calendar/day-notes'
import { itemChip, todoChip, type ChipModel } from '@/lib/calendar/planner/chip'
import { dayItems, isInvitePending, itemPartnerId } from '@/lib/calendar/planner/day-items'
import { monthName, monthSky, monthsBetween, shiftMonth, skyOnDay } from '@/lib/calendar/planner/month'
import { MonthGridWeekdays, monthGridWeeks } from '@/components/calendar/month-grid'
import type { PlannerData } from '@/lib/calendar/planner/types'
import { SuiteChip } from './suite-chip'
import { SuiteProjectBar } from './suite-project-bar'
import { calendarProjectSpans, laneCount, projectBarsInWeekRow, type ProjectSpan } from '@/lib/calendar/project-bars'
import { isEmptyClick, type QuickAnchor, type SuiteContext, type SuiteSelection } from './suite-types'
import type { SuiteDnd } from './use-suite-dnd'

// THE MONTH (README 1.3): an infinite scroll of month blocks. Nine months to start, six more whenever
// the reader comes within 900px of either end, and the scroll position holds when months are added
// above. A block's header is in the flow, never sticky, so headers never stack; the page title follows
// the block whose top has passed the top of the window. Months stop at the edges of the data the page
// loaded, with a line that says so, because a month past it would draw as empty and read as true.

/** Months drawn at first, and how many each extension adds. */
const START_MONTHS = 9
const EXTEND_BY = 6
/** How close to an end the reader gets before more months load, in px. */
const EXTEND_NEAR = 900
/** A block counts as the one in view once its top passes the window's top by this much. */
const TITLE_SYNC = 60
/** Chips a day shows before "N more". Four fit now that a chip is one block of time and title, not a
 *  title over an "EVENT · 12P" caption (owner 2026-12-10). */
const DAY_CHIPS = 4

export interface MonthScrollRequest {
  ym: string
  /** A new number each time, so asking for the same month twice still scrolls. */
  token: number
  smooth: boolean
}

interface BlockProps {
  ym: string
  data: PlannerData
  ctx: SuiteContext
  selectedKey: string
  notes: readonly DayNote[]
  sky: readonly AstroMarker[]
  dnd: SuiteDnd
  /** The live projects with a due day, drawn as bars over each week (SCAN-1414). */
  projects: readonly ProjectSpan[]
  /** The project open in Details, or ''. */
  selectedPlan: string
  onSelect: (ref: ChipModel['ref'] | { kind: 'plan'; id: string }) => void
  onMore: (day: string) => void
  onQuick?: (anchor: QuickAnchor) => void
}

const selKey = (sel: SuiteSelection) => (sel && sel.kind !== 'plan' ? `${sel.kind}:${sel.id}` : '')

function SkyMark({ icon, house, label }: { icon: 'moon' | 'sun' | 'sign'; house: number; label: string }) {
  const name: FqIconName = icon === 'moon' ? 'moon' : icon === 'sun' ? 'sun' : (`house-${String(house).padStart(2, '0')}` as FqIconName)
  return (
    <span className="cal-sky" data-sky={icon} title={label}>
      <FqIcon name={name} size={14} />
    </span>
  )
}

const MonthBlock = memo(function MonthBlock({ ym, data, ctx, selectedKey, notes, sky, dnd, projects, selectedPlan, onSelect, onMore, onQuick }: BlockProps) {
  const weeks = useMemo(() => monthGridWeeks(ym), [ym])
  const info = useMemo(() => monthSky(ym, sky), [ym, sky])
  const year = ym.slice(0, 4)
  return (
    <section className="cal-mblock" data-ym={ym} aria-label={`${monthName(ym)} ${year}`}>
      {/* A quiet neutral band (owner 2026-12-09): the season reads in the label, not in a tint. */}
      <header className="cal-mhead">
        <div className="cal-mhead-main">
          <h3 className="cal-mname">
            {monthName(ym)} <span className="cal-myear">{year}</span>
          </h3>
          <span className="cal-season">{info.seasonLabel}</span>
          <span className="cal-serif cal-mline">{info.line}</span>
        </div>
        {/* The sky is said once, on its day (the ingress and the moons mark their own cells), so the band
            carries the month, its season and its line (owner 2026-11-30, readability pass). */}
      </header>
      {weeks.map((week) => {
        // PROJECTS (SCAN-1414): a strip over the week, one bar per project from its start to its due day.
        const bars = projects.length ? projectBarsInWeekRow(projects, week.map((d) => d.date), ym) : []
        const lanes = laneCount(bars)
        return (
        <div className="cal-week" key={week[0].date} data-pbars={lanes || undefined}>
          {lanes ? (
            <div className="cal-pbars" role="group" aria-label="Projects this week" style={{ gridTemplateRows: `repeat(${lanes}, var(--cal-pbar-h))` }}>
              {bars.map((b) => (
                <SuiteProjectBar
                  key={b.id}
                  bar={b}
                  selected={selectedPlan === b.id}
                  onOpen={(id) => onSelect({ kind: 'plan', id })}
                  style={{ gridColumn: `${b.startCol + 1} / ${b.endCol + 2}`, gridRow: b.lane + 1 }}
                />
              ))}
            </div>
          ) : null}
          {week.map(({ date: day, inMonth }) => {
            // Saturday and Sunday carry a faint step so a week scans as five and two.
            const dow = new Date(`${day}T12:00:00Z`).getUTCDay()
            const weekend = dow === 0 || dow === 6 || undefined
            if (!inMonth) return <div className="cal-day" data-out data-weekend={weekend} key={day} aria-hidden />
            const { items, todos } = dayItems(data, day)
            const live = items.filter((i) => i.kind !== 'cancelled')
            const called = items.filter((i) => i.kind === 'cancelled')
            const chips = [
              ...live.map((i) => ({
                model: itemChip(i, day, { clash: ctx.clashes.has(i.id), invite: isInvitePending(ctx.planById.get(i.plan ?? ''), ctx.ownSpaceId) }),
                partner: ctx.spaceNames[itemPartnerId(i, ctx.planById.get(i.plan ?? ''), ctx.ownSpaceId) ?? ''] ?? null,
              })),
              ...todos.map((t) => ({ model: todoChip(t), partner: null })),
            ]
            // A "+1 more" hid one chip behind a button the same size as the chip: the last one shows instead.
            const shown = chips.length === DAY_CHIPS + 1 ? chips : chips.slice(0, DAY_CHIPS)
            const more = chips.length - shown.length
            const mark = skyOnDay(day, sky)
            const note = notesForDay(notes, day)[0]
            return (
              <div
                className="cal-day"
                key={day}
                data-today={day === ctx.today || undefined}
                data-past={day < ctx.today || undefined}
                data-weekend={weekend}
                {...dnd.targetProps(() => ({ zone: 'day', day }))}
                onClick={
                  onQuick
                    ? (e) => {
                        if (isEmptyClick(e)) onQuick({ day, startMin: null, x: e.clientX, y: e.clientY })
                      }
                    : undefined
                }
              >
                <div className="cal-day-top">
                  <span className="cal-num" aria-label={day}>
                    {Number(day.slice(8, 10))}
                  </span>
                  {mark ? <SkyMark icon={mark.icon} house={mark.house} label={mark.label} /> : null}
                  {note || mark ? <span className="cal-serif cal-day-label">{note ?? mark?.label}</span> : null}
                </div>
                {shown.map(({ model, partner }) => (
                  <SuiteChip
                    key={`${model.ref.kind}:${model.ref.id}`}
                    model={model}
                    partner={partner}
                    selected={selectedKey === `${model.ref.kind}:${model.ref.id}`}
                    onSelect={onSelect}
                    dragProps={dnd.dragProps(model.ref.kind, model.ref.id)}
                    overdue={model.kind === 'todo' && !model.struck && day < ctx.today}
                  />
                ))}
                {more > 0 ? (
                  <button type="button" className="cal-more" onClick={() => onMore(day)}>
                    {more} more
                  </button>
                ) : null}
                {called.length > 0 ? (
                  <span className="cal-called" title={called.map((c) => c.title).join(', ')}>
                    {called.map((c) => c.title).join(', ')} cancelled
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
        )
      })}
    </section>
  )
})

export function SuiteMonth({
  data,
  ctx,
  sel,
  notes,
  sky,
  openYm,
  minYm,
  maxYm,
  request,
  dnd,
  onActiveMonth,
  onSelect,
  onMore,
  onQuick,
}: {
  data: PlannerData
  ctx: SuiteContext
  sel: SuiteSelection
  notes: readonly DayNote[]
  sky: readonly AstroMarker[]
  /** The month to open on. */
  openYm: string
  /** The first and last month the page loaded data for. */
  minYm: string
  maxYm: string
  request: MonthScrollRequest | null
  dnd: SuiteDnd
  onActiveMonth: (ym: string) => void
  onSelect: (ref: ChipModel['ref'] | { kind: 'plan'; id: string }) => void
  onMore: (day: string) => void
  /** A click on empty space in a day asks for a quick add there. */
  onQuick?: (anchor: QuickAnchor) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const clamp = useCallback((ym: string) => (ym < minYm ? minYm : ym > maxYm ? maxYm : ym), [minYm, maxYm])
  const windowAround = useCallback(
    (ym: string) => {
      const start = clamp(shiftMonth(ym, -2))
      return { start, count: Math.min(START_MONTHS, monthsBetween(start, maxYm) + 1) }
    },
    [clamp, maxYm],
  )
  const [win, setWin] = useState(() => windowAround(openYm))
  const root = useRef<HTMLDivElement>(null)
  // What the next layout pass has to do to the scroll position: hold it after months were added above,
  // or move to a month that was asked for.
  const pending = useRef<{ hold?: { height: number; top: number }; goto?: { ym: string; smooth: boolean } } | null>({
    goto: { ym: openYm, smooth: false },
  })
  const lastRequest = useRef(0)
  const active = useRef(openYm)
  const frame = useRef(0)

  const months = useMemo(() => Array.from({ length: win.count }, (_, i) => shiftMonth(win.start, i)), [win])
  const endYm = months[months.length - 1]

  const scrollToBlock = useCallback((ym: string, smooth: boolean) => {
    const box = scroller.current
    const block = box?.querySelector<HTMLElement>(`[data-ym="${ym}"]`)
    if (!box || !block) return false
    box.scrollTo({ top: block.offsetTop - 4, behavior: smooth ? 'smooth' : 'instant' })
    return true
  }, [])

  // A request from outside (paging, Today, the jump panel, a key). When its month is not drawn the window
  // is redrawn around it while this renders (state adjusted from props), and the layout pass below puts
  // the scroll on it; when it is drawn, the effect scrolls to its block.
  const [seen, setSeen] = useState(0)
  const [jump, setJump] = useState<string | null>(null)
  if (request && request.token !== seen) {
    setSeen(request.token)
    const ym = clamp(request.ym)
    if (!months.includes(ym)) {
      setWin(windowAround(ym))
      setJump(ym)
    }
  }
  useEffect(() => {
    if (!request || request.token === lastRequest.current) return
    lastRequest.current = request.token
    const ym = clamp(request.ym)
    if (months.includes(ym)) scrollToBlock(ym, request.smooth)
  }, [request, months, clamp, scrollToBlock])

  useLayoutEffect(() => {
    const job = pending.current
    const box = scroller.current
    if (!box) return
    if (job) {
      pending.current = null
      if (job.hold) box.scrollTop = job.hold.top + (box.scrollHeight - job.hold.height)
      else if (job.goto) scrollToBlock(job.goto.ym, job.goto.smooth)
    } else if (jump) {
      scrollToBlock(jump, false)
    }
    // Drawn once it has been put on its month, so the first paint is never the wrong one.
    if (root.current) root.current.dataset.ready = 'true'
  }, [win, jump, scrollToBlock])

  const onScroll = useCallback(() => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const box = scroller.current
      if (!box) return
      // Which month the title follows: the last block whose top has passed the window's top.
      const top = box.getBoundingClientRect().top + TITLE_SYNC
      let current = active.current
      for (const block of box.querySelectorAll<HTMLElement>('[data-ym]')) {
        if (block.getBoundingClientRect().top <= top) current = block.dataset.ym ?? current
        else break
      }
      if (current !== active.current) {
        active.current = current
        onActiveMonth(current)
      }
      // More months near either end, within what the page loaded.
      if (box.scrollTop + box.clientHeight > box.scrollHeight - EXTEND_NEAR && endYm < maxYm) {
        setWin((w) => ({ start: w.start, count: Math.min(w.count + EXTEND_BY, monthsBetween(w.start, maxYm) + 1) }))
      } else if (box.scrollTop < EXTEND_NEAR / 2 && win.start > minYm) {
        let add = 0
        while (add < EXTEND_BY && shiftMonth(win.start, -(add + 1)) >= minYm) add += 1
        if (add > 0) {
          pending.current = { hold: { height: box.scrollHeight, top: box.scrollTop } }
          setWin((w) => ({ start: shiftMonth(w.start, -add), count: w.count + add }))
        }
      }
    })
  }, [endYm, maxYm, minYm, onActiveMonth, win.start])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const selectedKey = selKey(sel)
  const selectedPlan = sel?.kind === 'plan' ? sel.id : ''
  // Projects are the team's works: switching Works off in Show hides their bars with the rest.
  const projects = useMemo(() => (data.hidden?.works ? [] : calendarProjectSpans(data.plans, ctx.today)), [data.hidden?.works, data.plans, ctx.today])
  return (
    <div className="cal-month" ref={root} data-ready="false">
      <MonthGridWeekdays className="cal-weekdays" hidden />
      <div className="cal-scroll" ref={scroller} onScroll={onScroll} tabIndex={-1}>
        {win.start > minYm ? null : <p className="cal-edge cal-serif">This is as far back as the calendar loads.</p>}
        {months.map((ym) => (
          <MonthBlock
            key={ym}
            ym={ym}
            data={data}
            ctx={ctx}
            selectedKey={selectedKey}
            notes={notes}
            sky={sky}
            dnd={dnd}
            projects={projects}
            selectedPlan={selectedPlan}
            onSelect={onSelect}
            onMore={onMore}
            onQuick={onQuick}
          />
        ))}
        {endYm < maxYm ? null : <p className="cal-edge cal-serif">This is as far ahead as the calendar loads.</p>}
      </div>
    </div>
  )
}
