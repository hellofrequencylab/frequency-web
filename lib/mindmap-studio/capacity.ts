/**
 * How many saved maps and saved revisions one account may keep.
 *
 * The base numbers are what every account has. The expanded numbers (`mindmap_expanded`, 24 maps and
 * 16 revisions) apply when a Space the signed-in account owns holds the add-on in the
 * purchased-allowance ledger, read through the one meter seam. It is not on sale, so today everyone
 * gets the base numbers. The size of a single map (ideas and bytes, model.ts) never changes with it.
 * The only caller is privateMaps in private-maps.ts.
 */
export type MapCapacity = { maps: number; versions: number }
export const baseCapacity: MapCapacity = { maps: 12, versions: 8 }
export const expandedCapacity: MapCapacity = { maps: 24, versions: 16 }
/** The most places any account can ever hold. File names and input checks accept up to this. */
export const MAX_SLOTS = expandedCapacity.maps
type ExpandedMapsDecision = (authUserId: string) => Promise<boolean>

/**
 * Does a Space this account owns hold the expanded allowance right now? `alwaysOn` because the base 12
 * already applies today, so it makes nothing new bite. No profile, no owned Space, an unenforced
 * answer and any failed read are all "no", which leaves the account with what it has today.
 * The imports are inside so the screen, which only needs the numbers, never loads the server half.
 */
export const expandedMapsDecision: ExpandedMapsDecision = async (authUserId) => {
  try {
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const { spaceAllowanceVerdict } = await import('@/lib/pricing/space-allowance')
    const admin = createAdminClient()
    const profile = await admin.from('profiles').select('id').eq('auth_user_id', authUserId).maybeSingle()
    if (profile.error || !profile.data) return false
    const owned = await admin.from('spaces').select('id').eq('owner_profile_id', profile.data.id).eq('status', 'active').limit(25)
    if (owned.error || !owned.data) return false
    for (const { id } of owned.data) {
      const verdict = await spaceAllowanceVerdict(id, 'mindmap_expanded', 0, { alwaysOn: true })
      if (verdict.enforced && verdict.allowance != null && verdict.allowance >= expandedCapacity.maps) return true
    }
    return false
  } catch {
    return false
  }
}

/** The one question the storage code asks. Anything but a plain "yes" gets the base numbers. */
export async function mapCapacity(authUserId: string, decide: ExpandedMapsDecision = expandedMapsDecision): Promise<MapCapacity> {
  try {
    return await decide(authUserId) === true ? expandedCapacity : baseCapacity
  } catch {
    return baseCapacity
  }
}

/**
 * How many revisions of one map to keep on this save. The account's capacity, except that a map which
 * already holds more than the base size keeps what it has: when the add-on ends its history stops
 * growing and is not cut back. (A failed tidy-up can leave base + 1 files, so exactly that many still
 * reads as the base size and is tidied.)
 */
export function versionsToKeep(capacity: MapCapacity, held: number): number {
  if (held <= baseCapacity.versions + 1) return capacity.versions
  return Math.max(capacity.versions, Math.min(held, expandedCapacity.versions))
}
