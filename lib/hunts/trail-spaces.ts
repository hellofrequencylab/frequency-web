import 'server-only'
import { listManagedSpaces } from '@/lib/spaces/managed'
import { getCurrentTeamAccess } from '@/lib/spaces/team-access'

/**
 * The Spaces the signed-in person may run a Trail for (LIVE-4805): the ones they own or hold an active
 * admin seat in, the same standing lib/hunts/authz.ts takes as the Hunt's owner or admin. An editor
 * manages a Space's pages but not its Trails. Each Space is asked again now, so a changed seat drops out.
 */
export async function trailSpaces(): Promise<{ id: string; name: string }[]> {
  const managed = await listManagedSpaces()
  const allowed = await Promise.all(managed.map(async (s) => (await getCurrentTeamAccess(s.id).catch(() => null))?.isAdmin === true))
  return managed.filter((_, i) => allowed[i]).map((s) => ({ id: s.id, name: s.name }))
}
