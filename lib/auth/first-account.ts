// THE FIRST-ACCOUNT SETUP for every way in (SCAN-1361). The /join induction has always stamped a new
// member's first touch, credited the person whose code they scanned and recorded an entry-point A/B
// conversion. Accounts made through the builders (/launch-your-business and the quick builders) or
// /sign-in never pass through it, so they kept none of it: in production on 2026-11-27, 14 of the 26
// members who joined since 21 Sep had no record of where they came from.
//
// It also gives the beta Crew comp the induction gives. It sends no welcome email: the member welcome
// is written for members, and whether operators get it too is an owner call (noted on SCAN-1371).
//
// This runs the account-level half at the sign-in seams (the auth callback and the password finish),
// for a NEW account only, and only when the person is not on the way into /join: the induction keeps
// running its own copy, with the referral cookie still in place, so its record and its join bonus are
// unchanged. Every step is idempotent (first write wins, each cookie is cleared once used) and
// fail-safe: nothing here is ever worth failing a sign-in for.

import { createAdminClient } from '@/lib/supabase/admin'
import { mergeProfileMeta } from '@/lib/profiles/meta'
import { persistAcquisition } from '@/lib/attribution/acquisition'
import { resolveAcquisition, stampAcquisitionTag } from '@/lib/attribution/server'
import { applyEntryPointConversion, applyReferralAttribution } from '@/lib/qr/referral'
import { BETA_MEMBERS_GET_CREW } from '@/lib/onboarding/funnel-script'
import type { Json } from '@/lib/database.types'

/**
 * Stamp first touch, credit a scanned referral, record an entry-point conversion and comp beta Crew
 * for a new account. The acquisition record is read BEFORE the referral step, which clears the fq_ref cookie
 * the record names. Never throws.
 */
export async function runFirstAccountSetup(profileId: string): Promise<void> {
  try {
    const record = await resolveAcquisition()
    const db = createAdminClient()
    const { data: me } = await db.from('profiles').select('meta').eq('id', profileId).maybeSingle()
    const meta = (me?.meta ?? {}) as Record<string, unknown>
    if (me && !meta.acquisition) {
      await mergeProfileMeta(db, profileId, { acquisition: record as unknown as Json })
      await stampAcquisitionTag(profileId, record)
    }
  } catch {
    /* attribution is best-effort */
  }
  await applyReferralAttribution(profileId).catch(() => {})
  await applyEntryPointConversion(profileId).catch(() => {})
  await persistAcquisition(profileId).catch(() => {})
  // The beta Crew comp every new member gets (BETA_MEMBERS_GET_CREW, the same guarded write as the
  // induction's grantBetaCrew): only a free member is lifted, so a paid rung is never touched.
  if (BETA_MEMBERS_GET_CREW) {
    try {
      await createAdminClient().from('profiles').update({ membership_tier: 'crew' }).eq('id', profileId).eq('membership_tier', 'free')
    } catch {
      /* best-effort */
    }
  }
}
