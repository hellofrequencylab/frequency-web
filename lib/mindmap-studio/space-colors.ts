import 'server-only'
import { listSeatedSpaces } from '@/lib/spaces/operated'
import { getSpaceById } from '@/lib/spaces/store'

export type SpaceColor = { id: string; name: string; color: string }

/** The brand color of each Space whose team this member is on, for drawing a map in it. A Space that kept a
 *  Frequency color has none of its own, so it is left out. Fail-safe: a map can always use Frequency's colors. */
export async function spaceColors(profileId: string): Promise<SpaceColor[]> {
  try {
    const seats = (await listSeatedSpaces(profileId)).slice(0, 12)
    const found = await Promise.all(seats.map(async ({ id, name }) => ({ id, name, color: (await getSpaceById(id))?.brandAccent ?? '' })))
    return found.filter(s => /^#[0-9a-f]{6}$/i.test(s.color))
  } catch { return [] }
}
