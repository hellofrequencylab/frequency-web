import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { openPaymentKeys, sealPaymentKeys } from './seal'
import { paypalReady } from './paypal'

// HEALTH-LINE GATEWAY ACCOUNTS (LIVE-4983). One row per Space per gateway in
// commerce_payment_accounts, the Space's OWN NMI or OpenNode account. The table is service-role only
// (RLS on, no grants to anon or authenticated), so every read and write here uses the admin client and
// every caller proves the Space's authority first (connect-actions.ts, the Get paid page's manage gate).
// The keys go in sealed (seal.ts) and are never read back to a browser: the page sees provider,
// status and the last four characters only.
//
// Fails safe: [] or false on any error.

export type HealthLineProvider = 'nmi' | 'opennode'
/** Every gateway a Space connects its own account for: the health line plus PayPal (LIVE-4991). */
type GatewayProvider = HealthLineProvider | 'paypal'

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
export async function openHealthLineKeys(spaceId: string, provider: GatewayProvider): Promise<Record<string, string> | null> {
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
  provider: GatewayProvider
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
export async function removeHealthLineAccount(spaceId: string, provider: GatewayProvider): Promise<boolean> {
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
export async function pendingHealthLineOrderCount(spaceId: string, provider: GatewayProvider): Promise<number | null> {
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

/** The Space's PayPal connection as the Get paid page shows it: status and the merchant id's last four. */
export async function paypalAccountStatus(spaceId: string): Promise<{ status: HealthLineAccount['status']; hint: string | null } | null> {
  try {
    const { data, error } = await createAdminClient()
      .from('commerce_payment_accounts')
      .select('status, key_hint')
      .eq('space_id', spaceId)
      .eq('provider', 'paypal')
      .maybeSingle()
    if (error || !data) return null
    const status = (['pending', 'live', 'failed', 'off'].includes(data.status) ? data.status : 'off') as HealthLineAccount['status']
    return { status, hint: data.key_hint }
  } catch {
    return null
  }
}

/** The Space's connected PayPal merchant id, when PayPal is switched on and the account is live (LIVE-4992). */
export async function paypalMerchantFor(spaceId: string | null): Promise<string | null> {
  if (!spaceId || !paypalReady()) return null
  const keys = await openHealthLineKeys(spaceId, 'paypal')
  return keys?.merchantId && /^[A-Z0-9]{8,20}$/.test(keys.merchantId) ? keys.merchantId : null
}
