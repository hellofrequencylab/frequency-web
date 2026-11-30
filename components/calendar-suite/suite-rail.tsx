'use client'

import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { CalendarSubscribeMenu } from '@/components/events/calendar-subscribe-menu'
import { addDays, lastDay } from '@/lib/calendar/planner/days'
import { KINDS } from '@/lib/calendar/planner/kinds'
import { monthName } from '@/lib/calendar/planner/month'
import { monthGridWeekdays, monthGridWeeks } from '@/components/calendar/month-grid'
import { SUITE_LAYERS, layerCounts } from '@/lib/calendar/planner/suite-model'
import type { PlannerData, PlannerLayer } from '@/lib/calendar/planner/types'
import { SharedRollup } from './suite-cohost'
import type { SuiteContext, SuiteSelection } from './suite-types'
import type { SuiteDnd } from './use-suite-dnd'

// THE RAIL (README 1.1, layout 1a Sidebar): the calendar's title, a mini month, Pencil it in under it, the
// six Show tiles with what each holds this month, and the inbox of to-dos with no date. It scrolls on
// its own. On a narrow console it is a sheet the header opens. The Plans list and the team's load this
// week left it (SCAN-1397, ADR-1994): every Plan lives at the Plans place, and the rail holds the
// calendar's own controls.

const LAYER_LOOK: Record<PlannerLayer, { style: CSSProperties; icon: string }> = {
  events: { style: { background: KINDS.event.bg, border: KINDS.event.bd }, icon: 'var(--presence)' },
  works: { style: { background: KINDS.planning.bg, border: KINDS.planning.bd }, icon: KINDS.planning.dot },
  shared: { style: { background: 'var(--surface-card)', border: '1.5px solid var(--presence)' }, icon: 'var(--presence)' },
  private: { style: { background: KINDS.private.bg, border: '1px solid var(--border-strong)' }, icon: 'var(--text-body)' },
  unavailable: { style: { background: KINDS.unavailable.bg, border: KINDS.unavailable.bd }, icon: 'var(--text-muted)' },
  todos: { style: { background: KINDS.todo.bg, border: KINDS.todo.bd }, icon: 'var(--reward)' },
}

function MiniMonth({
  ym,
  cursor,
  today,
  busy,
  onPick,
}: {
  ym: string
  cursor: string
  today: string
  busy: ReadonlySet<string>
  onPick: (day: string) => void
}) {
  const weeks = useMemo(() => monthGridWeeks(ym).map((w) => w.map((d) => d.date)), [ym])
  return (
    // The title above names the month and the header's arrows page it, so the small month carries no
    // title or arrows of its own (owner 2026-11-30 polish).
    <section className="cal-mini" aria-label={`${monthName(ym)} ${ym.slice(0, 4)}, small month`}>
      <div className="cal-mini-grid" role="grid">
        {monthGridWeekdays('letter').map((d, i) => (
          <span key={i} className="cal-mini-wd" aria-hidden>
            {d}
          </span>
        ))}
        {weeks.flat().map((day) => {
          const inMonth = day.slice(0, 7) === ym
          return (
            <button
              type="button"
              key={day}
              className="cal-mini-day"
              data-out={!inMonth || undefined}
              data-today={day === today || undefined}
              data-cursor={(day === cursor && day !== today) || undefined}
              data-past={day < today || undefined}
              aria-label={day}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onPick(day)}
            >
              {Number(day.slice(8, 10))}
              {busy.has(day) ? <i className="cal-mini-dot" aria-hidden /> : null}
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function SuiteRail({
  brandName,
  data,
  ctx,
  hidden,
  activeYm,
  cursor,
  sel,
  feed,
  dnd,
  onToggleLayer,
  onPickDay,
  onSelect,
  onPencil,
  title,
}: {
  /** The calendar's title (SuiteTitle), at the head of the sidebar. */
  title: ReactNode
  brandName: string
  data: PlannerData
  ctx: SuiteContext
  hidden: Partial<Record<PlannerLayer, boolean>>
  activeYm: string
  cursor: string
  sel: SuiteSelection
  feed: { httpsUrl: string; webcalUrl: string }
  dnd: SuiteDnd
  onToggleLayer: (layer: PlannerLayer) => void
  onPickDay: (day: string) => void
  onSelect: (sel: SuiteSelection) => void
  onPencil: () => void
}) {
  const counts = useMemo(() => layerCounts(data, activeYm, ctx.ownSpaceId), [data, activeYm, ctx.ownSpaceId])
  const busy = useMemo(() => {
    const out = new Set<string>()
    for (const it of data.items) {
      if (it.kind === 'cancelled') continue
      const last = lastDay(it)
      let day = it.date
      for (let n = 0; day <= last && n < 62; n++) {
        out.add(day)
        day = addDays(day, 1)
      }
    }
    return out
  }, [data.items])
  const inbox = data.tasks.filter((t) => !t.done && !t.due)

  return (
    <div className="cal-rail-in">
      <div className="cal-rail-title">{title}</div>

      <MiniMonth ym={activeYm} cursor={cursor} today={ctx.today} busy={busy} onPick={onPickDay} />

      {/* Under the small month it reads as "add to this", with the blue accent of a Pencil (owner
          2026-11-30 polish). P still opens it from anywhere on the calendar. */}
      <button type="button" className="btn cal-pencil" onClick={onPencil}>
        <FqIcon name="edit" size={16} className="cal-pencil-ic" />
        <span className="cal-pencil-label">Pencil it in</span>
        <kbd className="cal-kbd">P</kbd>
      </button>

      <section aria-label="Show layers">
        <h3 className="cal-caps cal-rail-h">Show</h3>
        <ul className="cal-plain cal-layers">
          {SUITE_LAYERS.map((layer) => {
            const off = !!hidden[layer.key]
            const look = LAYER_LOOK[layer.key]
            return (
              <li key={layer.key}>
                <button
                  type="button"
                  className="cal-layer"
                  aria-pressed={!off}
                  data-off={off || undefined}
                  onClick={() => onToggleLayer(layer.key)}
                >
                  <span className="cal-tile" style={off ? undefined : look.style}>
                    <span style={{ color: look.icon }}>
                      <FqIcon name={layer.icon} size={14} />
                    </span>
                  </span>
                  <span className="cal-layer-label">{layer.label}</span>
                  {/* A zero says nothing; only a layer that holds something shows its count. */}
                  {counts[layer.key] > 0 ? <span className="cal-count">{counts[layer.key]}</span> : null}
                </button>
                {layer.key === 'shared' ? <SharedRollup data={data} ctx={ctx} ym={activeYm} hidden={off} /> : null}
              </li>
            )
          })}
        </ul>
      </section>

      {/* Only when something is waiting for a date: an empty section only said so (owner 2026-11-30 polish). */}
      {inbox.length > 0 ? (
        <section id="cal-inbox" aria-label="No date yet">
          <h3 className="cal-caps cal-rail-h">No date yet</h3>
          <ul className="cal-plain cal-inbox">
            {inbox.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="cal-inchip"
                  data-selected={(sel?.kind === 'todo' && sel.id === t.id) || undefined}
                  onClick={() => onSelect({ kind: 'todo', id: t.id })}
                  {...dnd.dragProps('todo', t.id)}
                >
                  <FqIcon name="sun" size={14} />
                  <span className="cal-inchip-t">{t.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <footer className="cal-rail-foot">
        <CalendarSubscribeMenu
          httpsUrl={feed.httpsUrl}
          webcalUrl={feed.webcalUrl}
          title={`${brandName} in your calendar`}
          description={`Subscribe once and ${brandName}'s events show up in Google or Apple Calendar, and stay current on their own.`}
          buttonClassName="btn sm"
        />
      </footer>
    </div>
  )
}
