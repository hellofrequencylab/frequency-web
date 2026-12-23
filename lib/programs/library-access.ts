// Who may READ a Program in the Program Library (Path B, round 4, decision 8).
//
// The Library's floor is a community Host, and a member becomes a Host by starting any Circle. For
// a Program FREQUENCY runs that floor is the whole rule. A Program a SPACE runs is that Space's own
// back end (its kit drafts, its Chapters, its to-do list), so it is read only by:
//   - staff: the same test the write gate uses (authorizeAction 'admin' / the community desk);
//   - the Space's own people: its owner, or anyone holding an ACTIVE seat on it, whatever the role.
// Everyone else gets nothing: the list leaves the Program out before any count is read, and the
// detail page answers exactly as it does for a slug that does not exist.
//
// The seat is read from the database on each page load, so a removed or suspended seat stops
// reading on the next request. The Space's customers (`space_memberships`) are NOT admitted: this
// is the back end, and they have the Program's public Channel.
//
// PATH A BOUNDARY (the `program` entitlement). Reading needs a seat only, not the paid Program
// tool, so a Space whose plan lapsed can still see what it wrote. Writing needs the tool, and that
// decision is made at the three call sites that write.

import { authorizeAction } from '@/lib/admin/guard'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import type { CommunityRole, WebRole } from '@/lib/core/roles'

interface LibraryCaller {
  id: string
  community_role: CommunityRole
  webRole: WebRole
}

/** Answers "may this caller read a Program run by this Space?" (null = Frequency runs it). */
type LibraryReader = (ownerSpaceId: string | null) => Promise<boolean>

export async function libraryReaderFor(caller: LibraryCaller): Promise<LibraryReader> {
  const staff = await authorizeAction(caller, 'admin', 'community').then(() => true, () => false)
  const seats = new Map<string, Promise<boolean>>()
  const seated = async (spaceId: string): Promise<boolean> => {
    try {
      const space = await getSpaceById(spaceId)
      if (!space) return false
      const caps = await getSpaceCapabilities(space, caller.id)
      return caps.isOwner || caps.role !== null
    } catch {
      return false // a seat that cannot be read is not a seat
    }
  }
  return async (ownerSpaceId) => {
    if (ownerSpaceId === null || staff) return true
    let answer = seats.get(ownerSpaceId)
    if (!answer) seats.set(ownerSpaceId, (answer = seated(ownerSpaceId)))
    return answer
  }
}
