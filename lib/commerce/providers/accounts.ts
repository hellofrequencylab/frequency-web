import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { openPaymentKeys, sealPaymentKeys } from './seal'

// HEALTH-LINE GATEWAY ACCOUNTS (LIVE-4983). One row per Space per gateway in
// commerce_payment_accounts, the Space's OWN NMI or OpenNode account. The table is service-role only
// (RLS on, no grants to anon or authenticated), so every read and write here uses the admin client and
// every caller proves the Space's authority first (connect-actions.ts, the Get paid page's manage gate).
// The keys go in sealed (seal.ts) and are never read back to a browser: the page sees provider,
// status and the last four characters only.
//
// Fails safe: [] or false on any error.

export type HealthLineProvider = 'nmi' | 'opennode'

export interface HealthLineAccount {
  provider: HealthLineProvider
  status: 'pending' | 'live' | 'failed' | 'off'
  keyHint: string | null
  lastCheckedAt: string | null
}

export async function listHealthLineAccounts(spaceId: string): Promise<HealthLineAccount[]> {
  try {
    const { data, error } = await createAdminClient()
      .from('commerce_payment_accounts')
      .select('provider, status, key_hint, last_checked_at')
      .eq('space_id', spaceId)
    if (error || !data) return []
    return data
      .filter((r) => r.provider === 'nmi' || r.provider === 'opennode')
      .map((r) => ({
        provider: r.provider as HealthLineProvider,
        status: (['pending', 'live', 'failed', 'off'].includes(r.status) ? r.status : 'off') as HealthLineAccount['status'],
        keyHint: r.key_hint,
        lastCheckedAt: r.last_checked_at,
      }))
  } catch {
    return []
  }
}

/** The Space's LIVE gateways, card first, for routeCart. [] on any error, so a health-line cart refuses. */
export async function liveHealthLineProviders(spaceId: string | null): Promise<HealthLineProvider[]> {
  if (!spaceId) return []
  const rows = await listHealthLineAccounts(spaceId)
  return (['nmi', 'opennode'] as const).filter((p) => rows.some((r) => r.provider === p && r.status === 'live'))
}

/** The opened keys of the Space's LIVE account for one gateway. Server only; never sent to a browser. */
export async function openHealthLineKeys(spaceId: string, provider: HealthLineProvider): Promise<Record<string, string> | null> {
  try {
    const { data, error } = await createAdminClient()
      .from('commerce_payment_accounts')
      .select('status, sealed_keys')
      .eq('space_id', spaceId)
      .eq('provider', provider)
      .maybeSingle()
    if (error || !data || data.status !== 'live') return null
    return openPaymentKeys({ spaceId, provider }, data.sealed_keys)
  } catch {
    return null
  }
}

/** Seals the keys and writes the Space's one row for this gateway. False when the seal key is missing. */
export async function saveHealthLineAccount(input: {
  spaceId: string
  provider: HealthLineProvider
  keys: Record<string, string>
  keyHint: string
  createdBy: string
}): Promise<boolean> {
  const sealed = sealPaymentKeys({ spaceId: input.spaceId, provider: input.provider }, input.keys)
  if (!sealed) return false
  try {
    const now = new Date().toISOString()
    const { error } = await createAdminClient()
      .from('commerce_payment_accounts')
      .upsert(
        {
          space_id: input.spaceId,
          provider: input.provider,
          status: 'live',
          sealed_keys: sealed,
          key_hint: input.keyHint,
          last_checked_at: now,
          last_error: null,
          created_by: input.createdBy,
          updated_at: now,
        },
        { onConflict: 'space_id,provider' },
      )
    return !error
  } catch {
    return false
  }
}

/** Disconnect: the row and its sealed keys are deleted, not kept switched off. */
export async function removeHealthLineAccount(spaceId: string, provider: HealthLineProvider): Promise<boolean> {
  try {
    const { error } = await createAdminClient()
      .from('commerce_payment_accounts')
      .delete()
      .eq('space_id', spaceId)
      .eq('provider', provider)
    return !error
  } catch {
    return false
  }
}

/** Pending orders that already carry a payment on this gateway. Null when unreadable (callers refuse). */
export async function pendingHealthLineOrderCount(spaceId: string, provider: HealthLineProvider): Promise<number | null> {
  try {
    const { count, error } = await createAdminClient()
      .from('commerce_orders')
      .select('id', { count: 'exact', head: true })
      .eq('owner_space_id', spaceId)
      .eq('payment_provider', provider)
      .eq('status', 'pending')
      .not('provider_txn_id', 'is', null)
    return error ? null : (count ?? 0)
  } catch {
    return null
  }
}
