import 'server-only'
import type { SpaceLike } from '@/lib/spaces/entitlements'
import { getCurrentTeamAccess } from '@/lib/spaces/team-access'

type ProgramSpace = { featureRoles?: unknown; plan?: string | null } & SpaceLike

// Programs, Chapters and Academy use the same current seat and server plan.
// Never infer a grant from the supplied object or from the pricing rehearsal.
export async function mayRunProgram(space: ProgramSpace | null | undefined, profileId: string | null | undefined): Promise<boolean> {
  if (!space?.id || !profileId) return false
  try {
    const access = await getCurrentTeamAccess(space.id, 'program')
    return access?.actor === profileId && access.space.id === space.id && access.canEditProfile
  } catch {
    return false
  }
}
