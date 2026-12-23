import Link from 'next/link'
import { CalendarPlus } from 'lucide-react'
import { notFound, redirect } from 'next/navigation'
import { CarriedPictures } from '@/components/launch/carried-pictures'
import { LaunchFlow } from '@/components/launch/launch-flow'
import { launchUploadKinds } from '@/lib/launch/carry-pictures'
import { DashboardTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { getMyProfileId } from '@/lib/auth'
import { launchSystemEnabled } from '@/lib/launch/enabled'
import { firstEventAsk } from '@/lib/launch/first-event'
import { flowHeading, flowView } from '@/lib/launch/flow'
import { loadSpotlightAnswers } from '@/lib/launch/flow-io'
import { publishedView, stepFromSlug } from '@/lib/launch/published'
import { launchStepHref } from '@/lib/launch/steps'
import { getActiveLaunch } from '@/lib/launch/store'

export const metadata = { title: 'Your launch' }

// /launch/step/<step>/published (VLS-09): where a step lands once it has made its real thing. Read under the person's
// own session, so it only ever shows their own launch. A step that is not published sends them back to the step. Dark
// while LAUNCH_SYSTEM_ENABLED is off.
export default async function PublishedPage({ params }: { params: Promise<{ step: string }> }) {
  if (!launchSystemEnabled()) notFound()
  const step = stepFromSlug((await params).step)
  if (!step) notFound()
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in')
  const launch = await getActiveLaunch(profileId)
  if (!launch) redirect('/launch')
  const view = publishedView(launch, step)
  if (view.kind === 'not_yet') redirect(launchStepHref(step))
  const flow = flowView(launch)
  // The builder's own pictures (LIVE-3346): the ones the visitor chose to use ride to the Space they just made.
  const kinds = step === 'spotlight' ? launchUploadKinds(launch) : []
  // The first event (LIVE-3512): a Space that just went live with nothing on its calendar is asked for one date first.
  const ask = step === 'spotlight' ? await firstEventAsk(profileId, launch.steps.spotlight?.ref ?? null) : null
  return (
    <DashboardTemplate {...flowHeading(flow)} adminBar={false} width="default">
      {kinds.length ? <CarriedPictures kinds={kinds} /> : null}
      {ask ? (
        <EmptyState
          icon={CalendarPlus}
          title="Put your first event on the calendar"
          description={`${ask.spaceName} is live. One date gives people a reason to come, and it shows up on the town calendar near you.`}
          action={
            <Link href={ask.href} className={buttonClasses('primary', 'md')}>
              Post your first event
            </Link>
          }
        />
      ) : null}
      <LaunchFlow view={flow} answers={await loadSpotlightAnswers(launch)} signedIn />
    </DashboardTemplate>
  )
}
