import { getActiveTemplates, templatesEnabled } from '@/lib/circles/templates-data'
import { houseProgramByStarter } from './house-programs'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { mayRunProgram } from './program-access'
import { listManagedSpaces } from '@/lib/spaces/managed'

/** No operator preview or implicit destination. The caller chooses one of their own Spaces. */
export async function academySpace(profileId: string, slug: string) {
  const managed = (await listManagedSpaces()).find((s) => s.slug === slug)
  if (!managed) return null
  const space = await getVisibleSpaceBySlug(slug, profileId)
  if (!space || space.id !== managed.id) return null
  // PATH A BOUNDARY: the seat and the `program` entitlement, read on this call (program-access.ts).
  if (!(await mayRunProgram(space, profileId))) return null
  return managed
}

/** The same public catalog as Starter Circles, never an operator's private Program kit. */
export async function academyStarters() {
  if (!(await templatesEnabled())) return []
  return (await getActiveTemplates()).filter((t) => t.isActive && t.ownerSpaceId === null && houseProgramByStarter(t.slug))
}
