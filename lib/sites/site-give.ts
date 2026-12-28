import { getDonationAsk, type DonationAsk } from '@/lib/spaces/donations'
import { spaceCanTakeDonations } from '@/lib/billing/space-donation-checkout'

// THE SPACE WEBSITE'S GIVE PAGE (LIVE-4895, Theme Kit feature map: Donations -> Give). `/give` is a page of the site when
// the Space has published an ACTIVE fund and that fund can take a gift (a payout account behind it). A saved website page
// the owner named `give` always wins over this one. Anything else is not a page of the site, and no menu links to it.

export const SITE_GIVE_SLUG = 'give'

export interface SiteGive {
  ask: DonationAsk & { id: string }
}

/** The fund the Give page draws, or null when the site has no Give page. */
export async function readSiteGive(spaceId: string): Promise<SiteGive | null> {
  const [ask, canGive] = await Promise.all([getDonationAsk(spaceId), spaceCanTakeDonations(spaceId)])
  if (!ask?.id || !ask.isActive || !canGive) return null
  return { ask: { ...ask, id: ask.id } }
}
