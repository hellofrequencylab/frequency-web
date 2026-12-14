import { OnboardingStuckCard } from '@/components/team/onboarding-stuck-card'
import { loadTeamOnboarding } from '@/lib/team/onboarding/progress'
import type { CardPanel } from './types'

/** Team onboarding: anyone with an open onboarding task and no check-off for three days or more (LIVE-3788's
 *  card, placed on Today). The loader throws on a failed read, so a failure shows a plain line. */
export const OnboardingStuckDashCard: CardPanel = async () => {
  let team: Awaited<ReturnType<typeof loadTeamOnboarding>>
  try {
    team = await loadTeamOnboarding()
  } catch {
    return (
      <div className="col-span-1 sm:col-span-2">
        <p className="rounded-card border border-border bg-surface p-5 text-body-sm text-muted">Team onboarding could not be read just now.</p>
      </div>
    )
  }
  return (
    <div className="col-span-1 sm:col-span-2">
      <OnboardingStuckCard team={team} />
    </div>
  )
}
