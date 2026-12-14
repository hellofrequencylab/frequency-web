import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { getMyProfileId } from '@/lib/auth'
import { FocusTemplate } from '@/components/templates'
import { FrequencyUtilityCard } from '@/components/frequency/site/pages/legal/legal-reading'
import { SITE_DESIGN } from '@/lib/theme/design'
import { ONBOARDING_HOME } from '@/lib/team/onboarding/contract'
import { ONBOARDING_LINK_PATH, readLinkToken } from '@/lib/team/onboarding/link'
import { redeemOnboardingLink } from '@/lib/team/onboarding/assign-store'

// /team-invite/<token>: a teammate's onboarding link (LIVE-3787, owner 2026-12-14). The Janitor copies it and
// sends it himself; Frequency never emails it. Signed out: sign in first and come back here. Signed in: a good
// link puts the person on the Team with their tracks and lands them on their onboarding. A bad, used, expired
// or revoked link shows one plain line and grants nothing. Single use is enforced in the store, so a repeat
// open by the same person changes nothing.
export const metadata: Metadata = { title: 'Frequency team invite', robots: LINK_ONLY_ROBOTS, referrer: 'no-referrer' }
export const dynamic = 'force-dynamic'

const TITLE = 'This link has closed'
const LINE = 'Ask whoever sent it for a new one.'

export default async function TeamInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  // A token that is not ours never reaches sign-in or the database.
  if (readLinkToken(token)) {
    const profileId = await getMyProfileId()
    if (!profileId) redirect(`/sign-in?next=${encodeURIComponent(`${ONBOARDING_LINK_PATH}/${token}`)}`)
    if ((await redeemOnboardingLink(token, profileId)) === 'ok') redirect(ONBOARDING_HOME)
  }
  if (SITE_DESIGN === 'frequency') {
    return (
      <FrequencyUtilityCard title={TITLE} description={LINE}>
        <Link href="/" className="btn pa">Go to Frequency</Link>
      </FrequencyUtilityCard>
    )
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
      <FocusTemplate title={TITLE} description={LINE} width="narrow" divider={false}>
        <div className="text-center">
          <Link href="/" className="inline-block text-body-sm font-semibold text-primary hover:underline">Go to Frequency</Link>
        </div>
      </FocusTemplate>
    </div>
  )
}
