// A QUEUED CARD SCAN THAT ALREADY COUNTED. A counter scanner resends a scan when it lost the reply. If the
// first send landed and the resend arrives after midnight, the ledger sees a new member day and adds a second
// stamp for one visit. So a queued scan first asks whether the member was already checked in here on the day it
// was taken. The device's clock can only prove a repeat: it never adds a day, and a first-time queued scan is
// still credited on the day the server resolves.

import { createAdminClient } from '@/lib/supabase/admin'
import { captureWindowKey } from '@/lib/engagement/capture'
import { resolveMemberDay } from '@/lib/member-day'
import { readCheckinNode } from '@/lib/spaces/checkin'
import { sha256Hex } from './credentials'
import { findActiveCard, type ScannerDevice } from './store'

const LOOKBACK_MS = 30 * 86_400_000

/** True when this queued scan repeats a check-in that already counted on an earlier day. */
export async function queuedScanAlreadyCounted(
  device: ScannerDevice,
  cardToken: string,
  scannedAtSeconds: unknown,
  now: Date = new Date(),
): Promise<boolean> {
  const at = Number(scannedAtSeconds) * 1000
  if (!Number.isFinite(at) || at <= 0 || at > now.getTime() || at < now.getTime() - LOOKBACK_MS) return false
  const card = await findActiveCard(sha256Hex(cardToken))
  if (!card || (card.spaceId !== null && card.spaceId !== device.spaceId)) return false
  const [then, today] = await Promise.all([
    resolveMemberDay(card.profileId, null, new Date(at)),
    resolveMemberDay(card.profileId, null, now),
  ])
  if (then === today) return false
  const node = await readCheckinNode(device.spaceId)
  if (!node) return false
  const { data, error } = await createAdminClient()
    .from('engagement_events')
    .select('id')
    .eq('idempotency_key', `node:${captureWindowKey(node.id, card.profileId, 'repeatable', then)}`)
    .limit(1)
  // The device keeps a scan it gets a 5xx for, so an unread ledger waits rather than risking a second stamp.
  if (error) throw error
  return (data ?? []).length > 0
}
