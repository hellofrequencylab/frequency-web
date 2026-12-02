// CREW SPACE TOOLS FOLLOW THE OWNER (LIVE-2830, R8, owner ruling 2026-12-02).
//
// A Space owned by a member who pays for Crew carries the Crew Space tools in its reserved
// `entitlements.crew` namespace (lib/spaces/entitlements.ts CREW_NAMESPACE). This module is the ONLY
// writer of that namespace. It reads the owner's billed Crew (isBilledCrew, never the beta grant or a
// comp) and SETS-TO-TARGET the namespace on every Space they own: the full CREW_SPACE_ENTITLEMENT_KEYS
// while they pay, nothing once they stop. It never touches `plan`, the `billing` namespace or a
// top-level hand grant, so meters stay at the free Space size and selling stays off.
//
// Called after every write that can change the answer: the Stripe webhook's tier writes, the Crew
// checkout return page, Space create, Space claim and an owner transfer.
//
//   * IDEMPOTENT: a Space already at the target is not written.
//   * FAIL-SAFE: it never throws into the caller. A failed read or write returns { ok: false } and is
//     logged, so a billing event or a Space create is never broken by it.
//   * FLAG-OFF NO-OP: while CREW_SPACE_TOOLS is off it reads and writes nothing.
//   * COMPARE-AND-SWAP: a Space is written only while its entitlements still hold what was read, with
//     one re-read and retry, so a concurrent plan change or function toggle is never lost.
//
// Server-only (service-role writes).

import { CREW_SPACE_ENTITLEMENT_KEYS } from './plans'
import {
  BILLED_CREW_COLUMNS,
  CREW_SPACE_NAMESPACE as CREW_NAMESPACE,
  crewSpaceToolsOn,
  isBilledCrew,
  type BilledCrewRow,
} from './billed-crew'

/** How many of one person's Spaces the sync reaches. Spaces past the cap keep what they had, which is
 *  the safe direction for a grant and is logged so a revoke that missed one is visible. */
const OWNED_SPACES_SYNCED = 50

export interface CrewSpaceSyncResult {
  ok: boolean
  /** 'flag_off' when the switch is off (nothing read or written), 'no_profile', or 'error'. */
  reason?: 'flag_off' | 'no_profile' | 'error'
  /** Does the owner pay for Crew? Set once the profile was read. */
  billedCrew?: boolean
  /** How many Spaces were written (the rest were already at the target). */
  written?: number
}

function asBlob(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
}

/** The next `spaces.entitlements` blob with the `crew` namespace set to exactly `keys`, or null when the
 *  blob already matches (nothing to write). An empty `keys` removes the namespace. Every other key,
 *  `billing` and the top-level hand grants included, is copied through untouched. PURE. */
export function nextEntitlementsWithCrew(
  current: unknown,
  keys: readonly string[],
): Record<string, unknown> | null {
  const blob = asBlob(current)
  const existing = asBlob(blob[CREW_NAMESPACE])
  const target: Record<string, boolean> = {}
  for (const key of keys) target[key] = true

  const existingKeys = Object.keys(existing).filter((k) => existing[k] === true).sort()
  const targetKeys = Object.keys(target).sort()
  const sameKeys =
    existingKeys.length === targetKeys.length && existingKeys.every((k, i) => k === targetKeys[i])
  const clean = Object.keys(existing).length === existingKeys.length
  const present = CREW_NAMESPACE in blob
  if (targetKeys.length === 0 ? !present : sameKeys && clean && present) return null

  const next: Record<string, unknown> = { ...blob }
  if (targetKeys.length === 0) delete next[CREW_NAMESPACE]
  else next[CREW_NAMESPACE] = target
  return next
}

/** The slice of the admin client the sync uses. */
interface SyncQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  eq: (column: string, value: string) => SyncQuery
  is: (column: string, value: null) => SyncQuery
  limit: (n: number) => SyncQuery
  select: (columns: string) => SyncQuery
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>
}
interface SyncDb {
  from: (table: string) => {
    select: (columns: string) => SyncQuery
    update: (values: Record<string, unknown>) => SyncQuery
  }
}

interface OwnedSpace {
  id: string
  entitlements: unknown
}

/** One compare-and-swap write: the blob is written only while `entitlements` still holds exactly what
 *  was read, so a concurrent setSpacePlan or function toggle is never overwritten with a stale copy.
 *  'raced' when the row changed (or left this owner) in between. */
async function casWrite(
  db: SyncDb,
  row: OwnedSpace,
  next: Record<string, unknown>,
  profileId: string,
): Promise<'written' | 'raced' | 'error'> {
  let query = db
    .from('spaces')
    .update({ entitlements: next })
    .eq('id', row.id)
    .eq('owner_profile_id', profileId)
  query = row.entitlements == null ? query.is('entitlements', null) : query.eq('entitlements', JSON.stringify(row.entitlements))
  const { data, error } = await query.select('id')
  if (error) return 'error'
  return Array.isArray(data) && data.length > 0 ? 'written' : 'raced'
}

/** Write one Space to its target, re-reading and retrying ONCE when a concurrent write won the race.
 *  Only the crew namespace ever differs between what was read and what is written. */
async function syncOneSpace(
  db: SyncDb,
  row: OwnedSpace,
  keys: readonly string[],
  profileId: string,
): Promise<'written' | 'unchanged' | 'error'> {
  let current = row
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const next = nextEntitlementsWithCrew(current.entitlements, keys)
    if (!next) return 'unchanged'
    const outcome = await casWrite(db, current, next, profileId)
    if (outcome !== 'raced') return outcome
    if (attempt === 1) break
    // Scoped to the id AND the owner, so a Space transferred in between is left for the new owner's sync.
    const { data, error } = await db
      .from('spaces')
      .select('id, entitlements')
      .eq('id', row.id)
      .eq('owner_profile_id', profileId)
      .maybeSingle()
    if (error) return 'error'
    if (!data) return 'unchanged'
    current = data as OwnedSpace
  }
  console.error('[crew-space-sync] Space kept changing under the sync, left for the next event', row.id)
  return 'error'
}

/** Bring every Space this person owns to the Crew Space tools they are owed right now. See the header
 *  for the guarantees. Never throws. */
export async function syncCrewSpaceEntitlements(
  profileId: string | null | undefined,
): Promise<CrewSpaceSyncResult> {
  if (!crewSpaceToolsOn()) return { ok: true, reason: 'flag_off' }
  if (!profileId) return { ok: false, reason: 'no_profile' }
  try {
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const db = createAdminClient() as unknown as SyncDb

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select(BILLED_CREW_COLUMNS)
      .eq('id', profileId)
      .maybeSingle()
    if (profileError || !profile) {
      console.error('[crew-space-sync] profile unreadable, nothing written', profileId)
      return { ok: false, reason: 'error' }
    }
    const billedCrew = isBilledCrew(profile as BilledCrewRow)
    const keys = billedCrew ? CREW_SPACE_ENTITLEMENT_KEYS : []

    const { data: spaces, error: spacesError } = await db
      .from('spaces')
      .select('id, entitlements')
      .eq('owner_profile_id', profileId)
      .limit(OWNED_SPACES_SYNCED + 1)
    if (spacesError || !Array.isArray(spaces)) {
      console.error('[crew-space-sync] owned Spaces unreadable, nothing written', profileId)
      return { ok: false, reason: 'error', billedCrew }
    }
    if (spaces.length > OWNED_SPACES_SYNCED) {
      console.error('[crew-space-sync] owner has more Spaces than the sync reaches', profileId)
    }

    let written = 0
    let failed = false
    for (const row of (spaces as OwnedSpace[]).slice(0, OWNED_SPACES_SYNCED)) {
      const outcome = await syncOneSpace(db, row, keys, profileId)
      if (outcome === 'written') written += 1
      else if (outcome === 'error') {
        failed = true
        console.error('[crew-space-sync] Space write failed', row.id)
      }
    }
    return failed ? { ok: false, reason: 'error', billedCrew, written } : { ok: true, billedCrew, written }
  } catch (e) {
    console.error('[crew-space-sync] failed, nothing more written', e instanceof Error ? e.message : e)
    return { ok: false, reason: 'error' }
  }
}
