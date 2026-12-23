'use server'

import { getMyProfileId } from '@/lib/auth'
import { createMarketplaceReport, type ReportTargetKind } from '@/lib/commerce/reports'
import { areaOpenToCaller, LISTING_GONE, readConnectListing } from '@/lib/marketplace/listing-access'
import { createAdminClient } from '@/lib/supabase/admin'

// Trust & Safety: a member flags a listing / product / profile. Files into
// marketplace_reports for the operator queue (/admin/marketplace/reports).

export async function reportTargetAction(
  targetKind: ReportTargetKind,
  targetId: string,
  reason: string,
  detail?: string,
): Promise<{ ok?: true; error?: string }> {
  const reporterId = await getMyProfileId()
  if (!reporterId) return { error: 'Sign in to report.' }
  if (!reason?.trim()) return { error: 'Pick a reason.' }
  if (targetKind === 'listing') {
    // One kind covers Housing and Classifieds. A closed listing can still be reported; one that does not
    // exist, or sits in an area this member cannot open, cannot.
    try {
      const db = createAdminClient()
      const listing =
        (await readConnectListing(db, 'listing', targetId)) ?? (await readConnectListing(db, 'market_listing', targetId))
      if (!listing || !(await areaOpenToCaller(listing.area))) return { error: LISTING_GONE }
    } catch {
      return { error: 'Could not file the report. Try again.' }
    }
  }
  const ok = await createMarketplaceReport({ reporterId, targetKind, targetId, reason, detail })
  return ok ? { ok: true } : { error: 'Could not file the report. Try again.' }
}
