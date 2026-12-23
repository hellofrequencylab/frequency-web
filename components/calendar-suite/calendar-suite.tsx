'use client'

import { HOME_TZ } from '@/lib/time/home-zone'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { moveSpaceTodo } from '@/app/(main)/spaces/[slug]/settings/calendar/task-actions'
import { deleteCalendarEntry, reviewCalendarDates, saveCalendarEntry, saveCalendarEntryOccurrence } from '@/app/(main)/spaces/[slug]/settings/calendar/entry-actions'
import { archiveSpacePlan, ensurePrivateCalendarFeed, transitionPlanStage } from '@/app/(main)/spaces/[slug]/settings/calendar/plan-actions'
import { addQuickItem, pencilItIn } from '@/app/(main)/spaces/[slug]/settings/calendar/pencil-actions'
import type { AstroMarker } from '@/lib/calendar/astro-markers'
import type { DayNote } from '@/lib/calendar/day-notes'
import { calendarViewCookieName } from '@/lib/calendar/admin-views'
import type { CalendarHome } from '@/lib/calendar/audience'
import type { AdaptedCalendar } from '@/lib/calendar/planner/adapters'
import { parseCommand } from '@/lib/calendar/planner/command-parse'
import { findClashes } from '@/lib/calendar/planner/clash'
import { addDays } from '@/lib/calendar/planner/days'
import { shiftMonth } from '@/lib/calendar/planner/month'
import { nowMinutes } from '@/lib/calendar/planner/now'
import {
  countByMonth,
  resolveSuiteView,
  SUITE_TABS,
  suiteKeyAction,
  type SuiteView,
} from '@/lib/calendar/planner/suite-model'
import type { PlannerData, PlannerLayer } from '@/lib/calendar/planner/types'
import { SuiteAgenda } from './suite-agenda'
import { CohostProvider, cohostActionsFor, useSuiteCohost, type CohostActions } from './use-suite-cohost'
import { SuiteDetails } from './suite-details'
import { plansPlaceHref } from '@/lib/calendar/plans-place'
import { bindDetailsActions, type DetailsActions } from './suite-details-actions'
import { SuiteHeader, SuiteTitle, titleMeta } from './suite-header'
import { SuiteMonth, type MonthScrollRequest } from './suite-month'
import { SuiteRail } from './suite-rail'
import type { CommandRow } from '@/lib/calendar/planner/command-results'
import { SuiteCommand } from './suite-command'
import { SuiteSheet } from './suite-sheet'
import { VeraCalendarBox } from '@/components/spaces/vera-calendar-box'
import { SuitePencil } from './suite-pencil'
import { SuiteQuick } from './suite-quick'
import { SuiteSettings } from './suite-settings'
import type { QuickAnchor, SuiteContext, SuiteSelection, SuiteTeamMember } from './suite-types'
import { SuiteWeek } from './suite-week'
import { useSuiteCreate, type SuiteCreateActions } from './use-suite-create'
import { useSuiteMoves, type SuiteActions } from './use-suite-moves'

// THE SPACE CALENDAR (README 1, layout 1a Sidebar). One full-height surface inside the console: the
// rail, the header, the Needs-you row, the view, and the Details panel. This part owns what is on
// screen (the view, the day the calendar is on, the layers switched off, the one thing selected) and
// the keys that move it. The records come in already adapted (lib/calendar/planner/adapters.ts), so
// nothing here knows what a row of the database looks like. Writes are the parts' own: a drop through
// use-suite-moves.tsx, an edit through the Details panel (suite-details.tsx).

/** Under this width the Agenda opens first: a month's cells are too narrow to read there. */
const NARROW_QUERY = '(max-width: 719px)'
const subscribeNarrow = (onChange: () => void) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const q = window.matchMedia(NARROW_QUERY)
  q.addEventListener('change', onChange)
  return () => q.removeEventListener('change', onChange)
}
const readNarrow = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches
const serverNarrow = () => false
const noSubscribe = () => () => {}
const readLinkAsksView = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('view')
const serverLinkAsksView = () => true

export interface CalendarSuiteProps {
  slug: string
  /** Console or the Space's Calendar tab (owner 2026-11-29): which page the Admin / Team side of the
   *  audience switch is. Defaults to the console. */
  home?: CalendarHome
  /** The Space team room's link, when the viewer is in it (SCAN-1350); null hides the door. */
  teamRoomHref?: string | null
  spaceId: string
  brandName: string
  /** Today in the Space's zone. */
  todayKey: string
  /** The month the calendar opens on, 'YYYY-MM' (lib/calendar/open-month.ts). */
  openYm: string
  /** The first and last month the page loaded, 'YYYY-MM'. */
  minYm: string
  maxYm: string
  zoneLabel: string
  data: AdaptedCalendar
  team: SuiteTeamMember[]
  dayNotes: DayNote[]
  sky: AstroMarker[]
  /** The view the link or the cookie asked for, or null to choose by width. */
  initialView: string | null
  initialPlanId?: string | null
  /** Upcoming gatherings, a series counted once. */
  upcomingCount?: number
  newEventHref: string
  httpsUrl: string
  webcalUrl: string
  /** Whether the Space draws the sky (the stored choice; `sky` is empty when it is off). */
  skyOn?: boolean
  /** Two-way calendar sync is switched on (CALENDAR_SYNC_ENABLED), so settings shows its rows. */
  syncOn?: boolean
  /** The Space's stored time zone, or null when it has never said. */
  storedZone?: string | null
  /** The team feed's address, made on first ask. Absent means the calendar's own action. */
  teamFeedUrl?: () => Promise<string | null>
  /** False for someone who can read the calendar but not change it: nothing is draggable. */
  canEdit?: boolean
  /** Minutes since midnight on the Space's clock when the page was made, or null for no now line. */
  nowMin?: number | null
  /** The zone's short name for the corner of the time grid, "PDT". */
  zoneShort?: string
  /** The Space's time zone, the one a command or a quick add is read in. */
  timeZone?: string
  /** True stops the now line moving, for a test or a still picture. */
  frozenClock?: boolean
  /** The writes a drop makes. Absent means the calendar's own server actions; a test passes stand-ins. */
  actions?: SuiteActions
  /** The Spaces this one collaborates with, for the invite picker in a Plan's Details. */
  collaborators?: readonly { id: string; name: string }[]
  /** What this Space calls its roll-up when it is the parent of a Network or a Collective. */
  networkNoun?: string | null
  /** The writes a co-hosting press makes. Absent means the calendar's own server actions. */
  cohostActions?: CohostActions
  /** The writes Pencil it in, quick add and the command bar make. Absent means the calendar's own server actions. */
  create?: SuiteCreateActions
  /** The writes the Details panel makes. Absent means the calendar's own server actions. */
  detailsActions?: DetailsActions
  /** The "Waiting on you" line: Today's own summary, handed in by the page (calendar-today-line.tsx).
   *  The calendar counts nothing itself, so its number and Today's can never disagree. */
  needs?: ReactNode
}

type Sheet = 'pencil' | 'command' | 'settings' | 'vera' | null
/** What the Pencil it in sheet opens with: a day and a title carried over from a quick add. */
interface PencilSeed {
  day: string | null
  title: string
}

export function CalendarSuite(props: CalendarSuiteProps) {
  const { slug, spaceId, brandName, todayKey, openYm, minYm, maxYm, team, dayNotes, sky } = props
  const canEdit = props.canEdit ?? false
  const actions = useMemo<SuiteActions>(
    () =>
      props.actions ?? {
        reviewDates: (entryId, from, through) => reviewCalendarDates(slug, entryId, from, through),
        saveEntry: (entryId, input) => saveCalendarEntry(slug, entryId, input),
        saveOccurrence: (entryId, day, input) => saveCalendarEntryOccurrence(slug, entryId, day, input),
        moveTodo: (id, due, startMin) => moveSpaceTodo(slug, id, due, startMin),
        setStage: (planId, stage) => transitionPlanStage(slug, planId, stage),
      },
    [props.actions, slug],
  )
  const detailsActions = useMemo<DetailsActions>(() => props.detailsActions ?? bindDetailsActions(slug), [props.detailsActions, slug])
  // A drop is shown at once and written through the calendar's own actions (use-suite-moves.tsx).
  const moves = useSuiteMoves({ base: props.data, actions, canEdit, ownSpaceId: spaceId })
  // A co-hosting press is shown at once the same way, over the moved dates (use-suite-cohost.tsx).
  const cohostWrites = useMemo(() => props.cohostActions ?? cohostActionsFor(slug), [props.cohostActions, slug])
  const cohost = useSuiteCohost({
    truth: props.data,
    base: moves.data,
    ownSpaceId: spaceId,
    actions: cohostWrites,
    canEdit,
    collaborators: props.collaborators ?? [],
    collaboratorsHref: `/spaces/${slug}/settings/collaborators`,
    networkNoun: props.networkNoun ?? null,
  })
  const data = cohost.data
  const createActions = useMemo<SuiteCreateActions>(
    () =>
      props.create ?? {
        pencilItIn: (input) => pencilItIn(slug, input),
        addQuick: (input) => addQuickItem(slug, input),
        removePlan: (planId) => archiveSpacePlan(slug, planId),
        removeEntry: (entryId) => deleteCalendarEntry(slug, entryId),
      },
    [props.create, slug],
  )
  const make = useSuiteCreate(createActions, moves.say)
  const dnd = moves.dnd
  // The now line: the page's minute carried forward by the browser's own clock, unless frozen.
  const [elapsedMs, setElapsedMs] = useState(0)
  useEffect(() => {
    if (props.frozenClock) return
    const t0 = Date.now()
    const id = window.setInterval(() => setElapsedMs(Date.now() - t0), 30_000)
    return () => window.clearInterval(id)
  }, [props.frozenClock])
  const nowMin = props.nowMin == null ? null : nowMinutes(props.nowMin, elapsedMs)
  const todayYm = todayKey.slice(0, 7)
  const narrow = useSyncExternalStore(subscribeNarrow, readNarrow, serverNarrow)
  const [chosen, setChosen] = useState<SuiteView | null>(() => (props.initialView ? resolveSuiteView(props.initialView, null, false) : null))
  // A PHONE OPENS ON AGENDA (owner 2026-12-01: the month grid squeezed every name to a few letters).
  // The view remembered from a desk (the cookie) does not follow a person onto a phone; only a link that
  // asks for a view (?view=) or a tap on Month or Week this visit does.
  const linkAsksView = useSyncExternalStore(noSubscribe, readLinkAsksView, serverLinkAsksView)
  const [tapped, setTapped] = useState(false)
  const view: SuiteView = narrow && !linkAsksView && !tapped ? 'agenda' : (chosen ?? resolveSuiteView(null, null, narrow))
  const [cursor, setCursor] = useState(openYm === todayYm ? todayKey : `${openYm}-01`)
  const [hidden, setHidden] = useState<Partial<Record<PlannerLayer, boolean>>>({})
  const [pickedSel, setSel] = useState<SuiteSelection>(() => (props.initialPlanId ? { kind: 'plan', id: props.initialPlanId } : null))
  const [railOpen, setRailOpen] = useState(false)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [sheet, setSheet] = useState<Sheet>(null)
  /** What the command bar handed to Ask Vera; she reads it as soon as her sheet opens. */
  const [veraAsk, setVeraAsk] = useState('')
  const [seed, setSeed] = useState<PencilSeed>({ day: null, title: '' })
  const [quick, setQuick] = useState<(QuickAnchor & { box: { width: number; height: number } }) | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [request, setRequest] = useState<MonthScrollRequest | null>(null)
  const [focusDay, setFocusDay] = useState<string | null>(null)
  const token = useRef(0)
  const activeYm = cursor.slice(0, 7)

  const plannerData: PlannerData = useMemo(
    () => ({ items: data.items, tasks: data.tasks, plans: data.plans, hidden }),
    [data.items, data.tasks, data.plans, hidden],
  )
  const ctx: SuiteContext = useMemo(
    () => ({
      ownSpaceId: spaceId,
      ownName: brandName,
      today: todayKey,
      canEdit,
      spaceNames: data.spaceNames,
      clashes: findClashes(data.items),
      teamById: new Map(team.map((m) => [m.id, m])),
      planById: new Map(data.plans.map((p) => [p.id, p])),
      itemById: new Map(data.items.map((i) => [i.id, i])),
      taskById: new Map(data.tasks.map((t) => [t.id, t])),
      // A Go live from here comes back here once the event is published (LIVE-2319).
      returnTo: `/spaces/${slug}/settings/calendar`,
    }),
    [spaceId, brandName, todayKey, canEdit, data, team, slug],
  )
  // What Details shows goes when the record does: a Plan this Space just declined is no longer its to open.
  const sel: SuiteSelection = useMemo(() => {
    if (!pickedSel) return null
    const there =
      pickedSel.kind === 'item' ? ctx.itemById.has(pickedSel.id) : pickedSel.kind === 'todo' ? ctx.taskById.has(pickedSel.id) : ctx.planById.has(pickedSel.id)
    return there ? pickedSel : null
  }, [pickedSel, ctx])
  const monthCounts = useMemo(() => countByMonth({ items: data.items, tasks: data.tasks, plans: data.plans }), [data])

  const chooseView = useCallback(
    (next: SuiteView) => {
      setChosen(next)
      setTapped(true)
      try {
        document.cookie = `${calendarViewCookieName(slug)}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`
      } catch {
        // A blocked cookie only means the choice is not remembered.
      }
    },
    [slug],
  )

  const goToMonth = useCallback(
    (ym: string, smooth = true) => {
      token.current += 1
      setRequest({ ym, token: token.current, smooth })
      setCursor(ym === todayYm ? todayKey : `${ym}-01`)
    },
    [todayKey, todayYm],
  )

  const onActiveMonth = useCallback(
    (ym: string) => setCursor((c) => (c.slice(0, 7) === ym ? c : ym === todayYm ? todayKey : `${ym}-01`)),
    [todayKey, todayYm],
  )

  const page = useCallback(
    (delta: -1 | 1) => {
      if (view === 'month') goToMonth(shiftMonth(activeYm, delta))
      else if (view === 'day') setCursor((c) => addDays(c, delta))
      else if (view === 'week') setCursor((c) => addDays(c, 7 * delta))
      else {
        const ym = shiftMonth(activeYm, delta)
        setCursor(ym === todayYm ? todayKey : `${ym}-01`)
      }
    },
    [view, activeYm, goToMonth, todayKey, todayYm],
  )

  const goToday = useCallback(() => {
    if (view === 'month') goToMonth(todayYm)
    else setCursor(todayKey)
  }, [view, goToMonth, todayYm, todayKey])

  const pickDay = useCallback(
    (day: string) => {
      setRailOpen(false)
      if (view === 'month') {
        goToMonth(day.slice(0, 7))
        setCursor(day)
      } else {
        setCursor(day)
        setFocusDay(day)
      }
    },
    [view, goToMonth],
  )

  const select = useCallback((next: SuiteSelection) => {
    setSel(next)
    setRailOpen(false)
  }, [])

  const toggleLayer = useCallback((layer: PlannerLayer) => setHidden((h) => ({ ...h, [layer]: !h[layer] })), [])

  const openPencil = useCallback(
    (from?: PencilSeed) => {
      if (!canEdit) {
        moves.say('You can look at this calendar but not change it.', 'neutral')
        return
      }
      setQuick(null)
      setSeed(from ?? { day: null, title: '' })
      setSheet('pencil')
    },
    [canEdit, moves],
  )
  const openCommand = useCallback(() => {
    setQuick(null)
    setSheet('command')
  }, [])
  // ONE WAY TO ADD (SCAN-1455): the rail's Add button and the P key open the same small card a click on
  // a day opens, on the day the calendar is on. The full sheet is one link away inside the card.
  const openAdd = useCallback(() => {
    if (!canEdit) {
      moves.say('You can look at this calendar but not change it.', 'neutral')
      return
    }
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    setSheet(null)
    setRailOpen(false)
    setQuick({ day: cursor, startMin: null, x: Math.max(8, (r.width - 340) / 2), y: 96, box: { width: r.width, height: r.height } })
  }, [canEdit, moves, cursor])
  const openSettings = useCallback(() => {
    setQuick(null)
    setSheet('settings')
  }, [])
  const teamFeedUrl = useMemo(
    () =>
      props.teamFeedUrl ??
      (async () => {
        const res = await ensurePrivateCalendarFeed(slug)
        return 'error' in res ? null : `${window.location.origin}/calendar/private/${res.data.token}`
      }),
    [props.teamFeedUrl, slug],
  )

  // The keys: D W M A I B L for the views, T for today, P to pencil, / for the command bar (Cmd or Ctrl
  // plus K toggles it, even from a field), the arrows to page, and Esc for the top layer. Any other key
  // with a modifier, or one typed into a field or a sheet, is left alone.
  const state = useRef({ sheet, jumpOpen, railOpen, sel, quick })
  useEffect(() => {
    state.current = { sheet, jumpOpen, railOpen, sel, quick }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (state.current.sheet === 'command') setSheet(null)
        else openCommand()
        return
      }
      const el = e.target as HTMLElement | null
      const action = suiteKeyAction({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        targetTag: el?.tagName ?? null,
        targetEditable: !!el?.isContentEditable,
        inSheet: !!state.current.sheet || !!state.current.quick || !!el?.closest?.('[role="dialog"]'),
      })
      if (!action) return
      if (action.type === 'escape') {
        const s = state.current
        if (s.quick) setQuick(null)
        else if (s.sheet) setSheet(null)
        else if (s.jumpOpen) setJumpOpen(false)
        else if (s.railOpen) setRailOpen(false)
        else if (s.sel) setSel(null)
        return
      }
      e.preventDefault()
      if (action.type === 'view') chooseView(action.view)
      else if (action.type === 'today') goToday()
      else if (action.type === 'page') page(action.delta)
      else if (action.type === 'pencil') openAdd()
      else if (action.type === 'ask') openCommand()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chooseView, goToday, page, openAdd, openCommand])

  // A click on empty calendar asks for a quick add there, placed from the click inside the calendar's box.
  const askQuick = useCallback(
    (a: QuickAnchor) => {
      if (!canEdit || state.current.sheet) return
      const r = box.current?.getBoundingClientRect()
      if (!r) return
      setQuick({ ...a, x: a.x - r.left, y: a.y - r.top, box: { width: r.width, height: r.height } })
    },
    [canEdit],
  )

  // The command bar's rows. Views, Today, a Plan or a date just move the calendar; the create row writes.
  const runCommand = useCallback(
    async (row: CommandRow, parsed: ReturnType<typeof parseCommand>): Promise<string | null> => {
      if (row.type === 'vera') {
        if (!canEdit) return 'You can look at this calendar but not change it.'
        setVeraAsk(row.ask)
        setSheet('vera')
        return null
      }
      if (row.type === 'view') chooseView(row.view)
      else if (row.type === 'today') goToday()
      else if (row.type === 'plan') select({ kind: 'plan', id: row.ref })
      else if (row.type === 'item') {
        if (view === 'month') goToMonth(row.day.slice(0, 7))
        setCursor(row.day)
        select({ kind: 'item', id: row.ref })
      } else if (parsed) {
        if (!canEdit) return 'You can look at this calendar but not change it.'
        const failed = await make.quick({ kind: parsed.kind, title: parsed.title, day: parsed.date, startMin: parsed.startMin, durMin: parsed.durMin })
        if (failed) return failed
        if (parsed.date) {
          if (view === 'month') goToMonth(parsed.date.slice(0, 7))
          setCursor(parsed.date)
        }
      }
      setSheet(null)
      return null
    },
    [canEdit, chooseView, goToday, goToMonth, make, select, view],
  )

  const showMore = useCallback(
    (day: string) => {
      setCursor(day)
      setFocusDay(day)
      chooseView('agenda')
    },
    [chooseView],
  )

  // A date pressed on the Month or the Week opens it in Day view.
  const openDay = useCallback(
    (day: string) => {
      setCursor(day)
      chooseView('day')
    },
    [chooseView],
  )

  // One title, drawn at the head of the sidebar on a wide calendar and in the header row when the
  // sidebar folds away; CSS shows exactly one.
  const titleNode = (
    <SuiteTitle
      view={view}
      cursor={cursor}
      todayYm={todayYm}
      minYm={minYm}
      maxYm={maxYm}
      meta={titleMeta(props.zoneLabel, props.upcomingCount ?? 0)}
      counts={monthCounts}
      jumpOpen={jumpOpen}
      onJump={setJumpOpen}
      onPickMonth={(ym) => {
        if (view === 'month') goToMonth(ym)
        else setCursor(ym === todayYm ? todayKey : `${ym}-01`)
      }}
      needs={props.needs ?? null}
    />
  )

  return (
    <CohostProvider api={cohost.api}>
    <div className="cal-box" ref={box}>
    <div
      className="cal-suite"
      data-view={view}
      data-details={sel ? 'open' : 'closed'}
      data-rail={railOpen ? 'open' : 'closed'}
    >
      <aside className="cal-rail fq-panel" aria-label="Calendar sidebar">
        <SuiteRail
          data={plannerData}
          ctx={ctx}
          hidden={hidden}
          activeYm={activeYm}
          cursor={cursor}
          sel={sel}
          dnd={dnd}
          onToggleLayer={toggleLayer}
          onPickDay={pickDay}
          onSelect={select}
          onAdd={openAdd}
          title={titleNode}
        />
      </aside>

      <div className="cal-main">
        <SuiteHeader
          title={titleNode}
          view={view}
          onView={chooseView}
          onPage={page}
          onToday={goToday}
          onRail={() => setRailOpen(true)}
          onAsk={openCommand}
          onSettings={openSettings}
          slug={slug}
          teamRoomHref={props.teamRoomHref ?? null}
          home={props.home}
        />
        {moves.history}
        <div className="cal-view">
          {view === 'month' ? (
            <SuiteMonth
              data={plannerData}
              ctx={ctx}
              sel={sel}
              notes={dayNotes}
              sky={sky}
              openYm={activeYm}
              minYm={minYm}
              maxYm={maxYm}
              request={request}
              dnd={dnd}
              onActiveMonth={onActiveMonth}
              onSelect={(ref) => select(ref)}
              onMore={showMore}
              onOpenDay={openDay}
              onQuick={askQuick}
            />
          ) : view === 'agenda' ? (
            <SuiteAgenda data={plannerData} ctx={ctx} sel={sel} cursor={cursor} focusDay={focusDay} dnd={dnd} onSelect={(ref) => select(ref)} />
          ) : (
            <SuiteWeek
              data={plannerData}
              ctx={ctx}
              sel={sel}
              cursor={cursor}
              days={view === 'week' ? 7 : 1}
              nowMin={nowMin}
              sky={sky}
              dnd={dnd}
              zoneShort={props.zoneShort ?? ''}
              onQuick={askQuick}
              onSelect={(ref) => select(ref)}
              onOpenDay={view === 'week' ? openDay : undefined}
              onMore={showMore}
            />
          )}
        </div>
      </div>

      <aside className="cal-details fq-panel" aria-label="Details" hidden={!sel}>
        {sel ? (
          <SuiteDetails
            sel={sel}
            data={plannerData}
            ctx={ctx}
            actions={detailsActions}
            say={moves.say}
            onSelect={select}
            onClose={() => setSel(null)}
            planHref={(planId) => plansPlaceHref(props.slug, { plan: planId })}
            slug={slug}
          />
        ) : null}
      </aside>

      <div className="cal-scrim" onClick={() => (railOpen ? setRailOpen(false) : setSel(null))} aria-hidden />

      {moves.layer}
      {cohost.layer}

      {sheet === 'pencil' ? (
        <SuitePencil
          today={todayKey}
          items={data.items}
          startDay={seed.day}
          startTitle={seed.title}
          onClose={() => setSheet(null)}
          onSubmit={async (input) => {
            const failed = await make.pencil(input)
            if (failed) return failed
            setSheet(null)
            const first = input.dates[0]
            if (view === 'month') goToMonth(first.slice(0, 7))
            setCursor(first)
            return null
          }}
        />
      ) : null}
      {sheet === 'command' ? (
        <SuiteCommand
          today={todayKey}
          timeZone={props.timeZone ?? HOME_TZ}
          views={SUITE_TABS}
          plans={data.plans}
          items={data.items}
          onRun={runCommand}
          onClose={() => setSheet(null)}
          vera={canEdit}
        />
      ) : null}
      {sheet === 'vera' && canEdit ? (
        <SuiteSheet title="Ask Vera" line="She proposes. Nothing changes until you accept." onClose={() => setSheet(null)}>
          <VeraCalendarBox
            slug={slug}
            year={Number(activeYm.slice(0, 4))}
            month1={Number(activeYm.slice(5, 7))}
            plans={data.plans}
            events={data.items}
            spaceTimeZone={props.storedZone ?? null}
            initialAsk={veraAsk}
            defaultOpen
          />
        </SuiteSheet>
      ) : null}
      {sheet === 'settings' ? (
        <SuiteSettings
          slug={slug}
          canEdit={canEdit}
          timeZone={props.storedZone ?? null}
          skyOn={props.skyOn ?? sky.length > 0}
          notes={dayNotes}
          publicFeedUrl={props.httpsUrl}
          teamFeedUrl={teamFeedUrl}
          webcalUrl={props.webcalUrl}
          brandName={brandName}
          syncOn={!!props.syncOn}
          say={moves.say}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {quick ? (
        <SuiteQuick
          day={quick.day}
          startMin={quick.startMin}
          x={quick.x}
          y={quick.y}
          box={quick.box}
          onClose={() => setQuick(null)}
          onMore={(title, day) => openPencil({ day, title })}
          onAdd={async (input) => {
            const failed = await make.quick({ ...input, durMin: 60 })
            if (!failed) setQuick(null)
            return failed
          }}
        />
      ) : null}
    </div>
    </div>
    </CohostProvider>
  )
}
