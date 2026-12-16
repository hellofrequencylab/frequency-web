'use client'

import { memo, useCallback, type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import type { AstroMarker } from '@/lib/calendar/astro-markers'
import { notesForDay, type DayNote } from '@/lib/calendar/day-notes'
import { itemChip, todoChip, type ChipModel } from '@/lib/calendar/planner/chip'
import { dayItems, dealGroupLabel, isInvitePending, itemPartnerId, splitDealTodos } from '@/lib/calendar/planner/day-items'
import { monthName, monthSky, monthsBetween, shiftMonth, skyOnDay } from '@/lib/calendar/planner/month'
import { MonthGridWeekdays, monthGridWeeks } from '@/components/calendar/month-grid'
import type { PlannerData } from '@/lib/calendar/planner/types'
import { SuiteChip } from './suite-chip'
import { SuiteProjectBar } from './suite-project-bar'
import { calendarProjectSpans, foldProjectLanes, laneCount, MONTH_PROJECT_LANES, projectBarsInWeekRow, type ProjectSpan } from '@/lib/calendar/project-bars'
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
  /** A press on a date opens that day in Day view. */
  onOpenDay?: (day: string) => void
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

type WeekProps = Omit<BlockProps, 'ym'> & { ym: string; week: readonly { date: string; inMonth: boolean }[] }

/** One row of the month: its project bars, then its seven days. The bars sit under the day numbers, over
 *  the row they belong to (owner 2026-12-15: drawn above the numbers they read as the end of the week
 *  before), and fold after two lanes behind a "+N projects" press that opens this row only. */
function MonthWeek({ week, ym, data, ctx, selectedKey, notes, sky, dnd, projects, selectedPlan, onSelect, onMore, onOpenDay, onQuick }: WeekProps) {
  const [open, setOpen] = useState(false)
  // PROJECTS (SCAN-1414): one bar per project from its start to its due day.
  const all = useMemo(() => (projects.length ? projectBarsInWeekRow(projects, week.map((d) => d.date), ym) : []), [projects, week, ym])
  const { shown: bars, hidden, lanes } = foldProjectLanes(all, open)
  const fold = hidden > 0 || (open && laneCount(all) > MONTH_PROJECT_LANES)
  // The fold press takes a lane of its own, so the spacer in each day counts it.
  const rows = lanes + (fold ? 1 : 0)
  return (
    <div className="cal-week" data-pbars={rows || undefined} style={rows ? ({ '--cal-plane': rows } as CSSProperties) : undefined}>
      {rows ? (
        <div className="cal-pbars" role="group" aria-label="Projects this week" style={{ gridTemplateRows: `repeat(${rows}, var(--cal-pbar-h))` }}>
          {bars.map((b) => (
            <SuiteProjectBar
              key={b.id}
              bar={b}
              selected={selectedPlan === b.id}
              onOpen={(id) => onSelect({ kind: 'plan', id })}
              style={{ gridColumn: `${b.startCol + 1} / ${b.endCol + 2}`, gridRow: b.lane + 1 }}
            />
          ))}
          {fold ? (
            <button type="button" className="cal-pbar-fold" style={{ gridRow: rows }} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? 'Show fewer projects' : `+${hidden} project${hidden === 1 ? '' : 's'}`}
            </button>
          ) : null}
        </div>
      ) : null}
      {week.map(({ date: day, inMonth }, col) => {
        // Saturday and Sunday carry a faint step so a week scans as five and two.
        const dow = new Date(`${day}T12:00:00Z`).getUTCDay()
        const weekend = dow === 0 || dow === 6 || undefined
        // Under a strip of bars each day names its column: the strip already fills the row's one line, and a
        // day left to auto-placement would be pushed into new columns past it.
        const place = rows ? { gridColumn: col + 1 } : undefined
        if (!inMonth) return <div className="cal-day" data-out data-weekend={weekend} key={day} style={place} aria-hidden />
        const { items, todos: dayTodos } = dayItems(data, day)
        // A deal's follow-ups fold into one line once two fall on the day (owner 2026-12-15).
        const { todos, deals } = splitDealTodos(dayTodos, ctx.planById)
        // A cancelled date is not drawn on the month (owner 2026-12-14, against Google's calendar): a weekly
        // series called off for a season struck a line through every week. Details and Manage events still hold it.
        const live = items.filter((i) => i.kind !== 'cancelled')
        const chips = [
          ...live.map((i) => ({
            model: itemChip(i, day, { clash: ctx.clashes.has(i.id), invite: isInvitePending(ctx.planById.get(i.plan ?? ''), ctx.ownSpaceId) }),
            partner: ctx.spaceNames[itemPartnerId(i, ctx.planById.get(i.plan ?? ''), ctx.ownSpaceId) ?? ''] ?? null,
          })),
          // The deal line takes one of the day's four places, after the dates and before the loose to-dos.
          ...(deals.length ? [{ model: null, partner: null }] : []),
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
            style={place}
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
              {onOpenDay ? (
                // The date opens the day in Day view (owner 2026-12-15: "we also need a detailed day view").
                <button type="button" className="cal-num" aria-label={`Open ${day} in Day view`} onClick={() => onOpenDay(day)}>
                  {Number(day.slice(8, 10))}
                </button>
              ) : (
                <span className="cal-num" aria-label={day}>
                  {Number(day.slice(8, 10))}
                </span>
              )}
              {mark ? <SkyMark icon={mark.icon} house={mark.house} label={mark.label} /> : null}
              {note || mark ? <span className="cal-serif cal-day-label">{note ?? mark?.label}</span> : null}
            </div>
            {rows ? <span className="cal-pgap" aria-hidden /> : null}
            {shown.map(({ model, partner }) =>
              model ? (
              <SuiteChip
                key={`${model.ref.kind}:${model.ref.id}`}
                model={model}
                partner={partner}
                selected={selectedKey === `${model.ref.kind}:${model.ref.id}`}
                onSelect={onSelect}
                dragProps={dnd.dragProps(model.ref.kind, model.ref.id)}
                overdue={model.kind === 'todo' && !model.struck && day < ctx.today}
              />
              ) : (
                <button key="deals" type="button" className="cal-chip cal-deal-group" data-kind="todo" title="Open this day's deal follow-ups" onClick={() => onMore(day)}>
                  <span className="cal-chip-check" data-done={deals.every((t) => t.done) || undefined} aria-hidden />
                  <span className="cal-chip-text">
                    <span className="cal-chip-t">{dealGroupLabel(deals)}</span>
                  </span>
                </button>
              ),
            )}
            {more > 0 ? (
              <button type="button" className="cal-more" onClick={() => onMore(day)}>
                {more} more
              </button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

const MonthBlock = memo(function MonthBlock({ ym, data, ctx, selectedKey, notes, sky, dnd, projects, selectedPlan, onSelect, onMore, onOpenDay, onQuick }: BlockProps) {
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
      {weeks.map((week) => (
        <MonthWeek
          key={week[0].date}
          week={week}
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
          onOpenDay={onOpenDay}
          onQuick={onQuick}
        />
      ))}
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
  onOpenDay,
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
  /** A press on a date opens that day in Day view. */
  onOpenDay?: (day: string) => void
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
  const projects = useMemo(() => (data.hidden?.works ? [] : calendarProjectSpans(data.plans, ctx.today, data)), [data, ctx.today])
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
            onOpenDay={onOpenDay}
            onQuick={onQuick}
          />
        ))}
        {endYm < maxYm ? null : <p className="cal-edge cal-serif">This is as far ahead as the calendar loads.</p>}
      </div>
    </div>
  )
}
