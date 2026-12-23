import { notFound, redirect } from 'next/navigation'
import { holdFor } from '@/lib/create-space/handoff'
import { LaunchClockSlot } from '@/components/launch/launch-clock-slot'
import { LaunchFlow } from '@/components/launch/launch-flow'
import { DashboardTemplate } from '@/components/templates'
import { getMyProfileId } from '@/lib/auth'
import { launchHomeHref, spotlightArrivalGoesHome } from '@/lib/launch/destination'
import { launchSystemEnabled } from '@/lib/launch/enabled'
import { flowHeading, flowView } from '@/lib/launch/flow'
import { loadSpotlightAnswers } from '@/lib/launch/flow-io'
import { prefillAnswers } from '@/lib/launch/known'
import { loadKnownProfile } from '@/lib/launch/known-io'
import { readPendingLaunch } from '@/lib/launch/pending-io'
import { spaceChoices } from '@/lib/launch/space-choice'
import { listOwnedSpaces } from '@/lib/launch/spaces-io'
import { getActiveLaunch } from '@/lib/launch/store'

export const metadata = { title: 'Your launch: Spotlight' }

// The launch page (VLS-07, VLS-09): one page for the whole launch. The Spotlight form first; once it is published the
// same page shows the live preview, the form to change it, and the stages still to come. Open to a signed-out visitor:
// an account is asked for at Publish (the action holds their answers and sends them to sign in). Answers held from an
// earlier try fill the form again. Dark while LAUNCH_SYSTEM_ENABLED is off.
export default async function SpotlightStepPage({ searchParams }: { searchParams: Promise<{ e?: string; new?: string; go?: string }> }) {
  if (!launchSystemEnabled()) notFound()
  const { e, new: startNew, go } = await searchParams
  const profileId = await getMyProfileId()
  const launch = profileId ? await getActiveLaunch(profileId) : null
  // A launch already started has one home. Only a link from inside the flow (go=1), an error line or the new-Space choice stays here.
  if (spotlightArrivalGoesHome({ hasLaunch: !!launch, go, e, new: startNew })) redirect(launchHomeHref({ signedIn: true }))
  const view = flowView(launch)
  const saved = view.slug ? await loadSpotlightAnswers(launch) : null
  const typed = launch?.resume?.draft ? holdFor(launch.resume.draft).answers.spotlight : (await readPendingLaunch())?.answers.spotlight
  // With nothing saved or typed yet, the person's own profile (name, bio, website) fills the form.
  const known = !saved && !typed && profileId ? await loadKnownProfile(profileId) : null
  const held = saved ?? (typed ? { name: typed.name ?? '', line: typed.line ?? '', link: typed.link ?? '' } : known ? prefillAnswers(null, null, known) : null)
  // A person with Spaces of their own is asked which one this is for, so what exists fills the page.
  const owned = profileId && !launch?.spaceId && startNew !== '1' ? await listOwnedSpaces(profileId) : []
  const choices = owned.length > 0 ? spaceChoices(owned) : undefined
  return (
    <DashboardTemplate {...flowHeading(view)} adminBar={false} width="default">
      {launch && profileId ? (
        <LaunchClockSlot launchId={launch.id} ownerId={profileId} stages={view.stages.map((s) => s.label)} stagesDone={view.stages.filter((s) => s.state === 'live').length} done={view.stages.filter((s) => s.state === 'live').length} total={view.stages.length} />
      ) : null}
      <LaunchFlow view={view} answers={held} errorCode={typeof e === 'string' ? e : undefined} signedIn={!!profileId} choices={choices} />
    </DashboardTemplate>
  )
}
