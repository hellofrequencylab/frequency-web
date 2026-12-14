import { OnboardingCard } from '@/components/team/onboarding-card'
import { getMyOnboarding } from '@/lib/team/onboarding/progress'
import type { CardPanel } from './types'

/** Your onboarding: the viewer's own next onboarding task (LIVE-3788's card, placed on Today). Shown only to
 *  someone on the Team who is still in their core tracks or layers; everyone else gets no card at all. */
export const MyOnboardingDashCard: CardPanel = async ({ ctx }) => {
  const mine = await getMyOnboarding(ctx.viewerId)
  if (!mine.onTeam || (mine.progress.stage !== 'core' && mine.progress.stage !== 'layers')) return null
  return (
    <div className="col-span-1 sm:col-span-2">
      <OnboardingCard progress={mine.progress} showHomeLink />
    </div>
  )
}
