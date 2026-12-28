'use server'

import { getMyProfileId } from '@/lib/auth'
import { createMarketplaceReport, type ReportTargetKind } from '@/lib/commerce/reports'
import { areaOpenToCaller, LISTING_GONE, readConnectListing } from '@/lib/marketplace/listing-access'
import { createAdminClient } from '@/lib/supabase/admin'
import { rateLimitOk } from '@/lib/rate-limit'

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
  // SEC-062 (Aikido AI code audit 2026-12-28): reports are throttled per member and only file
  // against something that exists (an order only by the person who bought it).
  if (!REPORT_KINDS.has(targetKind)) return { error: LISTING_GONE }
  if (!(await rateLimitOk('marketplace-report', reporterId, 10, '1 h', { whenUnconfigured: 'allow' }))) {
    return { error: 'You have sent a lot of reports. Try again in an hour.' }
  }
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
  if (targetKind !== 'listing') {
    // Products, orders and profiles are keyed by uuid; anything else cannot exist (and would error the read).
    if (!UUID_RE.test(targetId)) return { error: LISTING_GONE }
    try {
      if (!(await reportTargetExists(targetKind, targetId, reporterId))) return { error: LISTING_GONE }
    } catch {
      return { error: 'Could not file the report. Try again.' }
    }
  }
  const ok = await createMarketplaceReport({ reporterId, targetKind, targetId, reason, detail })
  return ok ? { ok: true } : { error: 'Could not file the report. Try again.' }
}

const REPORT_KINDS = new Set<ReportTargetKind>(['listing', 'product', 'order', 'profile'])
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Does the reported product, order or profile exist for this reporter? An order counts only for its
 *  buyer. Throws on a failed read, so an outage is "try again", not "gone". */
async function reportTargetExists(kind: ReportTargetKind, id: string, reporterId: string): Promise<boolean> {
  const db = createAdminClient()
  const read =
    kind === 'product'
      ? db.from('commerce_products').select('id').eq('id', id).maybeSingle()
      : kind === 'order'
        ? db.from('commerce_orders').select('id').eq('id', id).eq('buyer_profile_id', reporterId).maybeSingle()
        : db.from('profiles').select('id').eq('id', id).eq('is_active', true).maybeSingle()
  const { data, error } = await read
  if (error) throw new Error(error.message)
  return !!data
}

