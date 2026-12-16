import Link from 'next/link'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { WORK_STAGES, askHint, motiveLabels, stageLabels, type TeamProfileAnswers } from '@/lib/team/profile-core'

// THE TEAM PROFILE FACE (owner 2026-12-13): one person's profile as their teammates see it, on /team (your own)
// and /admin/team (everyone). The chart half (astrology, Human Design, Chinese year) leads; the six answers sit
// beside it. Core theme tokens only: nothing here restyles the app.

type ChartLine = { group: 'direction' | 'work' | 'design'; label: string; value: string; note?: string }

const CHART_GROUPS = [
  { key: 'direction', title: 'Where I’m headed' },
  { key: 'work', title: 'How I work' },
  { key: 'design', title: 'My design' },
] as const

export function TeamProfileFace({
  name,
  position,
  avatarUrl,
  answers,
  badges = [],
  chart,
  chartEmpty,
  compact = false,
}: {
  name: string
  position?: string | null
  avatarUrl?: string | null
  answers: TeamProfileAnswers
  /** Headline chart badges: Human Design type and profile, Sun sign, Chinese year. */
  badges?: string[]
  /** The work reading, already worded. Empty when the person has no birth details or has not opted in. */
  chart: ChartLine[]
  /** What to show where the chart would be (a link to add birth details on your own profile). */
  chartEmpty?: React.ReactNode
  compact?: boolean
}) {
  const hint = askHint(name, answers)
  const motives = motiveLabels(answers.motives)
  return (
    <article className="overflow-hidden rounded-card border border-border bg-surface" aria-label={`${name}, team profile`}>
      <header className={cn('flex items-center gap-4 bg-primary-bg', compact ? 'p-4' : 'p-5')}>
        <Avatar src={avatarUrl ?? null} name={name} size={compact ? 'lg' : 'xl'} ring />
        <div className="min-w-0 flex-1">
          <p className={cn('truncate font-display text-text', compact ? 'text-body-lg' : 'text-lead')}>{name}</p>
          {position ? <p className="truncate text-body-sm text-muted">{position}</p> : null}
          {badges.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1" aria-label="Chart at a glance">
              {badges.map((b) => (
                <li key={b}>
                  <Badge tone="primary" size="sm">{b}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      <div className={cn('grid gap-px bg-border', !compact && 'md:grid-cols-2')}>
        <section className="bg-surface p-4" aria-label="How to work with me">
          <p className="mu-label">How to work with me</p>
          <p className="mt-1 text-body-sm text-text">{hint ?? 'Not said yet.'}</p>
          {answers.never ? (
            <p className="mt-2 text-body-sm text-text">
              <span className="font-semibold">Never:</span> {answers.never}
            </p>
          ) : null}
          {motives.length > 0 && <p className="mt-2 text-meta text-muted">Here for: {motives.join(' and ').toLowerCase()}</p>}
        </section>

        <section className="bg-surface p-4" aria-label="Work stages">
          <p className="mu-label">Work stages</p>
          <ol className="mt-2 grid grid-cols-5 gap-1">
            {WORK_STAGES.map((s) => {
              const lit = answers.lights.includes(s.key)
              const drain = answers.drains === s.key
              return (
                <li
                  key={s.key}
                  className={cn(
                    'rounded-card px-1 py-2 text-center text-meta',
                    lit ? 'bg-success-bg font-semibold text-text' : drain ? 'bg-danger-bg text-text line-through' : 'bg-surface-elevated text-muted',
                  )}
                  title={s.blurb}
                >
                  {s.label}
                  <span className="sr-only">{lit ? ', lights me up' : drain ? ', drains me' : ''}</span>
                </li>
              )
            })}
          </ol>
          <p className="mt-2 text-meta text-muted">
            {answers.lights.length ? `Lit up by ${stageLabels(answers.lights).join(', ')}.` : 'No stages picked yet.'}
            {answers.drains ? ` Drained by ${stageLabels([answers.drains])[0]}.` : ''}
          </p>
        </section>

        <section className={cn('bg-surface p-4', !compact && 'md:col-span-2')} aria-label="Chart for work">
          <p className="mu-label">Chart for work</p>
          {chart.length > 0 ? (
            <div className={cn('mt-2 grid gap-4', !compact && 'lg:grid-cols-3')}>
              {CHART_GROUPS.map((g) => {
                const lines = chart.filter((l) => l.group === g.key)
                if (lines.length === 0) return null
                return (
                  <div key={g.key} className="min-w-0 rounded-card bg-surface-elevated p-3">
                    <p className="text-meta font-semibold text-primary-strong">{g.title}</p>
                    <dl className="mt-2 space-y-2">
                      {lines.map((l) => (
                        <div key={l.label} className="min-w-0">
                          <dt className="text-meta text-muted">
                            {l.label} <span className="font-semibold text-text">{l.value}</span>
                          </dt>
                          {l.note ? <dd className="text-body-sm text-text">{l.note}</dd> : null}
                        </div>
                      ))}
                    </dl>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="mt-1 text-body-sm text-muted">{chartEmpty ?? 'No chart yet.'}</div>
          )}
        </section>
      </div>
    </article>
  )
}

/** The link every empty chart points at: your birth chart editor on /team, private to you and admins (LIVE-4095). */
export function AddBirthDetailsLink() {
  return (
    <>
      Add your birth date, and your birth time and city for Human Design and your Midheaven, in{' '}
      <Link href="/team#birth-chart" className="font-semibold text-primary-strong underline">
        Your birth chart
      </Link>
      {' '}below. They stay private to you and Team admins; only the reading shows here.
    </>
  )
}

/** The short version on a Team board card: how to ask them, and their stages. */
export function TeamProfileStrip({ name, answers }: { name: string; answers: TeamProfileAnswers | undefined }) {
  const hint = answers ? askHint(name, answers) : null
  if (!answers || (!hint && answers.lights.length === 0 && !answers.drains && !answers.never)) {
    return <p className="text-meta text-muted">No team profile answers yet. They fill it in at /team.</p>
  }
  return (
    <div className="space-y-2 rounded-card bg-primary-bg p-3">
      {hint ? <p className="text-body-sm text-text">{hint}</p> : null}
      <ol className="flex flex-wrap gap-1" aria-label="Work stages">
        {WORK_STAGES.map((s) => {
          const lit = answers.lights.includes(s.key)
          const drain = answers.drains === s.key
          return (
            <li
              key={s.key}
              className={cn(
                'rounded-full px-2 py-0.5 text-meta',
                lit ? 'bg-success-bg font-semibold text-text' : drain ? 'bg-danger-bg text-text line-through' : 'bg-surface text-muted',
              )}
            >
              {s.label}
              <span className="sr-only">{lit ? ', lights them up' : drain ? ', drains them' : ''}</span>
            </li>
          )
        })}
      </ol>
      {answers.never ? <p className="text-meta text-text"><span className="font-semibold">Never:</span> {answers.never}</p> : null}
    </div>
  )
}
