import { notFound, redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { inviteSpaceFor } from '@/lib/hunts/partner-store'

export const metadata = { title: 'Hunt partners' }

// WHERE THE INVITE NOTICE OPENS (LIVE-4612). A bell row carries one id, the Trail, so this finds the
// Space the signed-in member was named for and goes on to the invite. Anyone not named gets a 404.
export const dynamic = 'force-dynamic'

export default async function HuntPartnerInviteNoticePage({ params }: { params: Promise<{ huntId: string }> }) {
  if (!huntSwitchOn('partners')) notFound()
  const { huntId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(huntId)) notFound()
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=/hunts/partners/${huntId}`)
  const spaceId = await inviteSpaceFor(huntId, profileId)
  if (!spaceId) notFound()
  redirect(`/hunts/partners/${huntId}/${spaceId}`)
}
