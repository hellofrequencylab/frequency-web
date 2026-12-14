import Link from 'next/link'
import { Target } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { ProgressTrack } from '@/components/ui/progress-track'
import { formatDateMedium } from '@/lib/format-date'
import { loadGoals } from '@/lib/ops/goals'
import { STATUS_LABEL, formatGoalValue, type GoalDetail, type GoalStatus, type GoalsSettings, type YearOneClock } from '@/lib/ops/goals-core'
import { GoalsEditor } from './goals-editor'

// /admin/goals (LIVE-3741): the six year-one outcomes from the Chief Operating Officer page, as live
// numbers on one page to open every week. Each goal shows where it stands, its target, what it proves,
// where the number comes from, and whether it is on pace once year one has a start date. Site Admin and
// up, to view and to edit. The rules live in lib/ops/goals-core.ts.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Goals' }

const COO_PAGE = '/build/governance/coo'
const linkCls = 'text-text underline underline-offset-2 hover:text-primary-strong'

// A stored day (YYYY-MM-DD) is a calendar date, not a moment: read it at noon UTC so no time zone can
// move it to the day before.
const day = (iso: string) => formatDateMedium(`${iso}T12:00:00Z`, 'UTC')

const TONE: Record<GoalStatus, 'success' | 'primary' | 'danger' | 'neutral'> = {
  done: 'success',
  on_pace: 'success',
  in_progress: 'primary',
  behind: 'danger',
  not_started: 'neutral',
}

function clockLine(clock: YearOneClock): string {
  if (clock.state === 'unset') return 'Year one starts when the COO seat is filled. Until then no pace is shown.'
  if (clock.state === 'upcoming') return `Year one starts on ${day(clock.startsOn!)}. Pace shows from that day.`
  if (clock.state === 'over') return `Year one ran from ${day(clock.startsOn!)} to ${day(clock.endsOn!)}. It is over, so any goal not done reads as behind.`
  return `Day ${clock.day} of ${clock.daysInYear}. Year one runs from ${day(clock.startsOn!)} to ${day(clock.endsOn!)}.`
}

/** The by-hand facts a goal carries beside its number: a date, a note, a link, the fiscal sponsor. */
function HandNotes({ goal, settings }: { goal: GoalDetail; settings: GoalsSettings | null }) {
  if (!settings) return null
  if (goal.key === 'grant') {
    return (
      <>
        <p>Foundation live under a fiscal sponsor: {settings.grant.fiscalSponsorLive ? 'yes' : 'not yet'}. The goal is done when both are true.</p>
        {settings.grant.note && <p>Note: {settings.grant.note}</p>}
      </>
    )
  }
  if (goal.key !== 'council' && goal.key !== 'rhythm') return null
  const entry = goal.key === 'council' ? settings.council : settings.rhythm
  const link = goal.key === 'rhythm' ? settings.rhythm.link : null
  return (
    <>
      {entry.date && <p>Date: {day(entry.date)}</p>}
      {entry.note && <p>Note: {entry.note}</p>}
      {link &&
        (link.startsWith('/') ? (
          <p><Link href={link} className={linkCls}>Open the playbook</Link></p>
        ) : (
          <p><a href={link} target="_blank" rel="noopener noreferrer" className={linkCls}>Open the playbook</a></p>
        ))}
    </>
  )
}

function paceLine(goal: GoalDetail, clock: YearOneClock): string | null {
  if (goal.current === null) return null
  if (goal.status === 'done') return 'Done.'
  if (goal.unit === 'status') return clock.state === 'over' ? 'Year one is over and this is not done.' : null
  if (goal.neededByNow === null) return null
  const needed = formatGoalValue(goal.neededByNow, goal.unit)
  if (clock.state === 'over') return `Year one is over. The target was ${formatGoalValue(goal.target, goal.unit)}.`
  return goal.status === 'on_pace' ? `Needed by now: ${needed}. On pace.` : `Needed by now: ${needed}. Behind by ${formatGoalValue(goal.neededByNow - goal.current, goal.unit)}.`
}

function GoalCard({ goal, clock, settings }: { goal: GoalDetail; clock: YearOneClock; settings: GoalsSettings | null }) {
  const has = goal.current !== null
  const pace = paceLine(goal, clock)
  const reading =
    !has ? 'Not available'
    : goal.unit === 'status' ? STATUS_LABEL[(goal.key === 'council' ? settings?.council.status : settings?.rhythm.status) ?? 'not_started']
    : `${formatGoalValue(goal.current!, goal.unit)} of ${formatGoalValue(goal.target, goal.unit)}`

  return (
    <article aria-labelledby={`goal-${goal.key}`} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 lift-1 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={`goal-${goal.key}`} className="text-body font-semibold text-text">{goal.label}</h3>
        {goal.status ? <Badge tone={TONE[goal.status]} size="sm">{STATUS_LABEL[goal.status]}</Badge> : <Badge size="sm">Not available</Badge>}
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <p className="text-stat-sm font-semibold tabular-nums text-text">{reading}</p>
        {has && goal.unit !== 'status' && <p className="text-body-sm tabular-nums text-muted">{goal.percent}%</p>}
      </div>

      {has ? (
        <ProgressTrack value={goal.percent ?? 0} label={`${goal.label}: ${reading}`} tone={goal.status === 'done' ? 'success' : 'primary'} />
      ) : (
        <p className="text-body-sm text-muted">{goal.unavailable}. No number is shown rather than a wrong one.</p>
      )}

      <div className="space-y-1 text-body-sm text-muted">
        {pace && <p className="text-text">{pace}</p>}
        <p>{goal.proves}.</p>
        <p>
          {goal.sourceHref ? (
            <Link href={goal.sourceHref} className={linkCls}>{goal.source}</Link>
          ) : (
            <a href="#goals-edit" className={linkCls}>{goal.source}</a>
          )}
          {goal.partial ? '. Part of Money did not answer, so this may be short' : ''}.
        </p>
        {goal.targetChanged && <p>The target was changed from the one on the Chief Operating Officer page.</p>}
        <HandNotes goal={goal} settings={settings} />
      </div>
    </article>
  )
}

export default async function AdminGoalsPage() {
  // Site Admin and up. No staff domain is admitted: the page carries money, governance and the targets.
  await requireAdmin('admin')
  const view = await loadGoals()
  const description = 'The six year-one outcomes, as live numbers. Open it every week.'

  if (!view.available) {
    return (
      <AdminTemplate eyebrow="Business" title="Goals" description={description}>
        <EmptyState
          variant="error"
          icon={Target}
          title="Goals are not available right now"
          description="None of the numbers could be read, so none are shown. Nothing has been lost. Try again in a minute."
        />
      </AdminTemplate>
    )
  }

  const onPace = view.goals.filter((g) => g.status === 'on_pace').length
  const behind = view.goals.filter((g) => g.status === 'behind').length
  const running = view.clock.state === 'running' || view.clock.state === 'over'

  return (
    <AdminTemplate eyebrow="Business" title="Goals" description={description} width="wide">
      <div className="space-y-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Goals done" value={`${view.doneCount} of ${view.total}`} icon={Target} detail="Of the six year-one outcomes" />
          <StatCard label="On pace" value={running ? onPace : 'No pace yet'} detail={running ? 'At or above the straight line' : 'Shows once year one has started'} />
          <StatCard label="Behind" value={running ? behind : 'No pace yet'} detail={running ? 'Below the straight line' : 'Shows once year one has started'} />
          <StatCard
            label="Year one"
            value={view.clock.state === 'running' ? `Day ${view.clock.day}` : view.clock.state === 'over' ? 'Over' : 'Not started'}
            detail={view.clock.state === 'unset' ? 'Starts when the COO seat is filled' : view.clock.state === 'upcoming' ? `Starts ${day(view.clock.startsOn!)}` : `Ends ${day(view.clock.endsOn!)}`}
            href="#goals-edit"
          />
        </div>

        <section aria-labelledby="goals-list">
          <SectionHeader id="goals-list" title="The six goals" />
          <p className="mb-3 text-body-sm text-muted">{clockLine(view.clock)}</p>
          {view.missing.length > 0 && (
            <p className="mb-3 text-body-sm text-muted">Some things could not be read, so their goals say not available: {[...new Set(view.missing)].join(', ')}.</p>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {view.goals.map((goal) => (
              <GoalCard key={goal.key} goal={goal} clock={view.clock} settings={view.settings} />
            ))}
          </div>
        </section>

        <section aria-labelledby="goals-edit">
          <SectionHeader id="goals-edit" title="Update by hand" />
          {view.settings ? (
            <GoalsEditor settings={view.settings} grantFromPipeline={view.goals.some((g) => g.key === 'grant' && !g.byHand)} />
          ) : (
            <p className="text-body-sm text-muted">What was entered by hand could not be read just now, so it cannot be edited. Try again in a minute.</p>
          )}
        </section>

        <section aria-labelledby="goals-rules">
          <SectionHeader id="goals-rules" title="How this is counted" />
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            <li>
              The goals and what each one proves come from the <Link href={COO_PAGE} className={linkCls}>Chief Operating Officer page</Link>, first-year outcomes.
            </li>
            <li>
              Paid Founding Members are Spaces holding a paid Founding Year today, by card or by hand. It is the same count <Link href="/admin/money" className={linkCls}>Money</Link> shows as prepaid Founding Years.
            </li>
            <li>
              Monthly recurring revenue is the number on <Link href="/admin/money" className={linkCls}>Money</Link>: what is billed each month, plus each paid Founding Year at one twelfth.
            </li>
            <li>
              Outside hosts with weekly RSVPs is the number on <Link href="/admin/hosts" className={linkCls}>Host health</Link>, where the weekly rule is written out.
            </li>
            <li>
              The grant or sponsorship amount is what has been won on <Link href="/admin/grants" className={linkCls}>Grants and sponsors</Link>, counted over year one once it has a start date. That goal is done only when the amount is met and the Foundation is live under a fiscal sponsor, which is set by hand below.
            </li>
            <li>Pace is a straight line: nothing on day one, the whole target on the last day of year one. A goal at or above the line is on pace. A count rounds up to the next whole one.</li>
            <li>When a number cannot be read the goal says not available. It never shows a zero that was not counted.</li>
            <li>Every save here is written to the audit log with who made it and what changed.</li>
          </ul>
        </section>
      </div>
    </AdminTemplate>
  )
}
