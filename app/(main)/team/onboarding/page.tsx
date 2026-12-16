import Link from 'next/link'
import { FocusTemplate } from '@/components/templates'
import { Avatar } from '@/components/ui/avatar'
import { ProgressRing } from '@/components/journey/nav/progress-ring'
import { OnboardingCard } from '@/components/team/onboarding-card'
import { OnboardingStuckCard } from '@/components/team/onboarding-stuck-card'
import { requireProfileId } from '@/lib/auth'
import { getStaffMember } from '@/lib/staff'
import { log } from '@/lib/log'
import { getMyOnboarding, loadTeamOnboarding } from '@/lib/team/onboarding/progress'
import type { TrackProgress } from '@/lib/team/onboarding/progress-core'

// /team/onboarding: YOUR ONBOARDING (owner 2026-12-14, LIVE-3788). A teammate's sign-in lands here while a core
// track is open. It shows the track they are on, the next task with one button into its lesson, a ring per
// track, the layers that are still locked and why, and their buddy. The Janitor also sees who is stuck.
//
// Every state is drawn as what it is: not on the Team, nothing assigned, tasks not loaded, core open, core done
// with layers left, all done, and a failed read (logged, and said plainly).

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your onboarding', robots: { index: false } }

const STATE_LABEL: Record<TrackProgress['state'], string> = {
  done: 'Done',
  open: 'Open',
  locked: 'Locked',
  unassigned: 'Not started',
  unloaded: 'Not loaded',
}

function TrackRow({ track }: { track: TrackProgress }) {
  const quiet = track.state !== 'open' && track.state !== 'done'
  return (
    <li className="flex items-center gap-4 rounded-card border border-border bg-surface p-4">
      <ProgressRing value={track.percent} size={48} label={`${track.title}: ${track.done} of ${track.total} tasks done`}>
        <span className="text-meta font-semibold text-text">{track.code}</span>
      </ProgressRing>
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${quiet ? 'text-muted' : 'text-text'}`}>{track.title}</p>
        <p className="text-meta text-muted">
          {STATE_LABEL[track.state]}
          {track.total > 0 ? ` · ${track.done} of ${track.total} tasks` : ''}
        </p>
        {track.reason ? <p className="text-body-sm text-muted">{track.reason}</p> : null}
        {track.current ? (
          <p className="text-body-sm">
            <Link href={track.current.href} className="text-primary-strong underline-offset-2 hover:underline">
              Next: {track.current.title}
            </Link>
          </p>
        ) : null}
      </div>
    </li>
  )
}

export default async function YourOnboardingPage() {
  const profileId = await requireProfileId()
  const staff = await getStaffMember()
  // Janitor and Admin both see the team list (LIVE-3842).
  const isJanitor = staff?.role === 'owner' || staff?.role === 'admin'

  const [mine, team] = await Promise.all([
    getMyOnboarding(profileId).catch((err: unknown) => {
      log.error('team_onboarding.page_read_failed', { error: err instanceof Error ? err.message : String(err) })
      return null
    }),
    isJanitor
      ? loadTeamOnboarding().catch((err: unknown) => {
          log.error('team_onboarding.team_read_failed', { error: err instanceof Error ? err.message : String(err) })
          return null
        })
      : Promise.resolve(undefined),
  ])

  const janitor =
    team === undefined ? null : team === null ? (
      <p role="alert" className="rounded-card bg-danger-bg p-3 text-body-sm text-text">
        The team&apos;s onboarding did not load. Try again in a moment.
      </p>
    ) : (
      <OnboardingStuckCard team={team} />
    )

  if (mine === null) {
    return (
      <FocusTemplate eyebrow="Team" title="Your onboarding" width="wide">
        <p role="alert" className="rounded-card bg-danger-bg p-3 text-body-sm text-text">
          Your onboarding did not load. Nothing is lost. Try again in a moment.
        </p>
        {janitor ? <div className="mt-8">{janitor}</div> : null}
      </FocusTemplate>
    )
  }

  if (!mine.onTeam) {
    return (
      <FocusTemplate eyebrow="Team" title="Your onboarding" description="This page is for people on the Frequency Team." width="wide">
        <p className="text-body text-muted">
          If you help run Frequency in Operations, on the Crew or as a collaborator, ask Daniel to add you to the Team. Then your onboarding lives here.
        </p>
        {janitor ? <div className="mt-8">{janitor}</div> : null}
      </FocusTemplate>
    )
  }

  const { progress, buddy } = mine
  const core = progress.tracks.filter((t) => t.level === 1)
  const layers = progress.tracks.filter((t) => t.level !== 1)
  const description =
    progress.stage === 'done'
      ? 'Every track is done.'
      : progress.stage === 'layers'
        ? 'The core is done. Your layers are below.'
        : 'One task at a time: tour it, build it in your sandbox, play with it, check it off.'

  return (
    <FocusTemplate eyebrow="Team" title="Your onboarding" description={description} width="wide">
      <OnboardingCard progress={progress} />

      <section aria-labelledby="core-tracks" className="mt-8">
        <h2 id="core-tracks" className="font-semibold text-text">Core</h2>
        <p className="text-meta text-muted">Everyone on the Team does these three, in order.</p>
        <ul className="mt-3 space-y-3">
          {core.map((t) => (
            <TrackRow key={t.slug} track={t} />
          ))}
        </ul>
      </section>

      {layers.length > 0 ? (
        <section aria-labelledby="layer-tracks" className="mt-8">
          <h2 id="layer-tracks" className="font-semibold text-text">Your layers</h2>
          <p className="text-meta text-muted">These come from your role. They open when the core is done.</p>
          <ul className="mt-3 space-y-3">
            {layers.map((t) => (
              <TrackRow key={t.slug} track={t} />
            ))}
          </ul>
        </section>
      ) : null}

      {buddy ? (
        <section aria-labelledby="your-buddy" className="mt-8 flex items-center gap-3 rounded-card border border-border bg-surface p-4">
          <Avatar src={buddy.avatarUrl} name={buddy.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="your-buddy" className="text-meta text-muted">Your buddy</h2>
            <p className="font-semibold text-text">{buddy.name}</p>
            <p className="text-body-sm text-muted">Stuck on a task? Ask them first.</p>
          </div>
          <Link href="/messages" className="text-body-sm text-primary-strong underline-offset-2 hover:underline">
            Message
          </Link>
        </section>
      ) : null}

      <p className="mt-8 text-body-sm text-muted">
        Your{' '}
        <Link href="/team" className="text-primary-strong underline-offset-2 hover:underline">
          team profile
        </Link>{' '}
        is what your teammates see beside every ask.
      </p>

      {janitor ? <div className="mt-10">{janitor}</div> : null}
    </FocusTemplate>
  )
}
