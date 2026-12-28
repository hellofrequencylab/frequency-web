// SEC-082 (Aikido AI code audit 1579651765): re-seeding a Space is many writes (identity, preferences,
// hours, FAQs, events), and a claim used to be able to land between the "is it claimed?" check and
// those writes, so a re-apply could overwrite a Space its owner had just claimed. The seeder now
// holds a short lease in spaces.preferences while it writes, and claimSpace's compare-and-set refuses
// while a live lease stands. Order matters: the lease is written FIRST, then the claim is re-checked,
// so a claim that committed before the lease is seen, and one that comes after is refused.

import { patchSpacePreferences } from '@/lib/spaces/store'
import { isSpaceClaimed, SEED_LEASE_KEY } from '@/lib/spaces/claim'

/** How long a re-seed may hold the Space. A crashed seed frees it by itself after this. */
export const SEED_LEASE_MS = 10 * 60 * 1000

export type SeedLease = 'held' | 'claimed' | 'unavailable'

/** Take the seed lease on an unclaimed Space. 'claimed' when its owner already claimed it. */
export async function acquireSeedLease(spaceId: string, now: Date = new Date()): Promise<SeedLease> {
  const until = new Date(now.getTime() + SEED_LEASE_MS).toISOString()
  const set = await patchSpacePreferences(spaceId, { [SEED_LEASE_KEY]: until })
  if (!set) return 'unavailable'
  if (await isSpaceClaimed(spaceId)) {
    await releaseSeedLease(spaceId)
    return 'claimed'
  }
  return 'held'
}

/** Drop the seed lease. Best-effort: an unreleased lease expires after SEED_LEASE_MS. */
export async function releaseSeedLease(spaceId: string): Promise<void> {
  await patchSpacePreferences(spaceId, { [SEED_LEASE_KEY]: null }).catch(() => false)
}
