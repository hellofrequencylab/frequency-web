'use client'

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import Link from 'next/link'
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MapPin,
  ArrowUpRight,
  CalendarDays,
  Users,
  Plus,
  Pencil,
} from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { buttonClasses } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  monthLabel,
  addMonth,
  calendarChrome,
  cellFloorClass,
  SHORT_MONTH_LABELS,
} from '@/lib/events/calendar-grid'
import { MonthGridWeekdays, monthGridWeeks, type MonthGridDay } from '@/components/calendar/month-grid'
import { CalendarLayerChips, CalendarViewSwitch, MonthJumpPanel, countByMonthKey, monthCount } from '@/components/events/calendar-chrome'
import { eventCoverFocusStyle } from '@/lib/events/cover-focus'
import { IconButton } from '@/components/ui/icon-button'
import { CalendarRepeatsStrip } from '@/components/events/calendar-repeats-strip'
import type { CalendarRepeatSeries } from '@/lib/events/calendar-repeats'
import {
  calendarPresentation,
  calendarPrintsWord,
  calendarWord,
  isNarrowGrid,
  NARROW_GRID_WIDTH,
  type CalendarAudience,
  type CalendarLayerKey,
} from '@/lib/calendar/registry'
import { StatusChip } from '@/components/admin/status'
import { spanDayKeys } from '@/lib/calendar/entries'
import { notesForDay, type DayNote } from '@/lib/calendar/day-notes'
// TYPE ONLY, and that is load-bearing: astro-markers.ts pulls astronomy-engine, which is 116 KB
// minified in the browser build. A type import is erased at build time, so nothing follows it here.
import type { AstroMarker as SkyMarker } from '@/lib/calendar/astro-markers'
import { monthKey } from '@/lib/calendar/month-window'
import { dayForKey, isWeekendDay } from '@/lib/calendar/day-grid-nav'
import {
  EMPTY_MONTH_ITEMS,
  EMPTY_MONTH_KEYS,
  monthDidNotLoad,
  monthFromKey,
  withMonth,
  withoutMonth,
} from '@/lib/calendar/month-requests'
import { stackDay } from '@/lib/calendar/sunday-stack'
import {
  bandAround,
  bandContains,
  bandKeys,
  extendBand,
  scrollBounds,
  topmostBand,
  type MonthBand,
} from '@/lib/calendar/month-band'
import { shortDateLabel } from '@/lib/calendar/short-date'
import { useMonthGestures } from './use-month-gestures'
import { DAY_CELL_ATTR, useDateMove } from './use-date-move'
import { withMovedDay, type EntryMove } from '@/lib/calendar/date-move'
import { isDayBand, bandEdges } from '@/lib/calendar/item'
import type { CalendarEvent } from '@/lib/calendar/item'

export type { CalendarEvent } from '@/lib/calendar/item'

// The month-grid calendar (Events EC2, upgraded by ADR-1385). Renders a Space's (or the platform's)
// calendar items on a month grid or a list. Every mount gets the same navigation:
//   · arrows, a Today button that stays put (disabled while the current month is showing, so a
//     keyboard user never loses the control under their focus), and a month-and-year jump behind
//     the month title
//   · PageUp / PageDown for a month, Shift for a year, anywhere inside the calendar
//   · ArrowLeft / ArrowRight step a month when the calendar itself is focused
//   · Escape closes the month-and-year jump
//   · a sideways trackpad swipe or a touch swipe (and, where the mount opts in, the vertical wheel)
//     through components/events/use-month-gestures.ts
// FOCUS NEVER DROPS TO THE BODY (LIVE-469): Today, a month picked in the jump panel and Escape on
// that panel all land focus on the month title button, the one control that is always there and
// that reads the month just shown.
// A mount that passes `loadMonth` fetches each month it has not loaded yet, so browsing back or far
// forward is never a falsely empty grid: a fetch that fails says so above the grid, with a retry,
// instead of quietly showing an empty month. The LIST is a list on the left and a preview of the selected
// item on the right once the calendar itself is wide enough (a container query, because these pages
// sit beside the rail); narrower, a row opens the same popup as the grid. Items carry a `layer`
// (lib/calendar/registry.ts): public events, and on the staff calendar the private layers. Pure grid
// math lives in lib/events/calendar-grid. Tokens only, no hardcoded colors.

/** Format an absolute instant in the VIEWER's local zone with native Intl. Null on a bad instant. */
function viewerZoneLabel(instantIso: string | null): string | null {
  if (!instantIso) return null
  const d = new Date(instantIso)
  if (Number.isNaN(d.getTime())) return null
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(d)
  } catch {
    return null
  }
}

/** The viewer's local calendar day as YYYY-MM-DD (the "today" ring). */
function localToday(): string {
  try {
    return new Date().toLocaleDateString('en-CA')
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

const SHORT_MONTHS = SHORT_MONTH_LABELS

// THE 360px RULE, as behaviour (LIVE-470). At NARROW_GRID_WIDTH a day cell is about 46px wide, so
// the chip prints the registry's SHORT word instead of the full one. A media query rather than a
// resize listener: one matcher per calendar, no layout read, nothing on the scroll path. Read
// through useSyncExternalStore, so the viewport stays an EXTERNAL store and no effect writes state.
const NARROW_QUERY = `(max-width: ${NARROW_GRID_WIDTH}px)`

function subscribeNarrowGrid(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(NARROW_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function readNarrowGrid(): boolean {
  if (typeof window === 'undefined') return false
  if (typeof window.matchMedia === 'function') return window.matchMedia(NARROW_QUERY).matches
  // No media queries here. Measure the width itself rather than give up on the rule.
  return isNarrowGrid(window.innerWidth)
}

/** The server cannot know the viewport, so it renders the FULL word and hydration corrects it. A
 *  chip that is briefly too wide is the safe half of that trade; one with no word is not. */
const serverNarrowGrid = () => false

function useNarrowGrid(): boolean {
  return useSyncExternalStore(subscribeNarrowGrid, readNarrowGrid, serverNarrowGrid)
}
const itemKey = (ev: CalendarEvent) => `${ev.slug}|${ev.dayKey}`

/**
 * THE ONE PLACE THAT SAYS A MONTH DID NOT LOAD. Extracted so the sentence, the alert role and the
 * retry exist once (LIVE-528): the continuous scroll this grid is heading for can have more than one
 * month in the air, and a sentence written out per site is a sentence that drifts per site.
 * `role="alert"` because it replaces content the reader asked for; the retry lives INSIDE the line,
 * so the control that fixes the problem is the thing being announced.
 */
function MonthLoadError({
  year,
  month1,
  onRetry,
}: {
  year: number
  month1: number
  onRetry: () => void
}) {
  return (
    <p role="alert" data-calendar-load-error className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-body-sm text-danger">
      <span>{monthLabel(year, month1)} did not load.</span>
      <button type="button" onClick={onRetry} className={buttonClasses('secondary', 'sm')}>
        Try again
      </button>
    </p>
  )
}

/** THE GRID ROLE around the weekday header and the weeks, only when the host asked for a day grid.
 *  A fragment otherwise, so every other mount's DOM is exactly what it was. */
function DayGridFrame({ on, label, fill, children }: { on: boolean; label: string; fill: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>
  return (
    <div role="grid" aria-label={label} className={cn(fill && 'flex min-h-0 flex-1 flex-col')}>
      {children}
    </div>
  )
}

/** How close to either end of the scroller the reader has to be before the band grows there, in
 *  px. Two of these is comfortably less than one month band, so growth stays a month ahead. */
const EXTEND_PX = 400
/** How long the scroll has to be quiet before the anchor it landed on is reported. */
const SCROLL_QUIET_MS = 150

export function EventCalendar({
  events,
  eventOrigin = '',
  initialYear,
  initialMonth1,
  monthPinned = false,
  initialView = 'grid',
  onSelectEvent,
  repeats,
  loadMonth,
  wheelPaging = false,
  swipePaging = true,
  layers,
  onCreateAt,
  onEditEntry,
  refreshKey = 0,
  dayNotes,
  skyMarkers,
  onPickDate,
  onMoveEntry,
  moveNotice,
  month,
  onMonthChange,
  view: viewProp,
  onViewChange,
  hiddenLayers: hiddenLayersProp,
  onHiddenLayersChange,
  fill = false,
  monthFlow = 'page',
  hostChrome = false,
  hostViewSwitch = false,
  audience = 'member',
  dayGrid = false,
  todayKey,
  onMonthItems,
}: {
  events: CalendarEvent[]
  /** Absolute app origin when embedded on a separate website host. */
  eventOrigin?: string
  initialYear: number
  initialMonth1: number
  /** The link named this month (`?y=&m=`), so the browser must not move it to the viewer's current
   *  month. Absent, the grid opens on the viewer's current month (lib/calendar/open-month.ts). */
  monthPinned?: boolean
  /** Which view opens first: the month grid (default) or the list. */
  initialView?: 'grid' | 'list'
  /** The series behind the Repeats strip (LIVE-081). Scope today is /events/calendar. */
  repeats?: CalendarRepeatSeries[]
  /** When set, opening an EVENT calls this instead of the built-in popup (the host owns the popup). */
  onSelectEvent?: (ev: CalendarEvent) => void
  /** Fetch one month's items the page did not load. Absent = the page's own set is everything. */
  loadMonth?: (year: number, month1: number) => Promise<CalendarEvent[]>
  /** Let the VERTICAL wheel page months over the grid (the staff calendar in the console only). */
  wheelPaging?: boolean
  /** Let a sideways wheel or a touch swipe page months. On everywhere but the Space page's staff
   *  grid, which pages by its buttons only (PROG-CAL12). */
  swipePaging?: boolean
  /** Layers the viewer can toggle. Shown when two or more are passed. */
  layers?: CalendarLayerKey[]
  /** Staff: start a new private entry on a day. */
  onCreateAt?: (dayKey: string) => void
  /** Staff: edit a private entry. */
  onEditEntry?: (item: CalendarEvent) => void
  /** Bump to drop every fetched month (after a save changed what they hold). */
  refreshKey?: number
  /** Quiet per-day labels ("Quiet hours", "Flex day"), ADR-1386. */
  dayNotes?: DayNote[]
  /** THE SKY (LIVE-526): new and full moons, and the day the Sun enters a sign. Computed on the
   *  SERVER over a window wider than the opening month and handed down whole, which is why there is
   *  no loader for them and why `loadMonth`'s signature is untouched. That is a size decision, not a
   *  style one: astronomy-engine is 116 KB minified in the browser build, and a 26-month window of
   *  markers is 9.3 KB of JSON, so computing them here would put the library on every phone that
   *  opens a Space calendar. Empty or absent means the Space has not opted in. */
  skyMarkers?: readonly SkyMarker[]
  /** Staff: keep this candidate date of a pencil and drop its siblings. */
  onPickDate?: (item: CalendarEvent) => void
  /** MOVING A DATE BY HAND (PROG-CAL15), the console's edit and nowhere else's. Passed, every chip
   *  can be dragged onto another day and a focused chip moves with Shift and an arrow; absent, the
   *  grid is click-to-open exactly as it always was. The grid never writes: it hands the host a
   *  planned move (or a refusal, with the line to show) and the host takes it to the move seam. */
  onMoveEntry?: (move: EntryMove) => void
  /** The one line the host has to say about the last move, announced here because this is where the
   *  move happened. The console shows the same sentence in its header. */
  moveNotice?: string | null
  /** CONTROLLED MONTH (PROG-CAL12). When the host passes `month`, the grid shows that month and reports
   *  every step, jump and Today through `onMonthChange` instead of keeping the month itself, so a
   *  header outside the grid (the Calendar console's Prev / Today / Next, its agenda, its keys) and
   *  the grid always agree. Absent, the grid owns its month as it always has. */
  month?: { year: number; month1: number }
  onMonthChange?: (next: { year: number; month1: number }) => void
  /** CONTROLLED VIEW AND CONTROLLED LAYERS (LIVE-485), the same shape `month` already has. The
   *  Calendar console's header draws the grid / list switcher and the layer chips now, so the host
   *  has to hold what they toggle; absent, the grid keeps both itself exactly as it always has. */
  view?: 'grid' | 'list'
  onViewChange?: (next: 'grid' | 'list') => void
  hiddenLayers?: ReadonlySet<CalendarLayerKey>
  onHiddenLayersChange?: (next: ReadonlySet<CalendarLayerKey>) => void
  /** Stretch to the host's height: the week rows share whatever is left below the header, so a
   *  full-viewport mount (the console) is a wall of days rather than a card with a gap under it.
   *  A day with more items than its share can show scrolls inside its own cell. */
  fill?: boolean
  /** HOW THE MONTHS FLOW (LIVE-530, owner ask 2026-09-27: "make it so the calendar infinitely
   *  scrolls through that section instead of flipping pages"). `page`, the default, is one month
   *  at a time: every step, jump and Today replaces the month, with the slide. `scroll` draws a
   *  BAND of months under one scroller, clearly headed, grows the band one month at a time toward
   *  the reader, and reads the anchor month back off the scroll position.
   *
   *  🔴 `month` / `onMonthChange` KEEP EXACTLY ONE MEANING IN BOTH MODES: the anchor month. Under
   *  `scroll` the grid additionally scrolls to it and additionally reports it from the scroll
   *  position, which is what lets a host's month title, agenda, paging and jump work unchanged.
   *  Applies to the grid view only; the List is already a continuous chronological scroll. The
   *  default leaves every mount that does not ask for it exactly as it was. */
  monthFlow?: 'page' | 'scroll'
  /** THE HOST DRAWS THE MONTH (PROG-CAL13, corrected by LIVE-475). The month label and the Prev /
   *  Today / Next cluster come off, because the host's own header already carries both: inside the
   *  Calendar console the page was paying for each of them twice and the month itself was cut off
   *  partway through the fourth week. The grid / list switcher and the month-and-year jump STAY,
   *  because no host draws either of them and dropping them left the console a dead end (see THE
   *  CHROME THE HOST CANNOT DRAW, below). The filters, the failed-month line and every key stay too.
   *  On the page, where nothing else owns them, this is off and the grid draws its full header. */
  hostChrome?: boolean
  /** The host draws the grid / list switcher itself, so this grid does not (LIVE-490). */
  hostViewSwitch?: boolean
  /** Who is reading (lib/calendar/registry.ts). The staff calendar passes `team`, so a published
   *  date reads "Production" there and "Event" on a member-facing mount. docs/NAMING.md draws that
   *  line; the colour and the form are the same row of the registry either way. */
  audience?: CalendarAudience
  /** THE DAY GRID (the Frequency calendar planner). The month becomes an ARIA grid: weeks are rows,
   *  days are cells with one roving tab stop, the arrow keys move between days (Home / End to the
   *  week's ends, crossing into the next or previous month), Enter or a click on a day's empty space
   *  calls `onCreateAt`, and each day carries `data-day-*` marks (past, weekend, today, outside the
   *  month) for the host's sheet to shade. Off, the grid is exactly what it always was. Paged flow
   *  only: the month scroll has no single month for the keys to stand in. */
  dayGrid?: boolean
  /** The host's today as a day key in the Space's zone, so the today ring and the past shading are
   *  the same on the server and in the browser. Absent, the viewer's own day decides as before. */
  todayKey?: string
  /** Everything on hand for the month showing, hidden layers included, whenever it changes: what a
   *  host counts its layer chips from. */
  onMonthItems?: (items: CalendarEvent[]) => void
}) {
  const [internalMonth, setInternalMonth] = useState({ year: initialYear, month1: initialMonth1 })
  const narrowGrid = useNarrowGrid()
  const { year, month1 } = month ?? internalMonth
  const [selected, setSelected] = useState<CalendarEvent | null>(null)
  const [inViewerTz, setInViewerTz] = useState(false)
  const [internalView, setInternalView] = useState<'grid' | 'list'>(initialView)
  const view = viewProp ?? internalView
  const setView = useCallback(
    (next: 'grid' | 'list') => {
      setInternalView(next)
      onViewChange?.(next)
    },
    [onViewChange],
  )
  const [activeSeries, setActiveSeries] = useState<string | null>(null)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [jumpYear, setJumpYear] = useState(initialYear)
  const [internalHiddenLayers, setInternalHiddenLayers] = useState<ReadonlySet<CalendarLayerKey>>(new Set())
  const hiddenLayers = hiddenLayersProp ?? internalHiddenLayers
  const toggleLayer = useCallback(
    (key: CalendarLayerKey) => {
      const next = new Set(hiddenLayers)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      setInternalHiddenLayers(next)
      onHiddenLayersChange?.(next)
    },
    [hiddenLayers, onHiddenLayersChange],
  )
  const [previewKey, setPreviewKey] = useState<string | null>(null)
  const [slide, setSlide] = useState<'next' | 'prev' | null>(null)
  // The slide follows the month actually shown, whoever changed it (the arrows here, a swipe, or a
  // controlling host), so a console key press eases in the same way a click on the grid's arrows does.
  const shownKey = monthKey(year, month1)
  // The month the PAGE rendered on the server: the one month the requester never fetches.
  const initialKey = monthKey(initialYear, initialMonth1)
  const [seenKey, setSeenKey] = useState(shownKey)
  // ── THE CONTINUOUS MONTH SCROLL (LIVE-530) ──────────────────────────────────────────────────
  // Under `scroll` the grid holds a BAND of months (lib/calendar/month-band.ts) on one scroller.
  // `landed` is the last anchor the SCROLL POSITION itself derived, so the anchor-to-scroll path
  // below can tell a month the reader scrolled to (already in view: do nothing) from one a control
  // handed in (Prev, Next, Today, the jump, a key: scroll there). That pair of skips is what breaks
  // the feedback loop between the two directions; neither path ever calls the other.
  const scroll = monthFlow === 'scroll'
  const [landed, setLanded] = useState<string | null>(null)
  const [anchorTarget, setAnchorTarget] = useState<{ key: string; n: number } | null>(() =>
    scroll ? { key: shownKey, n: 0 } : null,
  )
  const [band, setBand] = useState<MonthBand>(() => bandAround(shownKey))
  if (seenKey !== shownKey) {
    // No slide under the scroll: the months are all in the tree and the scroller moves instead.
    setSlide(scroll ? null : shownKey > seenKey ? 'next' : 'prev')
    setSeenKey(shownKey)
    if (scroll && shownKey !== landed) setAnchorTarget((cur) => ({ key: shownKey, n: (cur?.n ?? 0) + 1 }))
  }
  // Explicit navigation is never clamped: an anchor outside the band re-centres the band on it.
  if (scroll && !bandContains(band, shownKey)) setBand(bandAround(shownKey))
  const bandList = useMemo(() => bandKeys(band), [band])
  // Where automatic extension stops: the events window's two edges (ADR-1536), from today.
  const bounds = useMemo(() => scrollBounds(localToday()), [])

  // Months fetched through loadMonth, keyed 'YYYY-MM'. The page's initial month is already on hand.
  const [fetched, setFetched] = useState<ReadonlyMap<string, CalendarEvent[]>>(EMPTY_MONTH_ITEMS)
  // EVERY month in flight, and EVERY month whose fetch failed, each keyed 'YYYY-MM' (LIVE-528).
  // Both used to be single values, which meant one month at a time: a second request overwrote the
  // first one's answer. For `failed` that lost a real answer rather than a status -- see the header
  // of lib/calendar/month-requests.ts -- and a failed month could never be retried once the reader
  // paged past it. A failure line (with Try again) is the difference between "nothing this month"
  // and "the month never arrived", so it has to survive the next month's success.
  const [loadingKeys, setLoadingKeys] = useState<ReadonlySet<string>>(EMPTY_MONTH_KEYS)
  const [failedKeys, setFailedKeys] = useState<ReadonlySet<string>>(EMPTY_MONTH_KEYS)
  const requested = useRef(new Set<string>())
  // Whether this mount is still in the document. Every setter below is guarded by it, and NOTHING
  // ELSE cancels a request: see the requester.
  const alive = useRef(true)
  const rootRef = useRef<HTMLDivElement>(null)
  const monthButtonRef = useRef<HTMLButtonElement>(null)
  const popupTitleId = useId()
  // Dates this grid has moved and the server has not confirmed yet: entry id -> its new day.
  // Dropped with the fetched months, because the same `refreshKey` bump is the host saying the
  // answer is on the server now (PROG-CAL15).
  const [heldMoves, setHeldMoves] = useState<ReadonlyMap<string, string>>(new Map())
  const [cacheEpoch, setCacheEpoch] = useState(refreshKey)
  if (cacheEpoch !== refreshKey) {
    // A save changed what fetched months hold: drop them (render-time state reset, no effect cascade).
    // The answers ABOUT those months go with them: a failure line for a month that is about to be
    // refetched is stale, and so is a Loading for a request whose result is no longer wanted. The
    // empties are the shared constants, so a second pass through this branch is a no-op.
    setCacheEpoch(refreshKey)
    setFetched(EMPTY_MONTH_ITEMS)
    setFailedKeys(EMPTY_MONTH_KEYS)
    setLoadingKeys(EMPTY_MONTH_KEYS)
    if (heldMoves.size > 0) setHeldMoves(new Map())
  }

  useEffect(() => {
    requested.current.clear()
  }, [refreshKey])

  useEffect(() => {
    // The server cannot know the browser's calendar day, and a tab can sit open past the end of
    // the month it rendered. Unless the link named the month, open on the viewer's current one.
    if (monthPinned) return
    const local = todayKey ?? localToday()
    const localYear = Number(local.slice(0, 4))
    const localMonth1 = Number(local.slice(5, 7))
    if (!localYear || !localMonth1 || (localYear === initialYear && localMonth1 === initialMonth1)) return
    const timer = window.setTimeout(() => {
      setInternalMonth({ year: localYear, month1: localMonth1 })
      onMonthChange?.({ year: localYear, month1: localMonth1 })
      setJumpYear(localYear)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [initialYear, initialMonth1, onMonthChange, monthPinned, todayKey])

  // THE MOUNT IS WHAT ENDS A REQUEST, NOT THE MONTH (LIVE-528, a deliberate behaviour change).
  // The loader used to live in an effect keyed on the shown month, so its cleanup ran on every step
  // and forgot any request that had not arrived yet. With one month in flight that was tidy. With
  // several it is wrong: a month that scrolled out of view scrolls back in, and forgetting it means
  // refetching it on every wobble of the viewport. So nothing but UNMOUNT ends a request now.
  // The FAILURE path still forgets its own key -- that is what Try again and coming back rely on.
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  /** Fetch one month unless it is already on hand, already asked for, or the month the page shipped.
   *  Keyed by month, so calling it for several months starts several requests and each one's answer
   *  lands under its own key. */
  const ensureMonth = useCallback(
    (key: string) => {
      if (!loadMonth) return
      // The page already rendered its opening month from `events`; only a refresh makes it a fetch.
      if (key === initialKey && refreshKey === 0) return
      const asked = requested.current
      if (asked.has(key)) return
      const parts = monthFromKey(key)
      if (!parts) return
      asked.add(key)
      setLoadingKeys((cur) => withMonth(cur, key))
      setFailedKeys((cur) => withoutMonth(cur, key))
      loadMonth(parts.year, parts.month1)
        .then((items) => {
          if (alive.current) setFetched((cur) => new Map(cur).set(key, items))
        })
        .catch(() => {
          // Forget THIS request so Try again (or coming back) fetches it, and say so: an empty grid
          // that is really a failed fetch is the one thing this component promises never to show.
          asked.delete(key)
          if (alive.current) setFailedKeys((cur) => withMonth(cur, key))
        })
        .finally(() => {
          if (alive.current) setLoadingKeys((cur) => withoutMonth(cur, key))
        })
    },
    [loadMonth, initialKey, refreshKey],
  )

  // The months this mount wants on hand: the month on screen, or under the scroll every month of
  // the band. Memoised on the joined string rather than the array, so the effect below fires when
  // the LIST changes and not when its identity does.
  const visibleSig = scroll ? bandList.join(',') : shownKey
  const visibleKeys = useMemo(() => visibleSig.split(','), [visibleSig])

  useEffect(() => {
    // Fetching a month IS synchronising with an external system, and the Loading a reader hears has
    // to be set in the same tick the request leaves. The effect it replaced set the same state the
    // same way; what is new is only that the setters moved behind `ensureMonth`, which is what the
    // rule can no longer see through.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    for (const key of visibleKeys) ensureMonth(key)
  }, [visibleKeys, ensureMonth])

  const select = useCallback(
    (ev: CalendarEvent) => {
      if (onSelectEvent && (ev.layer ?? 'events') === 'events') onSelectEvent(ev)
      else setSelected(ev)
    },
    [onSelectEvent],
  )

  const today = useMemo(() => todayKey ?? localToday(), [todayKey])
  const todayYear = Number(today.slice(0, 4))
  const todayMonth1 = Number(today.slice(5, 7))
  const onCurrentMonth = year === todayYear && month1 === todayMonth1

  const goTo = useCallback(
    (next: { year: number; month1: number }) => {
      setInternalMonth(next)
      onMonthChange?.(next)
    },
    [onMonthChange],
  )
  const step = useCallback((delta: number) => goTo(addMonth(year, month1, delta)), [goTo, year, month1])

  /** Where focus lands after Today, a month picked in the jump panel and Escape on that panel
   *  (LIVE-469: it must never fall to the body). The month title is that anchor, and when the host
   *  draws the title instead the calendar itself takes it: it is `tabIndex={0}` and reads "Calendar". */
  const focusMonthAnchor = useCallback(() => {
    ;(monthButtonRef.current ?? rootRef.current)?.focus()
  }, [])

  const gridRef = useRef<HTMLDivElement>(null)
  useMonthGestures(gridRef, step, { vertical: wheelPaging, horizontal: swipePaging, remountKey: view })

  // ── THE SCROLLER'S THREE JOBS (LIVE-530): growing the band, anchor → scroll, scroll → anchor. ──
  // A prepend in flight, with the scroller's height and position from before it, so the reader's
  // place can be kept once the new band is on top.
  const extending = useRef<{ before: number; top: number } | null>(null)
  const extend = useCallback(
    (end: 'back' | 'forward') => {
      const next = extendBand(band, end, bounds)
      if (next === band) return // at the events window's edge: the terminal band says so
      if (end === 'back') {
        if (extending.current) return
        const s = gridRef.current
        extending.current = s ? { before: s.scrollHeight, top: s.scrollTop } : null
      }
      setBand(next)
    },
    [band, bounds],
  )
  const onScroll = useCallback(() => {
    const s = gridRef.current
    // A scroller with no layout (jsdom, a hidden panel) has nothing to measure and asks for nothing.
    if (!s || s.clientHeight === 0) return
    if (s.scrollTop < EXTEND_PX) extend('back')
    else if (s.scrollHeight - s.clientHeight - s.scrollTop < EXTEND_PX) extend('forward')
  }, [extend])

  // ANCHOR → SCROLL. After a commit that set a target (a month a control handed in, or the mount),
  // the anchor's band goes to the top of the scroller. scrollTop on the known node, never
  // scrollIntoView (see the scroller's own note). A month the scroll position itself derived sets
  // no target, so scrolling never scrolls.
  useLayoutEffect(() => {
    if (!scroll || !anchorTarget) return
    const s = gridRef.current
    const block = s?.querySelector<HTMLElement>(`[data-calendar-month-band="${anchorTarget.key}"]`)
    if (!s || !block) return
    s.scrollTop = block.offsetTop
  }, [scroll, anchorTarget])

  // A PREPEND KEEPS THE READER'S PLACE. The band that appeared above pushed everything down by its
  // own height, so the scroller moves by exactly that much in the same frame, before paint.
  useLayoutEffect(() => {
    const pending = extending.current
    const s = gridRef.current
    if (!pending || !s) return
    extending.current = null
    s.scrollTop = pending.top + (s.scrollHeight - pending.before)
  }, [band])

  // A SCROLLER SHORTER THAN ITS VIEWPORT CANNOT SCROLL, so it could never ask for more: grow it
  // forward until it can, bounded like every other extension.
  useEffect(() => {
    if (!scroll) return
    const s = gridRef.current
    if (!s || s.clientHeight === 0) return
    if (s.scrollHeight - s.clientHeight < EXTEND_PX) extend('forward')
  }, [scroll, band, extend])

  // SCROLL → ANCHOR. A banded IntersectionObserver over the scroller (the page-contents idiom): the
  // band crossing the line 8% to 18% down the viewport is the anchor, the EARLIEST of several wins
  // (monotone in scrollTop, lib/calendar/month-band.ts), and it is reported once the scroll has been
  // quiet for SCROLL_QUIET_MS.
  //
  // 🔴 THE QUIET IS A CORRECTNESS REQUIREMENT, NOT POLISH. The month label carries aria-live="polite"
  // (components/events/calendar-chrome.tsx, and exactly one copy is mounted). Under `page` the
  // anchor changes once per deliberate act; under a scroll it would change once per month CROSSED,
  // and a twelve-month flick would queue twelve announcements. One landing, one sentence.
  const settle = useRef((_key: string) => {})
  useEffect(() => {
    settle.current = (key: string) => {
      if (key === shownKey) return
      const parts = monthFromKey(key)
      if (!parts) return
      setLanded(key)
      goTo(parts)
    }
  })
  useEffect(() => {
    if (!scroll || typeof IntersectionObserver === 'undefined') return
    const s = gridRef.current
    if (!s) return
    const onLine = new Set<string>()
    let timer: number | null = null
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const key = (e.target as HTMLElement).dataset.calendarMonthBand
          if (!key) continue
          if (e.isIntersecting) onLine.add(key)
          else onLine.delete(key)
        }
        const top = topmostBand(onLine)
        if (!top) return
        if (timer !== null) window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          timer = null
          settle.current(top)
        }, SCROLL_QUIET_MS)
      },
      { root: s, rootMargin: '-8% 0px -82% 0px', threshold: 0 },
    )
    for (const el of s.querySelectorAll<HTMLElement>('[data-calendar-month-band]')) io.observe(el)
    return () => {
      io.disconnect()
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [scroll, bandList, view])

  /** The honest terminal band: what the scroll loads on its own, and how to go further. */
  const edgeLine = (end: 'floor' | 'ceiling') => {
    const parts = monthFromKey(end === 'floor' ? bounds.floorKey : bounds.ceilingKey)
    const name = parts ? monthLabel(parts.year, parts.month1) : ''
    return end === 'floor'
      ? `The calendar loads back to ${name} here. To look further back, jump to a month.`
      : `The calendar loads ahead to ${name} here. To plan further out, jump to a month.`
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (target.closest('input, textarea, select, [contenteditable="true"]')) return
    if (e.key === 'Escape' && jumpOpen) {
      e.preventDefault()
      setJumpOpen(false)
      focusMonthAnchor()
      return
    }
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault()
      const sign = e.key === 'PageDown' ? 1 : -1
      step(e.shiftKey ? sign * 12 : sign)
      return
    }
    // MONTHS RUN DOWN THE PAGE, NOT ACROSS (owner ask 2026-09-23). Down is the next month and Up is
    // the one before, matching the vertical wheel; Left and Right keep doing exactly what they did.
    // Only when the calendar itself holds focus, so arrowing between controls inside it is untouched.
    if (
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
      e.target === e.currentTarget
    ) {
      e.preventDefault()
      step(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1)
    }
  }

  // Every item on hand: the page's set plus fetched months, deduped (months overlap at their edges).
  // Every item on hand, hidden layers included: what a host counts its chips from (`onMonthItems`).
  const everything = useMemo(() => {
    const seen = new Set<string>()
    const out: CalendarEvent[] = []
    for (const ev of [...events, ...[...fetched.values()].flat()]) {
      const k = itemKey(ev)
      if (seen.has(k)) continue
      seen.add(k)
      const held = ev.entryId ? heldMoves.get(ev.entryId) : undefined
      out.push(held ? withMovedDay(ev, held) : ev)
    }
    return out
  }, [events, fetched, heldMoves])
  const all = useMemo(() => everything.filter((ev) => !hiddenLayers.has(ev.layer ?? 'events')), [everything, hiddenLayers])

  // The month showing, told to a host that counts it. A prop call, not a state write.
  useEffect(() => {
    if (!onMonthItems) return
    const from = `${shownKey}-01`
    const to = `${shownKey}-31`
    onMonthItems(everything.filter((ev) => ev.dayKey <= to && (ev.endDayKey ?? ev.dayKey) >= from))
  }, [everything, shownKey, onMonthItems])

  // MOVING A DATE BY HAND (PROG-CAL15). Off unless the host passed `onMoveEntry`. A planned move is
  // held here on the way past, so the chip is on its new day in the same frame the person let go of
  // it, and a second Shift press is measured from where the date now is.
  const handleMove = useCallback(
    (planned: EntryMove) => {
      if (planned.ok) setHeldMoves((cur) => new Map(cur).set(planned.entryId, planned.toDayKey))
      onMoveEntry?.(planned)
    },
    [onMoveEntry],
  )
  // 🔴 UNDER THE SCROLL THERE IS NO "OTHER MONTH" (LIVE-530). planEntryMove refuses a target outside
  // the shown month with "Open that month first"; under a scroll October IS open, three inches below
  // September, so that sentence would be false and the most obvious drag in the new grid refused.
  // The planner is handed no shown month there, and a move across a band boundary is an ordinary
  // move. What makes that safe is that a padded day is a PLACEHOLDER under the scroll (see the
  // cell): each date has exactly one owning cell and one copy of each chip, so the drop ring paints
  // in one place and post-move focus finds one chip.
  const move = useDateMove(onMoveEntry ? handleMove : undefined, scroll ? null : { year, month1 }, rootRef, all)

  const series = useMemo(() => repeats ?? [], [repeats])
  const pendingByDay = useMemo(() => {
    const map = new Map<string, CalendarRepeatSeries[]>()
    for (const s of series) {
      for (const key of s.pendingDayKeys) {
        const bucket = map.get(key)
        if (bucket) bucket.push(s)
        else map.set(key, [s])
      }
    }
    return map
  }, [series])

  // THE SKY, grouped once per render rather than scanned per cell. Pure data handed down from the
  // server (see the prop's comment): no computation happens here, which is what keeps
  // astronomy-engine out of this bundle.
  const skyByDay = useMemo(() => {
    const byDay = new Map<string, SkyMarker[]>()
    for (const m of skyMarkers ?? []) {
      const list = byDay.get(m.day)
      if (list) list.push(m)
      else byDay.set(m.day, [m])
    }
    return byDay
  }, [skyMarkers])

  const weeks = useMemo(() => monthGridWeeks(monthKey(year, month1)), [year, month1])
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const ev of all) {
      for (const key of spanDayKeys(ev.dayKey, ev.endDayKey)) {
        const bucket = map.get(key)
        if (bucket) bucket.push(ev)
        else map.set(key, [ev])
      }
    }
    return map
  }, [all])

  // ── THE DAY GRID'S KEYBOARD (`dayGrid`) ──────────────────────────────────────────────────────
  // One roving tab stop: the day last focused, else today when it is in this month, else the 1st.
  // An arrow past the grid's edge pages the month and focus follows onto the new month's cell once
  // it has rendered (the effect below), so a keyboard reader walks straight through October into
  // November without ever landing on the body.
  const [focusDay, setFocusDay] = useState<string | null>(null)
  const focusWanted = useRef(false)
  const inWeeks = (day: string) => weeks.some((w) => w.some((c) => c.date === day))
  const rovingDay =
    focusDay && inWeeks(focusDay) ? focusDay : today.slice(0, 7) === shownKey ? today : `${shownKey}-01`
  useEffect(() => {
    if (!focusWanted.current || !focusDay) return
    focusWanted.current = false
    rootRef.current?.querySelector<HTMLElement>(`[data-grid-day="${focusDay}"]`)?.focus()
  }, [focusDay, shownKey])
  const onDayKeyDown = (e: KeyboardEvent<HTMLDivElement>, day: string) => {
    // Only the day itself: a chip inside it keeps its own keys (Shift and an arrow moves a date).
    if (e.target !== e.currentTarget) return
    if ((e.key === 'Enter' || e.key === ' ') && onCreateAt) {
      e.preventDefault()
      onCreateAt(day)
      return
    }
    const next = dayForKey(day, e.key)
    if (!next) return
    e.preventDefault()
    if (!inWeeks(next)) goTo({ year: Number(next.slice(0, 4)), month1: Number(next.slice(5, 7)) })
    focusWanted.current = true
    setFocusDay(next)
  }

  // Items per month (by first day) for the jump panel's markers.
  const countByMonth = useMemo(() => countByMonthKey(all), [all])

  // THE LIST: everything on hand from the first day of the browsed month on, soonest first, grouped
  // by month. It follows the grid, so switching views keeps your place.
  const listFrom = `${monthKey(year, month1)}-01`
  const chronological = useMemo(
    () =>
      all
        .filter((ev) => (ev.endDayKey ?? ev.dayKey) >= listFrom)
        .sort((a, b) => {
          const ak = a.startInstantIso ?? `${a.dayKey}T00:00:00Z`
          const bk = b.startInstantIso ?? `${b.dayKey}T00:00:00Z`
          return a.dayKey < b.dayKey ? -1 : a.dayKey > b.dayKey ? 1 : ak < bk ? -1 : ak > bk ? 1 : 0
        }),
    [all, listFrom],
  )
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: CalendarEvent[] }[] = []
    for (const ev of chronological) {
      const k = ev.dayKey.slice(0, 7)
      const last = out[out.length - 1]
      if (last && last.key === k) last.items.push(ev)
      else out.push({ key: k, label: monthLabel(Number(k.slice(0, 4)), Number(k.slice(5, 7))), items: [ev] })
    }
    return out
  }, [chronological])

  const preview =
    chronological.find((ev) => itemKey(ev) === previewKey) ??
    chronological.find((ev) => (ev.endDayKey ?? ev.dayKey) >= today) ??
    chronological[0] ??
    null
  // Wide: the row fills the preview pane. Narrow (the pane is display:none): it opens the popup.
  const openFromList = (ev: CalendarEvent, row: HTMLElement) => {
    setPreviewKey(itemKey(ev))
    const pane = row.closest('[data-calendar-list]')?.querySelector('[data-calendar-pane]')
    const paneShown = !!pane && window.getComputedStyle(pane).display !== 'none'
    if (!paneShown) select(ev)
  }

  const showLayerToggles = (layers?.length ?? 0) > 1
  // What this grid draws for itself under a host that owns the chrome. Pure, and in
  // lib/events/calendar-grid.ts so it can be RUN rather than read (see the note there).
  const chrome = calendarChrome(hostChrome, hostViewSwitch)

  // THIS GRID'S OWN VIEW SWITCHER: the month grid, or the same calendar as a chronological list.
  // The markup is components/events/calendar-chrome.tsx, because the Calendar console's header
  // draws the very same control now and two copies of it would drift (LIVE-485).
  const viewSwitch = <CalendarViewSwitch view={view} onView={setView} />

  /** The week rows of one month. One month under `page`; every month of the band under `scroll`. */
  const renderWeeks = (rows: MonthGridDay[][]) =>
    rows.map((week) => (
              // 🔴 `min-h-0` IS WHY THE LAST WEEK IS ON SCREEN (owner report 2026-09-27: "I am unable
              // to see the fifth week on any month"). A column-flex item's automatic minimum size is
              // `min-height: auto`, i.e. its MIN-CONTENT height -- so `flex-1` alone did not let a
              // week row shrink, it only let one grow. Every row sat on the floor of its own content
              // (the day pill row, plus any band, plus a day note), five or six of those floors
              // exceeded the height the console hands the grid, and the overflow was CLIPPED by the
              // `overflow-hidden` on the gesture surface above. The bottom row rendered with its day
              // pills visible and its body cut off at the clip edge, on 5-row and 6-row months alike,
              // which is why the report says "any month". `flex-1` stays (the fill test reads it off
              // this className); `min-h-0` is what makes it mean share.
              <div key={week[0].date} role={dayGrid ? 'row' : undefined} className={cn('grid grid-cols-7 border-b border-border last:border-b-0', fill && 'min-h-0 flex-1', scroll && 'flex-none')}>
                {week.map((cell) => {
                  // A PADDED DAY IS A PLACEHOLDER UNDER THE SCROLL (LIVE-530). monthGridWeeks pads each
                  // month to whole weeks, so 2026-09-30 is a cell in BOTH the September and the
                  // October band. Drawn twice, a chip is two buttons with one name, a drop ring
                  // paints in two places and post-move focus can land on the copy a month away. So
                  // under the scroll only the band that OWNS a day draws its items, its note, its
                  // sky, its add button and its drop target; the padded cell keeps the muted day
                  // number and nothing else. Under `page` the padded days draw as they always did.
                  const owned = !scroll || cell.inMonth
                  const dayEvents = owned ? byDay.get(cell.date) ?? [] : []
                  const cancelled = dayEvents.filter((ev) => ev.isCancelled)
                  const liveEvents = dayEvents.filter((ev) => !ev.isCancelled)
                  const cards = liveEvents.filter((ev) => !ev.isLaterDate)
                  // Three at most in a cell that has a floor and sends the rest to the List; every one
                  // of them when the cell fills and scrolls its own overflow instead.
                  // 🔴 TWO KINDS, TWO PLACES (LIVE-491). A band owns whole days and rides the TOP
                  // of the square as one uniform line; a timed chip happens at a moment and stacks
                  // below it. The split is pure (lib/calendar/item.ts) so a probe can run it.
                  const bands = cards.filter(isDayBand)
                  const timed = cards.filter((ev) => !isDayBand(ev))
                  // The three-chip floor counts TIMED items only: a band is one line whatever the
                  // cell's height, and hiding a retreat behind "+2 more" is how a week of closure
                  // became invisible. Bands always draw.
                  const shown = fill ? timed : timed.slice(0, 3)
                  const dots = liveEvents.filter((ev) => ev.isLaterDate)
                  const pending = owned ? pendingByDay.get(cell.date) ?? [] : []
                  const isToday = cell.date === today
                  const dayNum = Number(cell.date.slice(8, 10))
                  const labels = owned && dayNotes?.length ? notesForDay(dayNotes, cell.date) : []
                  const sky = owned ? skyByDay.get(cell.date) : undefined
                  const isDropTarget = owned && move.dropDay === cell.date
                  return (
                    <div
                      key={cell.date}
                      // THE DAY IS THE TARGET (PROG-CAL15). The cell takes the drop, and says so
                      // while something is over it: a ring drawn INSIDE its own border, so the
                      // highlight never nudges a neighbour or reflows the week.
                      {...(owned ? { [DAY_CELL_ATTR]: cell.date } : {})}
                      data-drop-target={isDropTarget || undefined}
                      // THE DAY GRID (`dayGrid`): a cell with a name, one roving tab stop, and the
                      // marks the host's sheet shades. Every one of these is absent otherwise.
                      role={dayGrid ? 'gridcell' : undefined}
                      tabIndex={dayGrid ? (cell.date === rovingDay ? 0 : -1) : undefined}
                      aria-label={
                        dayGrid
                          ? `${shortDateLabel(cell.date)}${isToday ? ', today' : ''}${dayEvents.length ? `, ${dayEvents.length} on the calendar` : ''}`
                          : undefined
                      }
                      data-grid-day={dayGrid ? cell.date : undefined}
                      data-day-past={(dayGrid && cell.date < today) || undefined}
                      data-day-weekend={(dayGrid && isWeekendDay(cell.date)) || undefined}
                      data-day-today={(dayGrid && isToday) || undefined}
                      data-day-outside={(dayGrid && !cell.inMonth) || undefined}
                      onKeyDown={dayGrid ? (e) => onDayKeyDown(e, cell.date) : undefined}
                      onFocus={
                        dayGrid
                          ? (e) => {
                              if (e.target === e.currentTarget) setFocusDay(cell.date)
                            }
                          : undefined
                      }
                      onClick={
                        dayGrid && onCreateAt && owned
                          ? (e) => {
                              // The day's empty space, not a chip or a control inside it.
                              if (!(e.target as HTMLElement).closest('button, a, input')) onCreateAt(cell.date)
                            }
                          : undefined
                      }
                      onDragOver={move.enabled && owned ? (e) => move.overDay(e, cell.date) : undefined}
                      onDragLeave={move.enabled && owned ? (e) => move.leaveDay(e, cell.date) : undefined}
                      onDrop={move.enabled && owned ? (e) => move.dropOnDay(e, cell.date) : undefined}
                      className={cn(
                        'group flex flex-col border-r border-border p-1.5 last:border-r-0',
                        // Paired with the row's `min-h-0` above: once a row may be shorter than its
                        // content, the square owns its own overflow. Without this the header row and
                        // the day note (both outside the chip scroller) would bleed over the week
                        // hairline into the row below. The chips keep their own scrollbar, so what
                        // this hides is only ever the tail of an already-scrollable stack.
                        fill && 'overflow-hidden',
                        // Under the scroll a row is as tall as its content, so nothing is clipped.
                        scroll && 'overflow-visible',
                        // A FILLING GRID HAS NO FLOOR (PROG-CAL13). Six rows share the height the host
                        // gives them, so a cell that insisted on 20/28 units of its own is what pushed
                        // the last week of the month off the bottom of the console. The decision is
                        // pure and lives in lib/events/calendar-grid.ts, where a probe can run it.
                        cellFloorClass(fill && !scroll),
                        !cell.inMonth && 'bg-surface-elevated/40',
                        isDropTarget && 'bg-primary/10 ring-2 ring-inset ring-primary',
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between gap-1">
                        {/* Below sm a 44px touch target plus the day pill does not fit a ~46px
                            cell, so the per-day + steps aside: "Pencil it in" above the grid (or
                            in the console header) is the phone's door, and the day pill keeps its
                            right edge on its own. */}
                        {onCreateAt && owned ? (
                          <span className="hidden sm:contents">
                            <IconButton
                              label={`Add a date on ${shortDateLabel(cell.date)}`}
                              onClick={() => onCreateAt(cell.date)}
                              className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden />
                            </IconButton>
                          </span>
                        ) : (
                          <span />
                        )}
                        {/* THE SKY ON THIS DAY (LIVE-526). In the header row, where a printed
                            calendar puts a moon, so a busy day cannot scroll it out of view and the
                            LIVE-491 vertical order below (band, chips, cancelled footer, day note)
                            is untouched. The glyph is decorative and the full sentence is the
                            accessible name, so a screen reader hears "Full moon" rather than an
                            emoji name, and the title gives it to a mouse. */}
                        {sky?.length ? (
                          <span
                            data-sky-marker={sky[0].kind}
                            className="inline-flex items-center gap-0.5 text-2xs leading-none"
                            title={sky.map((m) => m.label).join(' · ')}
                          >
                            <span aria-hidden>{sky.map((m) => m.symbol).join('')}</span>
                            <span className="sr-only">{sky.map((m) => m.label).join(', ')}</span>
                          </span>
                        ) : null}
                        <span
                          aria-current={isToday ? 'date' : undefined}
                          className={cn(
                            'ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-pill px-1 text-meta font-medium',
                            isToday ? 'bg-primary text-on-primary' : cell.inMonth ? 'text-text' : 'text-subtle',
                          )}
                        >
                          {dayNum}
                        </span>
                      </div>
                      {/* 🔴 THE BAND RIDES THE TOP (LIVE-491, owner ask 2026-09-24: "full day events
                          ride at the top of the square"). One uniform line per whole-day item,
                          ABOVE the timed chips and above the scroller, so it never scrolls out of
                          a busy day and a week-long closure is the first thing the square says.

                          IT READS AS ONE LINE ACROSS THE DAYS IT COVERS, the way a calendar draws
                          a span: `-mx-1.5` cancels the cell's own padding so the bar reaches both
                          edges and meets its neighbour with no gap, and the rounding is applied
                          ONLY where the run genuinely begins and ends (bandEdges). A continuation
                          day draws a square-ended bar, so Monday to Friday reads as one rule
                          rather than five separate pills.

                          THE TITLE IS SAID ONCE PER WEEK ROW, at the start of the run or at the
                          first column of the week, which is where a reader picks the line up after
                          it wraps. A continuation cell keeps the bar and drops the words, and the
                          full title stays on `title` and on the accessible name either way. */}
                      {bands.length > 0 && (
                        <div className="-mx-1.5 mb-1 flex flex-col gap-px">
                          {bands.map((ev, i) => {
                            const { startsHere, endsHere } = bandEdges(ev, cell.date)
                            const opensWeek = cell.date === week[0].date
                            return (
                              <button
                                key={`band-${ev.slug}-${i}`}
                                type="button"
                                onClick={() => select(ev)}
                                title={ev.title}
                                aria-label={`${ev.title}, ${ev.timeLabel}`}
                                draggable={move.enabled || undefined}
                                data-move-chip={move.enabled ? ev.entryId ?? undefined : undefined}
                                onDragStart={move.enabled ? (e) => move.startDrag(e, ev, itemKey(ev)) : undefined}
                                onDragEnd={move.enabled ? move.endDrag : undefined}
                                onPointerDown={move.enabled ? (e) => move.pressChip(e, ev, itemKey(ev)) : undefined}
                                onKeyDown={move.enabled ? (e) => move.chipKeyDown(e, ev) : undefined}
                                data-calendar-band={calendarPresentation(ev, audience).key}
                                data-band-start={startsHere || undefined}
                                data-band-end={endsHere || undefined}
                                className={cn(
                                  'w-full truncate px-1.5 py-0.5 text-left text-2xs font-medium transition-colors',
                                  calendarPresentation(ev, audience).chipClass,
                                  startsHere && 'rounded-l-control',
                                  endsHere && 'rounded-r-control',
                                  activeSeries !== null && ev.seriesKey === activeSeries && 'ring-2 ring-primary/50',
                                  move.enabled && 'touch-none',
                                  move.carrying === itemKey(ev) && 'opacity-60',
                                )}
                              >
                                {startsHere || opensWeek ? (
                                  <>
                                    <ChipWord item={ev} audience={audience} narrow={narrowGrid} />
                                    {ev.title}
                                  </>
                                ) : (
                                  <span className="sr-only">{ev.title}</span>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      )}
                      {/* THE OVERFLOW LIVES IN THE CELL. Filling, the day's items scroll here rather
                          than sending the reader to another view, and the wheel that scrolls them is
                          the one gesture that does not page the month (use-month-gestures). */}
                      <div className={cn('flex flex-col gap-1', fill && !scroll && 'min-h-0 flex-1 overflow-y-auto overscroll-contain')}>
                        {/* A SEGMENT PER ITEM (LIVE-467). Back-to-back items stack into one block, and
                            every item in it keeps its own button, so the second gathering on a busy
                            Sunday opens from the grid like the first. Items that only share the day
                            are separate chips, and the count past three always shows.
                            🔴 EVERY GROUP, NOT THE FIRST. A cell is one date, but its items are not
                            all keyed to it: spanDayKeys files a multi-day item under every date it
                            covers while the item keeps its START dayKey, so a cell can hold two
                            dayKeys. stackDay groups by dayKey and sorts ascending, so reading only
                            [0] drew the continuing item and dropped the date's own, which is how a
                            freshly pencilled date could vanish behind a retreat that began earlier
                            (caught by test/e2e/operator-calendar.spec.ts). Flatten every group. */}
                        {stackDay(shown).flatMap((day) => day.runs).map((run) =>
                          run.length > 1 ? (
                            <div
                              key={`stack-${run[0].slug}-${run[0].dayKey}`}
                              role="group"
                              aria-label={`${run.length} back-to-back`}
                              data-calendar-stack
                              className={cn('overflow-hidden rounded-control', calendarPresentation(run[0], audience).chipClass)}
                            >
                              {run.map((ev, i) => (
                                <button
                                  key={`${ev.slug}-${i}`}
                                  type="button"
                                  onClick={() => select(ev)}
                                  title={ev.title}
                                  draggable={move.enabled || undefined}
                                  data-move-chip={move.enabled ? ev.entryId ?? undefined : undefined}
                                  onDragStart={move.enabled ? (e) => move.startDrag(e, ev, itemKey(ev)) : undefined}
                                  onDragEnd={move.enabled ? move.endDrag : undefined}
                                  onPointerDown={move.enabled ? (e) => move.pressChip(e, ev, itemKey(ev)) : undefined}
                                  onKeyDown={move.enabled ? (e) => move.chipKeyDown(e, ev) : undefined}
                                  data-calendar-chip={calendarPresentation(ev, audience).key}
                                  className={cn(
                                    'block w-full truncate px-1.5 py-0.5 text-left text-2xs font-medium transition-colors',
                                    i > 0 && 'border-t border-border/60',
                                    activeSeries !== null && ev.seriesKey === activeSeries && 'ring-2 ring-inset ring-primary/50',
                                    // A CARRIED CHIP OWNS ITS TOUCH (PROG-CAL15). touch-action is read
                                    // when the finger lands, not when the long press fires, so it has to
                                    // be off the chip BEFORE the press: otherwise the grid pans away
                                    // under the very finger that is carrying a date. Only the chip, and
                                    // only where moving is on, so the cell and the month still scroll.
                                    move.enabled && 'touch-none',
                                    move.carrying === itemKey(ev) && 'opacity-60',
                                  )}
                                >
                                  {/* Below sm a cell is about 46px wide: the time alone would fill it and truncate the title to
                                      nothing, so the time stays for a screen reader and steps out of the visible chip
                                      until there is room for both (LIVE-469). */}
                                  <span className="sr-only tabular-nums sm:not-sr-only">{ev.timeLabel} </span>
                                  <ChipWord item={ev} audience={audience} narrow={narrowGrid} />
                                  {ev.title}
                                </button>
                              ))}
                            </div>
                          ) : (
                            run.map((ev, i) => (
                              <button
                                key={`${ev.slug}-${i}`}
                                type="button"
                                onClick={() => select(ev)}
                                title={ev.title}
                                draggable={move.enabled || undefined}
                                data-move-chip={move.enabled ? ev.entryId ?? undefined : undefined}
                                onDragStart={move.enabled ? (e) => move.startDrag(e, ev, itemKey(ev)) : undefined}
                                onDragEnd={move.enabled ? move.endDrag : undefined}
                                onPointerDown={move.enabled ? (e) => move.pressChip(e, ev, itemKey(ev)) : undefined}
                                onKeyDown={move.enabled ? (e) => move.chipKeyDown(e, ev) : undefined}
                                data-calendar-chip={calendarPresentation(ev, audience).key}
                                className={cn(
                                  'w-full truncate rounded-control px-1.5 py-0.5 text-left text-2xs font-medium transition-colors',
                                  calendarPresentation(ev, audience).chipClass,
                                  activeSeries !== null && ev.seriesKey === activeSeries && 'ring-2 ring-primary/50',
                                  // See the note on the stacked chip above: touch-action is read when
                                  // the finger lands, so a chip that can be carried never pans the grid.
                                  move.enabled && 'touch-none',
                                  move.carrying === itemKey(ev) && 'opacity-60',
                                )}
                              >
                                {/* Below sm a cell is about 46px wide: the time alone would fill it and truncate the title to
                                      nothing, so the time stays for a screen reader and steps out of the visible chip
                                      until there is room for both (LIVE-469). */}
                                  <span className="sr-only tabular-nums sm:not-sr-only">{ev.timeLabel} </span>
                                  <ChipWord item={ev} audience={audience} narrow={narrowGrid} />
                                  {ev.title}
                              </button>
                            ))
                          ),
                        )}
                        {!fill && timed.length > 3 && (
                          /* THE COUNT NAMES WHAT IT HIDES. A cell draws at most three chips, so on a busy
                             day everything past the third was reachable only by opening the List and had
                             no name at all: a sighted reader saw "+27 more" and a screen reader heard the
                             same. The hidden titles ride the button's own name, so hovering says what is
                             under there and assistive tech reads it out. */
                          <button
                            type="button"
                            onClick={() => {
                              goTo({ year: Number(cell.date.slice(0, 4)), month1: Number(cell.date.slice(5, 7)) })
                              setView('list')
                            }}
                            aria-label={`${timed.length - 3} more on this day: ${timed.slice(3).map((ev) => ev.title).join(', ')}`}
                            title={timed.slice(3).map((ev) => ev.title).join(', ')}
                            className="px-1.5 text-left text-2xs font-medium text-muted hover:text-text"
                          >
                            +{timed.length - 3} more
                          </button>
                        )}
                        {(dots.length > 0 || pending.length > 0) && (
                          <div className="flex flex-wrap items-center gap-0.5">
                            {dots.map((ev, i) => (
                              <button
                                key={`dot-${ev.slug}-${i}`}
                                type="button"
                                onClick={() => select(ev)}
                                aria-label={`${ev.title}, ${ev.timeLabel}`}
                                title={`${ev.title}, ${ev.timeLabel}`}
                                className="inline-flex h-5 w-5 items-center justify-center rounded-pill transition-colors hover:bg-primary/10"
                              >
                                <span
                                  className={cn(
                                    'h-1.5 w-1.5 rounded-pill',
                                    activeSeries !== null && ev.seriesKey === activeSeries
                                      ? 'bg-primary ring-2 ring-primary/40'
                                      : 'bg-primary/60',
                                  )}
                                />
                              </button>
                            ))}
                            {pending.map((s) => (
                              <span
                                key={`pending-${s.key}`}
                                title={`${s.name}, not open yet`}
                                className="inline-flex h-5 w-5 items-center justify-center"
                              >
                                <span
                                  className={cn(
                                    'h-1.5 w-1.5 rounded-pill border',
                                    activeSeries === s.key ? 'border-primary ring-2 ring-primary/40' : 'border-primary/60',
                                  )}
                                />
                                <span className="sr-only">{s.name}, a date that is not open yet</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      {cancelled.length > 0 && cancelledCellFooter(cancelled, select)}
                      {/* 🔴 THE DAY NOTE SITS AT THE FOOT (LIVE-491, owner ask 2026-09-24: "move any
                          day notes (Quiet Hours, Flex Day, Etc.) to the bottom of any given
                          square"). It used to sit directly under the date, which put the quietest
                          thing in the square -- a standing label that is the same every Monday --
                          above the things that actually change. `mt-auto` holds it to the bottom of
                          the flex column, so it stays on the floor of the cell whether the day is
                          empty or full, and it sits OUTSIDE the scroller so a busy day cannot
                          scroll it out of sight. */}
                      {labels.length > 0 && (
                        <p
                          data-day-note
                          className="mt-auto truncate px-0.5 pt-1 text-2xs text-muted"
                          title={labels.join(', ')}
                        >
                          {labels.join(' · ')}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            ))

  return (
    <div
      ref={rootRef}
      data-calendar-root
      tabIndex={0}
      aria-label="Calendar"
      className={cn(
        '@container bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        // A CARD ON THE PAGE, THE WHOLE SECTION IN THE CONSOLE (owner ask 2026-09-27: "remove the
        // rounded border and make it classily fill the entire section").
        //
        // Filling meant deleting a border on the grid AND the padding that held it off the console
        // panel (calendar-console.tsx's stage), because the two together drew a card inside a card:
        // the console panel is itself `rounded-card border overflow-hidden`, so the grid was a
        // second stroke a few units inside the first. With both gone the panel's own radius clips
        // the grid's square corners, which is the one rounded edge the design wanted (LIVE-472: "a
        // panel on a dimmed page, not edge to edge" -- that ruling is about the PANEL's margin and
        // is untouched here).
        //
        // On the page the card stays: there the grid sits in an ordinary padded column with the
        // control bar above it, and a borderless grid would bleed into the page.
        !fill && 'rounded-card border border-border',
        fill && 'flex min-h-0 flex-1 flex-col',
      )}
      onKeyDown={onKeyDown}
    >
      {/* THE MOVE IS SPOKEN HERE (PROG-CAL15). Always mounted, empty until a date is moved: a live
          region only announces changes to what it already holds, so it has to be in the tree before
          the first sentence arrives. It is the same sentence the console header shows, said once. */}
      <p data-calendar-move-live aria-live="polite" className="sr-only">
        {moveNotice ?? ''}
      </p>
      {/* THE HEADER IS THE HOST'S WHEN THERE IS ONE (PROG-CAL13, widened by LIVE-485). Inside the
          Calendar console every one of these controls is drawn once, in the console's own header
          bar: the month label, the Prev / Today / Next cluster, the month-and-year jump, the grid /
          list switcher and the layer chips. So the grid draws none of them and the month gets back
          the four bands of furniture they were costing it.

          🔴 A HOST MAY ONLY TAKE A CONTROL IT DRAWS (LIVE-475). The first cut of `hostChrome`
          dropped this whole header, and the switcher and the jump went with it although NOTHING
          outside this component drew either one. That shipped a reachable dead end: switch the page
          grid to List, press Fullscreen, and you were in list mode inside a full-screen console
          with no way back to the month and no way to move more than one month at a time, with
          closing the console the only exit. The console header genuinely carries both now, which is
          what lets them come off here, and `HOST_DRAWN_CONTROL_MARKS` in lib/events/calendar-grid.ts
          is the gate that keeps that true rather than a promise in a comment.

          The Loading live region is NOT chrome: a month that has not arrived has to be announced
          wherever the grid is mounted, so it stays either way, and under a host it is the only
          thing left of this header. */}
      {!chrome.monthTitle && !chrome.paging && !chrome.viewSwitch && !chrome.monthJump ? (
        <span role="status" className="sr-only">
          {loadingKeys.size > 0 ? 'Loading' : null}
        </span>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="relative flex items-center gap-1">
            <button
              ref={monthButtonRef}
              type="button"
              onClick={() => {
                setJumpYear(year)
                setJumpOpen((o) => !o)
              }}
              aria-expanded={jumpOpen}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-1 rounded-control px-1.5 py-1 text-body-lg font-semibold text-text transition-colors hover:bg-surface-elevated"
            >
              <span aria-live="polite">{monthLabel(year, month1)}</span>
              <ChevronDown className={cn('h-4 w-4 text-muted transition-transform', jumpOpen && 'rotate-180')} aria-hidden />
            </button>
            {/* Always mounted: a live region announces changes to what it already holds, so it has
                to be in the tree before Loading appears in it. */}
            <span role="status" className="text-meta text-muted">
              {loadingKeys.size > 0 ? 'Loading' : null}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              <IconButton label="Previous month" onClick={() => step(-1)}>
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </IconButton>
              {/* Stays mounted on the current month (disabled), so it never vanishes from under the
                  focus that just pressed it; that focus moves to the month title, which reads the
                  month it landed on. */}
              <button
                type="button"
                disabled={onCurrentMonth}
                onClick={() => {
                  goTo({ year: todayYear, month1: todayMonth1 })
                  focusMonthAnchor()
                }}
                className="tap-target rounded-control px-2.5 py-1 text-body-sm font-medium text-muted transition-colors hover:bg-surface-elevated hover:text-text disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted"
              >
                Today
              </button>
              <IconButton label="Next month" onClick={() => step(1)}>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </IconButton>
            </div>
            {chrome.viewSwitch && viewSwitch}
          </div>
        </div>
      )}

      {/* MONTH + YEAR JUMP: twelve months of a year, each marked when it holds anything on hand.
          The panel itself is components/events/calendar-chrome.tsx, shared with the console header's
          own jump so the two mark the same months and carry the same names. */}
      {jumpOpen && chrome.monthJump && (
        <MonthJumpPanel
          shownYear={year}
          shownMonth1={month1}
          jumpYear={jumpYear}
          onJumpYear={setJumpYear}
          countFor={(y, m1) => monthCount(countByMonth, y, m1)}
          onPick={(next) => {
            goTo(next)
            setJumpOpen(false)
            // The panel unmounts with this button in it: focus goes to the month title.
            focusMonthAnchor()
          }}
          className="border-b border-border px-4 py-3"
        />
      )}

      {/* A FAILED MONTH says so. The grid below still paints, holding only what the page had on
          hand, and this line is what keeps that from reading as an empty month. One line per shown
          month, read off the failure SET, so October still says so after November loaded fine. */}
      {!scroll && monthDidNotLoad(failedKeys, shownKey) && (
        <MonthLoadError year={year} month1={month1} onRetry={() => ensureMonth(shownKey)} />
      )}

      {/* THE LAYER CHIPS, where no host draws them. Inside the console they are in its header bar
          (LIVE-485), which is what took this band off the top of the month. */}
      {showLayerToggles && chrome.layerFilters && (
        <CalendarLayerChips
          layers={layers!}
          hidden={hiddenLayers}
          onToggle={toggleLayer}
          className="border-b border-border px-4 py-2"
        />
      )}

      {view === 'list' && (
        <div data-calendar-list className="@2xl:grid @2xl:grid-cols-5">
          <div className="divide-y divide-border @2xl:col-span-2 @2xl:max-h-[70vh] @2xl:overflow-y-auto @2xl:border-r @2xl:border-border">
            {groups.length === 0 ? (
              <p className="px-4 py-6 text-center text-body-sm text-muted">
                Nothing on the calendar from {monthLabel(year, month1)} on.
              </p>
            ) : (
              groups.map((g) => (
                <section key={g.key} aria-label={g.label}>
                  <h3 className="sticky top-0 z-10 border-b border-border bg-surface-elevated px-4 py-1.5 text-meta font-semibold text-muted">
                    {g.label}
                  </h3>
                  <ul className="divide-y divide-border">
                    {g.items
                      .filter((ev) => !ev.isCancelled)
                      .map((ev) => {
                      const isCurrent = preview !== null && itemKey(ev) === itemKey(preview)
                      const dayNum = Number(ev.dayKey.slice(8, 10))
                      const mon = SHORT_MONTHS[Number(ev.dayKey.slice(5, 7)) - 1]
                      return (
                        <li key={itemKey(ev)}>
                          <button
                            type="button"
                            onClick={(e) => openFromList(ev, e.currentTarget)}
                            aria-current={isCurrent ? 'true' : undefined}
                            className={cn(
                              'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-elevated',
                              isCurrent && '@2xl:bg-surface-elevated',
                            )}
                          >
                            <span
                              className={cn(
                                'flex w-11 shrink-0 flex-col items-center rounded-control py-1',
                                calendarPresentation(ev, audience).chipClass,
                              )}
                              aria-hidden
                            >
                              <span className="text-2xs font-semibold">{mon}</span>
                              <span className="text-body-lg font-bold leading-none tabular-nums">{dayNum}</span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-text">
                                {ev.title}
                              </span>
                              <span className="mt-0.5 block text-meta text-muted">{ev.whenLabel}</span>
                              {ev.location && <span className="mt-0.5 block truncate text-meta text-muted">{ev.location}</span>}
                              <Badges ev={ev} audience={audience} />
                            </span>
                            {ev.goingCount > 0 && (
                              <span className="mt-0.5 shrink-0 text-meta text-muted tabular-nums">{ev.goingCount} going</span>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  {g.items.some((ev) => ev.isCancelled) &&
                    cancelledCellFooter(
                      g.items.filter((ev) => ev.isCancelled),
                      select,
                    )}
                </section>
              ))
            )}
          </div>
          <div data-calendar-pane className="hidden @2xl:col-span-3 @2xl:block" aria-live="polite">
            {preview ? (
              <div className="sticky top-0">
                <CalendarPreview
                  eventOrigin={eventOrigin}
                  item={preview}
                  audience={audience}
                  inViewerTz={inViewerTz}
                  onToggleTz={() => setInViewerTz((v) => !v)}
                  onOpenHost={onSelectEvent}
                  onEditEntry={onEditEntry}
                  onPickDate={onPickDate}
                />
              </div>
            ) : (
              <p className="px-6 py-10 text-center text-body-sm text-muted">Pick something on the list to see it here.</p>
            )}
          </div>
        </div>
      )}

      {view === 'grid' && (
        <>
          <CalendarRepeatsStrip
            series={series}
            activeKey={activeSeries}
            onToggle={(key) => setActiveSeries((cur) => (cur === key ? null : key))}
          />
          <DayGridFrame on={dayGrid && !scroll} label={monthLabel(year, month1)} fill={fill}>
          <MonthGridWeekdays
            className="grid grid-cols-7 border-b border-border"
            role={dayGrid ? 'row' : undefined}
            cell={(label) => (
              <div key={label} role={dayGrid ? 'columnheader' : undefined} className="px-2 py-2 text-center text-2xs font-semibold text-muted">
                <span className="hidden sm:inline">{label}</span>
                <span className="sm:hidden">{label[0]}</span>
              </div>
            )}
          />

          {/* The gesture surface stays mounted across months (its listeners live on it); the inner
              wrapper re-keys per month so the slide replays. */}
          <div
            ref={gridRef}
            onScroll={scroll ? onScroll : undefined}
            className={cn(
              'touch-pan-y',
              // THE SCROLLER (LIVE-530). Under the scroll this is the one element that scrolls, and
              // it is `relative` so a band's offsetTop is measured from it and can be assigned
              // straight to scrollTop. NEVER scrollIntoView here: it walks every scrollable
              // ancestor and on the member page would yank the whole document.
              scroll ? 'relative overflow-y-auto overflow-x-hidden overscroll-contain' : 'overflow-hidden',
              fill && 'flex min-h-0 flex-1 flex-col',
              // On the page the scroller needs a height of its own; in the console the host gives it one.
              scroll && !fill && 'max-h-[70vh]',
            )}
          >
          {scroll ? (
            <>
              {band.from <= bounds.floorKey && (
                <p data-calendar-edge="floor" className="border-b border-border px-4 py-3 text-center text-meta text-muted">
                  {edgeLine('floor')}
                </p>
              )}
              {bandList.map((key) => {
                const parts = monthFromKey(key)
                if (!parts) return null
                const label = monthLabel(parts.year, parts.month1)
                return (
                  <section key={key} data-calendar-month-band={key} aria-label={label} className="flex-none">
                    {/* EVERY MONTH IS CLEARLY MARKED (owner ask 2026-09-27): its name rides the top
                        of its band and stays put while the band scrolls under it. */}
                    <h3 className="sticky top-0 z-10 border-b border-border bg-surface-elevated px-4 py-1.5 text-meta font-semibold text-muted">
                      {label}
                    </h3>
                    {/* A failed month says so ON ITS OWN BAND and retries there, so October still
                        says so after November loaded fine and the line is next to the empty grid
                        it explains. */}
                    {monthDidNotLoad(failedKeys, key) && (
                      <MonthLoadError year={parts.year} month1={parts.month1} onRetry={() => ensureMonth(key)} />
                    )}
                    <div data-calendar-month={key}>{renderWeeks(monthGridWeeks(key))}</div>
                  </section>
                )
              })}
              {band.to >= bounds.ceilingKey && (
                <p data-calendar-edge="ceiling" className="border-t border-border px-4 py-3 text-center text-meta text-muted">
                  {edgeLine('ceiling')}
                </p>
              )}
            </>
          ) : (
          <div
            key={monthKey(year, month1)}
            data-calendar-month={shownKey}
            role={dayGrid ? 'rowgroup' : undefined}
            // 🔴 THE CLASS MUST NOT OUTLIVE THE ANIMATION (PROG-CAL13). `slide` used to be set on a
            // month change and never cleared, so this wrapper carried its animation class forever.
            // The console's whole point is that its panel set is MOVED between two DOM homes, and
            // taking an element out of the document cancels its animations while putting it back
            // starts them again from zero: every open and every close replayed the month slide under
            // the dialog's own entrance. That is the flicker left after LIVE-472. Clearing it here
            // means the class is present only while it is actually animating.
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) setSlide(null)
            }}
            className={cn(
              slide === 'next' && 'motion-safe:animate-[calendarSlideNext_180ms_ease-out]',
              slide === 'prev' && 'motion-safe:animate-[calendarSlidePrev_180ms_ease-out]',
              fill && 'flex min-h-0 flex-1 flex-col',
            )}
          >
            {renderWeeks(weeks)}
          </div>
          )}
          </div>
          </DayGridFrame>
        </>
      )}

      {/* Named by the entry's own title, so a screen reader hears "New moon sit, dialog" rather
          than one "Details" for every popup on the grid. */}
      <Dialog open={selected !== null} onClose={() => setSelected(null)} ariaLabelledBy={popupTitleId} className="max-w-md">
        {selected && (
          <div className="overflow-hidden rounded-card border border-border bg-surface lift-3">
            <CalendarPreview
              eventOrigin={eventOrigin}
              item={selected}
              audience={audience}
              titleId={popupTitleId}
              inViewerTz={inViewerTz}
              onToggleTz={() => setInViewerTz((v) => !v)}
              onClose={() => setSelected(null)}
              onEditEntry={
                onEditEntry
                  ? (item) => {
                      setSelected(null)
                      onEditEntry(item)
                    }
                  : undefined
              }
              onPickDate={
                onPickDate
                  ? (item) => {
                      setSelected(null)
                      onPickDate(item)
                    }
                  : undefined
              }
            />
          </div>
        )}
      </Dialog>
    </div>
  )
}

/** Small muted titles at the bottom of a date square. Not a chip. Not struck through. */
function cancelledCellFooter(items: CalendarEvent[], onSelect: (ev: CalendarEvent) => void) {
  return (
    <ul data-calendar-cancelled-footer className="mt-auto flex flex-col gap-0.5 pt-1">
      {items.map((ev) => (
        <li key={`${ev.slug}-${ev.dayKey}`}>
          <button
            type="button"
            onClick={() => onSelect(ev)}
            title={ev.title}
            className="w-full truncate rounded-control text-left text-2xs text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="sr-only">Cancelled. </span>
            {ev.title}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** THE WORD ON THE GRID CHIP (LIVE-470). Rides inside the chip, in the chip's own colour, and
 *  abbreviates rather than disappearing once the cell is down to about 46px: the title gives up the
 *  few pixels (owner ruling 2026-09-22).
 *
 *  🔴 NOTHING AT ALL ON A MEMBER CALENDAR (owner ruling 2026-09-23). The word is what tells a
 *  Planning date from a Private entry from a To-do, and a public Space calendar holds only events,
 *  so there the word would repeat on every chip and separate nothing. The colour still comes from
 *  the registry on both. If this ever looks like an oversight, read `calendarPrintsWord`. */
function ChipWord({
  item,
  audience,
  narrow,
}: {
  item: CalendarEvent
  audience: CalendarAudience
  narrow: boolean
}) {
  if (!calendarPrintsWord(audience)) return null
  const look = calendarPresentation(item, audience)
  return (
    <>
      <span data-calendar-chip-word={look.key} className="text-3xs font-bold">
        {calendarWord(look, narrow)}
      </span>{' '}
    </>
  )
}

function Badges({ ev, audience = 'member' }: { ev: CalendarEvent; audience?: CalendarAudience }) {
  // COLOUR PLUS THE WORD, in the popup and in the built-in list row. The pill is the shared
  // StatusChip in the registry's tone, so the popup can no longer paint a Production the same grey
  // as a Draft (LIVE-470). A `statusLabel` or `sourceLabel` that only repeats the stage word is
  // dropped: an entry's sourceLabel already IS its stage.
  //
  // The pill follows the same audience rule as the chip (2026-09-23): a member-facing mount of this
  // calendar shows one kind of thing on every row, so it goes back to the badges it always had and
  // says no stage word. The staff popup and the staff list row keep it.
  const look = calendarPresentation(ev, audience)
  const word = calendarPrintsWord(audience) ? look : null
  const status = ev.statusLabel && ev.statusLabel !== word?.word ? ev.statusLabel : null
  const source = ev.sourceLabel && ev.sourceLabel !== word?.word ? ev.sourceLabel : null
  if (!word && !status && !source) return null
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      {word && (
        <span data-calendar-stage={word.key}>
          <StatusChip tone={word.tone} size="sm">
            {word.word}
          </StatusChip>
        </span>
      )}
      {status && (
        <span className="inline-block rounded-control bg-surface-elevated px-1.5 py-0.5 text-2xs font-semibold text-muted">
          {status}
        </span>
      )}
      {source && (
        <span className="inline-block rounded-control bg-surface-elevated px-1.5 py-0.5 text-2xs font-medium text-muted">
          {source}
        </span>
      )}
    </span>
  )
}

/** One calendar item in full: the popup body AND the list's preview pane, so the two never drift. A Space
 *  website's event list (components/sites/site-calendar-agenda.tsx) opens the same body. */
export function CalendarPreview({
  item,
  eventOrigin = '',
  inViewerTz,
  onToggleTz,
  onClose,
  onOpenHost,
  onEditEntry,
  onPickDate,
  titleId,
  audience = 'member',
}: {
  item: CalendarEvent
  eventOrigin?: string
  audience?: CalendarAudience
  inViewerTz: boolean
  onToggleTz: () => void
  onClose?: () => void
  /** The popup's `aria-labelledby` target: the title names the dialog. Absent in the list pane. */
  titleId?: string
  /** The host-owned popup (the Space page Events block), opened from the preview pane. */
  onOpenHost?: (ev: CalendarEvent) => void
  onEditEntry?: (item: CalendarEvent) => void
  onPickDate?: (item: CalendarEvent) => void
}) {
  const isEvent = (item.layer ?? 'events') === 'events'
  const viewerLabel = viewerZoneLabel(item.startInstantIso)
  const showViewer = inViewerTz && viewerLabel !== null
  const whenText = showViewer ? viewerLabel : item.whenLabel
  return (
    <div>
      {item.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- external public bucket URL, not a local asset
        <img
          src={item.coverUrl}
          alt=""
          className="h-40 w-full object-cover"
          style={eventCoverFocusStyle(item.coverFocus)}
          loading="lazy"
        />
      )}
      <div className="p-6">
        {item.isCancelled && <p className="mb-2 text-meta font-semibold text-danger">Cancelled</p>}
        <h3 id={titleId} className="text-lead font-bold leading-tight text-text">{item.title}</h3>
        <Badges ev={item} audience={audience} />
        <div className="mt-3 flex items-start gap-2 text-body-sm text-muted">
          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{whenText}</span>
        </div>
        {viewerLabel !== null && (
          <button
            type="button"
            onClick={onToggleTz}
            className="ml-6 mt-1 text-meta font-medium text-primary-strong underline-offset-2 hover:underline"
          >
            {showViewer ? 'Show in event time zone' : 'Show in my time zone'}
          </button>
        )}
        {item.location && (
          <div className="mt-1.5 flex items-start gap-2 text-body-sm text-muted">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{item.location}</span>
          </div>
        )}
        {item.goingCount > 0 && (
          <div className="mt-1.5 flex items-start gap-2 text-body-sm text-muted">
            <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              <span className="font-semibold text-text tabular-nums">{item.goingCount}</span> going
            </span>
          </div>
        )}
        {item.description && (
          <div className="mt-3">
            {!isEvent && <p className="text-meta font-semibold text-muted">Description</p>}
            <p className="whitespace-pre-line text-body-sm text-text">{item.description}</p>
          </div>
        )}
        {item.notes && (
          <div className="mt-3">
            {!isEvent && <p className="text-meta font-semibold text-muted">Team notes</p>}
            <p className="whitespace-pre-line text-body-sm text-text">{item.notes}</p>
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {onClose && (
            <button type="button" onClick={onClose} className={buttonClasses('secondary', 'sm')}>
              Close
            </button>
          )}
          {!isEvent && item.entryId && item.optionGroup && onPickDate && (
            <button type="button" onClick={() => onPickDate(item)} className={buttonClasses('secondary', 'sm')}>
              Keep this date
            </button>
          )}
          {!isEvent && item.entryId && onEditEntry && (
            <button type="button" onClick={() => onEditEntry(item)} className={buttonClasses('primary', 'sm')}>
              <Pencil className="h-4 w-4" aria-hidden />
              Edit
            </button>
          )}
          {!isEvent && item.dealHref && (
            <Link href={item.dealHref} className={buttonClasses('primary', 'sm')}>
              Open deal
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
          {isEvent &&
            (item.editHref ? (
              <>
                <Link href={`${eventOrigin}/events/${item.slug}`} className={buttonClasses('secondary', 'sm')}>
                  View
                  <ArrowUpRight className="h-4 w-4" aria-hidden />
                </Link>
                <Link href={item.editHref} className={buttonClasses('primary', 'sm')}>
                  Edit event
                </Link>
              </>
            ) : onOpenHost ? (
              <button type="button" onClick={() => onOpenHost(item)} className={buttonClasses('primary', 'sm')}>
                Details
              </button>
            ) : (
              <Link href={`${eventOrigin}/events/${item.slug}`} className={buttonClasses('primary', 'sm')}>
                Go to event
                <ArrowUpRight className="h-4 w-4" aria-hidden />
              </Link>
            ))}
        </div>
      </div>
    </div>
  )
}
