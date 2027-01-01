import type { Metadata } from 'next'
import Link from 'next/link'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { getBuildViewer } from '@/lib/build-access/store'
import { buildGate } from '../_library/gate'
import { BuildLocked, BuildPanel, BuildShell } from '../_library/library-chrome'
import { ownsPlan, readPlan } from './plan'
import { LaunchBook } from './launch-book'
import './creator-beta.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Creator Beta',
  description: 'A private planning page in the Frequency library.',
  robots: LINK_ONLY_ROBOTS,
  referrer: 'no-referrer',
}

export default async function CreatorBetaPage() {
  const locked = await buildGate('creator-beta')
  if (locked) return locked
  const { profileId } = await getBuildViewer()
  if (!await ownsPlan(profileId)) {
    return <BuildLocked restricted signedIn={!!profileId} next="/build/creator-beta" />
  }
  const plan = await readPlan(profileId)
  return (
    <BuildShell signedIn>
      {plan ? (
        <>
          <LaunchBook plan={plan} />
          <PrivatePageTracker page="/build/creator-beta" />
        </>
      ) : (
        <BuildPanel tag="Creator Beta" title="Plan unavailable" actions={<Link className="bl-btn bl-ghost" href="/build">Back to the library</Link>}>
          <p>The current plan could not be loaded. Try again in a moment.</p>
        </BuildPanel>
      )}
    </BuildShell>
  )
}
