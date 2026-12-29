'use server'

// CONNECT A SPACE'S OWN HEALTH-LINE GATEWAY (LIVE-4983). Owner 2026-12-29 ("Every Space's shop too"):
// each Space brings its OWN NMI card account and OpenNode Bitcoin account. A merchant account may only
// sell its holder's goods, so Frequency never lends one Space's account to another.
//
// Connect = paste the keys, prove them with a $0 check against the gateway, then seal and store them
// (accounts.ts, seal.ts). Nothing is stored for a key the gateway refuses. Disconnect deletes the row.
//
// AUTHORITY: owner or admin of the Space (canManageMembers), the same authority as every other write on
// the Get paid page (settings/payments/actions.ts), re-proved here on every call. FAIL-CLOSED: an editor,
// a staff previewer or a missing switch changes nothing. Closed while HEALTH_LINE_PAYMENTS_ENABLED is off.
//
// The two $0 checks are private to this file on purpose: a 'use server' export is a public endpoint,
// and a key-checking endpoint is not one the app should offer.

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { readSpaceMembershipFresh } from '@/lib/spaces/membership'
import { envFlag } from '@/lib/env/string'
import { pendingHealthLineOrderCount, removeHealthLineAccount, saveHealthLineAccount, type HealthLineProvider } from './accounts'

export interface ConnectResult {
  ok: boolean
  message: string
}

const KEY_RE = /^[A-Za-z0-9_-]{16,128}$/
const CHECK_TIMEOUT_MS = 10_000

/** $0 check: an NMI Query API read under the private security key. No charge, no card. */
async function verifyNmiKeys(securityKey: string): Promise<ConnectResult> {
  try {
    const res = await fetch('https://secure.nmi.com/api/query.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ security_key: securityKey, report_type: 'test_mode_status' }).toString(),
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      cache: 'no-store',
    })
    const text = await res.text()
    if (!res.ok || /<error_response>/i.test(text) || !/<nm_response/i.test(text)) {
      return { ok: false, message: 'NMI did not accept that security key. Copy it again from NMI under Settings, Security Keys.' }
    }
    if (/<test_mode>\s*(1|on|active|enabled)\s*<\/test_mode>/i.test(text)) {
      return { ok: true, message: 'Connected. Your NMI account is in test mode, so no real cards are charged yet.' }
    }
    return { ok: true, message: 'Connected. Your NMI account is ready for card payments.' }
  } catch {
    return { ok: false, message: 'Could not reach NMI to check the key. Try again in a minute.' }
  }
}

/** $0 check: an OpenNode read under the API key. No invoice is created. */
async function verifyOpenNodeKey(apiKey: string): Promise<ConnectResult> {
  try {
    const res = await fetch('https://api.opennode.com/v1/charges', {
      headers: { Authorization: apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      cache: 'no-store',
    })
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'OpenNode did not accept that key. Make a key with Invoices and Read access in OpenNode, then paste it here.' }
    }
    if (!res.ok) return { ok: false, message: 'OpenNode could not check the key right now. Try again in a minute.' }
    return { ok: true, message: 'Connected. Your OpenNode account is ready for Bitcoin payments.' }
  } catch {
    return { ok: false, message: 'Could not reach OpenNode to check the key. Try again in a minute.' }
  }
}

async function authorise(slug: string): Promise<{ spaceId: string; profileId: string } | null> {
  if (!envFlag('HEALTH_LINE_PAYMENTS_ENABLED')) return null
  const caller = await getCallerProfile()
  if (!caller) return null
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canManageMembers) return null
  // Staff previewing a Space carry full capabilities with no seat. Gateway keys are the seller's money,
  // so only the owner or an active admin of the Space may change them.
  if (space.ownerProfileId !== caller.id) {
    const seat = await readSpaceMembershipFresh(space.id, caller.id)
    if (seat?.status !== 'active' || seat.role !== 'admin') return null
  }
  return { spaceId: space.id, profileId: caller.id }
}

/** A payment in flight is confirmed with the current keys; replacing or deleting them would strand a
 *  buyer who paid. Null when the account may change. */
async function inFlightRefusal(spaceId: string, provider: HealthLineProvider): Promise<ConnectResult | null> {
  const n = await pendingHealthLineOrderCount(spaceId, provider)
  if (n === null) return { ok: false, message: 'Could not check this account right now. Try again.' }
  if (n === 0) return null
  return { ok: false, message: `${n === 1 ? 'An order is' : `${n} orders are`} still being paid on this account. Try again once ${n === 1 ? 'it is' : 'they are'} paid or expired.` }
}

function field(formData: FormData, name: string): string {
  const v = formData.get(name)
  return typeof v === 'string' ? v.trim() : ''
}

export async function connectHealthLineAccount(
  slug: string,
  provider: HealthLineProvider,
  _prev: ConnectResult | null,
  formData: FormData,
): Promise<ConnectResult> {
  const who = await authorise(slug)
  if (!who) return { ok: false, message: 'Only the owner or an admin of this Space can connect a payment account.' }
  const busy = await inFlightRefusal(who.spaceId, provider)
  if (busy) return busy

  let keys: Record<string, string>
  let check: ConnectResult
  if (provider === 'nmi') {
    const securityKey = field(formData, 'securityKey')
    const tokenizationKey = field(formData, 'tokenizationKey')
    const signingKey = field(formData, 'signingKey')
    if (!KEY_RE.test(securityKey) || !KEY_RE.test(tokenizationKey) || !KEY_RE.test(signingKey)) {
      return { ok: false, message: 'Paste all three NMI keys: the private security key, the public tokenization key and the webhook signing key.' }
    }
    check = await verifyNmiKeys(securityKey)
    keys = { securityKey, tokenizationKey, signingKey }
  } else if (provider === 'opennode') {
    const apiKey = field(formData, 'apiKey')
    if (!KEY_RE.test(apiKey)) return { ok: false, message: 'Paste your OpenNode API key.' }
    check = await verifyOpenNodeKey(apiKey)
    keys = { apiKey }
  } else {
    return { ok: false, message: 'Unknown payment account.' }
  }
  if (!check.ok) return check
  // The gateway check is a network round trip; a seat can be revoked meanwhile, so ask again before saving.
  const still = await authorise(slug)
  if (!still || still.spaceId !== who.spaceId) {
    return { ok: false, message: 'Only the owner or an admin of this Space can connect a payment account.' }
  }
  const stillBusy = await inFlightRefusal(who.spaceId, provider)
  if (stillBusy) return stillBusy

  const primary = provider === 'nmi' ? keys.securityKey : keys.apiKey
  const saved = await saveHealthLineAccount({
    spaceId: who.spaceId,
    provider,
    keys,
    keyHint: primary.slice(-4),
    createdBy: who.profileId,
  })
  if (!saved) return { ok: false, message: 'The key checked out, but it could not be saved securely. Nothing was stored. Try again later.' }
  revalidatePath(`/spaces/${slug}/settings/payments`)
  return check
}

export async function disconnectHealthLineAccount(slug: string, provider: HealthLineProvider): Promise<ConnectResult> {
  const who = await authorise(slug)
  if (!who) return { ok: false, message: 'Only the owner or an admin of this Space can disconnect a payment account.' }
  if (provider !== 'nmi' && provider !== 'opennode') return { ok: false, message: 'Unknown payment account.' }
  const busy = await inFlightRefusal(who.spaceId, provider)
  if (busy) return busy
  const removed = await removeHealthLineAccount(who.spaceId, provider)
  if (!removed) return { ok: false, message: 'Could not disconnect. Try again.' }
  revalidatePath(`/spaces/${slug}/settings/payments`)
  return { ok: true, message: 'Disconnected. Its keys are deleted.' }
}
