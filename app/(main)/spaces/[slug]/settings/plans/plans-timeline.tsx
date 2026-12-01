'use client'

import { CalendarRange } from 'lucide-react'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import type { SuiteTeamMember } from '@/components/calendar-suite/suite-types'
import { monthDayLabel } from '@/lib/calendar/planner/days'
import { projectBarLabel, projectTimeline, timelineRange, type TimelineRow } from '@/lib/calendar/project-bars'
import { PROJECT_STATUS_LABELS, type ProjectStatus } from '@/lib/calendar/project-status'
import type { SpacePlan } from '@/lib/calendar/plans'

// THE TIMELINE (owner 2026-12-01: projects must "SEAMLESSLY integrate with our calendar"; SCAN-1414). The
// Projects page's fourth view: every project with a start or due day as a bar across this week and the
// twelve after it, ordered by start then due. Late work that ended before the range sits pinned at the
// left edge so it is never off screen. Projects with no days are listed under No dates yet. A row opens
// the one Plan drawer, the same way the Board and the List do. The pure half is lib/calendar/project-bars.ts.
//
// Phone first: the label column stays put and only the weeks scroll sideways, inside this box, so the page
// itself never scrolls sideways.

const STATUS_TONE: Record<ProjectStatus, BadgeTone> = { on_track: 'success', at_risk: 'warning', blocked: 'danger', done: 'neutral' }

/** The bar's fill by status. Overdue wins; Done steps back. Tokens only. */
function barClasses(row: TimelineRow): string {
  if (row.overdue) return 'border-danger bg-danger'
  if (row.done) return 'border-border bg-surface-elevated'
  if (row.status === 'at_risk') return 'border-warning bg-warning-bg'
  if (row.status === 'blocked') return 'border-danger bg-danger-bg'
  return 'border-success bg-success-bg'
}

const pct = (n: number) => `${n}%`

export function PlansTimeline({
  plans,
  todayKey,
  teamById,
  typeLabel,
  onOpen,
}: {
  /** The live projects the chip keeps. */
  plans: readonly SpacePlan[]
  /** Today in the Space's zone, YYYY-MM-DD. */
  todayKey: string
  teamById: ReadonlyMap<string, SuiteTeamMember>
  /** The word a project's type reads as ("Deal", "Event"). */
  typeLabel: (plan: SpacePlan) => string
  onOpen: (id: string) => void
}) {
  const range = timelineRange(todayKey)
  const { rows, undated } = projectTimeline(plans, todayKey, range)
  const weeks = range.weekStarts.length
  const ownerName = (p: SpacePlan) => (p.ownerProfileId ? (teamById.get(p.ownerProfileId)?.name ?? null) : null)
  const meta = (p: SpacePlan) => [typeLabel(p), ownerName(p)].filter(Boolean).join(' · ')
  const gridLines = {
    backgroundImage: 'linear-gradient(to right, var(--color-border) 1px, transparent 1px)',
    backgroundSize: `${100 / weeks}% 100%`,
  }
  const todayLeft = pct(((range.todayCol + 0.5) / range.days) * 100)
  const cols = 'grid grid-cols-[9.5rem_minmax(0,1fr)] md:grid-cols-[16rem_minmax(0,1fr)]'

  return (
    <section aria-label="Timeline" className="space-y-5" data-plans-timeline>
      {rows.length === 0 ? (
        <EmptyState
          variant="no-results"
          icon={CalendarRange}
          title="Nothing on the timeline yet"
          description="Give a project a start or due day in its drawer and it shows here, and on the calendar."
        />
      ) : (
        <div role="region" aria-label="Projects by week" tabIndex={0} className="max-w-full overflow-x-auto rounded-card border border-border bg-surface">
          <div className="min-w-[calc(9.5rem+40rem)] md:min-w-[calc(16rem+44rem)]">
            <div aria-hidden className={`${cols} border-b border-border text-meta text-subtle`}>
              <span className="sticky left-0 z-10 bg-surface px-3 py-2">Project</span>
              <span className="relative grid py-2" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
                {range.weekStarts.map((ws) => (
                  <span key={ws} className="truncate border-l border-border px-1.5">
                    {monthDayLabel(ws)}
                  </span>
                ))}
              </span>
            </div>
            <ul aria-label="Projects on the timeline" className="divide-y divide-border">
              {rows.map((row) => {
                const p = row.project
                const left = pct((row.startCol / range.days) * 100)
                const width = pct(((row.endCol - row.startCol + 1) / range.days) * 100)
                const nearRight = row.startCol / range.days > 0.7
                const when = row.dueOn ? `Due ${monthDayLabel(row.dueOn)}` : row.startOn ? `Starts ${monthDayLabel(row.startOn)}` : ''
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(row.id)}
                      aria-label={projectBarLabel(row)}
                      data-overdue={row.overdue || undefined}
                      data-done={row.done || undefined}
                      className={`group ${cols} w-full text-left transition-colors hover:bg-canvas focus-visible:bg-canvas`}
                    >
                      <span className="sticky left-0 z-10 flex min-w-0 flex-col gap-1 border-r border-border bg-surface px-3 py-2 group-hover:bg-canvas group-focus-visible:bg-canvas">
                        <span className={`truncate text-body-sm font-semibold ${row.done ? 'text-muted line-through' : 'text-text'}`}>{p.title || 'Untitled project'}</span>
                        <span className="flex flex-wrap items-center gap-1">
                          {row.overdue ? (
                            <Badge tone="danger" solid size="sm">
                              Overdue
                            </Badge>
                          ) : null}
                          <Badge tone={STATUS_TONE[row.status]} size="sm">
                            {PROJECT_STATUS_LABELS[row.status]}
                          </Badge>
                        </span>
                        {meta(p) ? <span className="truncate text-meta text-muted">{meta(p)}</span> : null}
                      </span>
                      <span className="relative block min-h-16" style={gridLines}>
                        <span aria-hidden className="absolute inset-y-0 w-0.5 bg-primary" style={{ left: todayLeft }} />
                        <span
                          aria-hidden
                          data-timeline-bar
                          className={`absolute bottom-3 h-3 min-w-3 border ${barClasses(row)} ${row.startsHere ? 'rounded-l-pill' : 'rounded-l-none'} ${row.endsHere ? 'rounded-r-pill' : 'rounded-r-none'}`}
                          style={{ left, width }}
                        />
                        {/* The day over the bar: from its start, or back from its end when it sits near the right edge. */}
                        <span
                          aria-hidden
                          className={`absolute top-2 whitespace-nowrap px-0.5 text-meta ${row.overdue ? 'font-semibold text-danger' : 'text-muted'}`}
                          style={nearRight ? { right: pct(100 - ((row.endCol + 1) / range.days) * 100) } : { left }}
                        >
                          {row.pinned === 'before' ? `${when}, earlier` : when}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      )}

      {undated.length ? (
        <section aria-label="No dates yet" className="space-y-2">
          <h2 className="text-body-sm font-semibold text-text">No dates yet</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
            {undated.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onOpen(p.id)}
                  aria-label={`${p.title || 'Untitled project'}, no dates yet`}
                  className="flex w-full min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-3 text-left transition-colors hover:bg-canvas"
                >
                  <span className="min-w-0 truncate text-body-sm font-semibold text-text">{p.title || 'Untitled project'}</span>
                  {meta(p) ? <span className="text-meta text-muted">{meta(p)}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  )
}
