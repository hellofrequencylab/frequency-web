// A MEMBER'S RECORDED DUES. The sum of one member's Crew dues as the books hold them
// (financial_transactions, revenue_type 'dues', written at checkout by lib/billing/checkout.ts and
// lib/billing/crew-gift-checkout.ts). Service role, server only. FAIL-SAFE: a read error answers null,
// so a caller can tell "could not read" from "paid nothing".

import { createAdminClient } from '@/lib/supabase/admin'

/** Cents of Crew dues recorded for the member (refunds are their own rows and are not netted here). */
export async function recordedDuesCents(profileId: string): Promise<number | null> {
  try {
    const { data, error } = await createAdminClient()
      .from('financial_transactions')
      .select('amount_cents')
      .eq('profile_id', profileId)
      .eq('revenue_type', 'dues')
    if (error) return null
    return (data ?? []).reduce((s, r) => s + Math.max(0, Number(r.amount_cents) || 0), 0)
  } catch {
    return null
  }
}
