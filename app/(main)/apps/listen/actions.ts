'use server'

import { redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { savedEpisodes } from '@/lib/airwaves/saved'
import { buyerDownloadUrl } from '@/lib/commerce/purchase-library'
import { rateLimitOk } from '@/lib/rate-limit'

export async function openPurchase(itemId: string, host: string) {
  const profile = await getMyProfileId()
  if (!profile) redirect('/sign-in?next=/apps/listen')
  const url = await buyerDownloadUrl(profile, itemId, host)
  redirect(url ?? '/apps/listen?unavailable=1')
}

export async function loadBookmarks(ids: string[]) {
  const profile = await getMyProfileId()
  if (!profile || !await rateLimitOk('listen-bookmarks', profile, 60, '1 m', { whenUnconfigured: 'allow' })) return null
  return savedEpisodes(profile, ids)
}
