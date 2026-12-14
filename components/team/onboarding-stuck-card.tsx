import Link from 'next/link'
import { RowCard } from '@/components/cards/row-card'
import { Avatar } from '@/components/ui/avatar'
import { STUCK_DAYS } from '@/lib/team/onboarding/contract'
import { stuckPeople, type TeamOnboardingRow } from '@/lib/team/onboarding/progress-core'

// THE JANITOR'S STUCK CARD (LIVE-3788). Anyone with an open onboarding task and no check-off for STUCK_DAYS or
// more, most stuck first. Every row links to the Janitor's onboarding page. Server-rendered; the caller checks
// the viewer is the Janitor before loading the rows.

const MANAGE = '/admin/team/onboarding'

export function OnboardingStuckCard({ team }: { team: readonly TeamOnboardingRow[] }) {
  const stuck = stuckPeople(team)
  const working = team.filter((r) => r.progress.daysStuck !== null).length
  return (
    <section aria-label="Team onboarding" className="rounded-card border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-text">Team onboarding</h2>
        <Link href={MANAGE} className="text-body-sm text-primary-strong underline-offset-2 hover:underline">
          Manage onboarding
        </Link>
      </div>
      {stuck.length === 0 ? (
        <p className="mt-2 text-body-sm text-muted">
          {working === 0
            ? 'Nobody has an open onboarding task right now.'
            : `Nobody is stuck. ${working} ${working === 1 ? 'person has' : 'people have'} an open task and checked one off in the last ${STUCK_DAYS} days.`}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {stuck.map((r) => (
            <li key={r.profileId}>
              <RowCard
                href={MANAGE}
                anchor={<Avatar src={r.avatarUrl} name={r.name} size="sm" />}
                title={r.name}
                context={r.progress.current ? `${r.progress.current.track.code}. ${r.progress.current.task.title}` : 'No open task'}
                trailing={<span className="text-body-sm text-text">{r.progress.daysStuck} days</span>}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
