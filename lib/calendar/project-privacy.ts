// PRIVATE PROJECTS, the words and the two questions the screens ask (Projects redesign build brief, step 6;
// owner 2026-12-15: "Space Admins can see Private projects they aren't on. Editors can't."). The database
// is the lock (private.can_read_plan_row, migration 20270350030000); this module only decides what to
// offer and what to say, so a screen never shows a switch the row policy would refuse.

export type ProjectVisibility = 'team' | 'private'

export function projectVisibility(raw: unknown): ProjectVisibility {
  return raw === 'private' ? 'private' : 'team'
}

/** Who may turn Private on or off: a Space Admin, or the project's owner. An Editor who is not the owner
 *  could lock themself out of a project by hiding it, so the switch is not offered to them. */
export function maySetProjectVisibility(input: { isAdmin: boolean; viewerId: string | null; ownerId: string | null }): boolean {
  return input.isAdmin || (!!input.viewerId && input.viewerId === input.ownerId)
}

/** True when the only reason this person reads a Private project is their Admin seat: they do not own
 *  it and are not on it. The page then says so, so an Admin knows the team does not see what they see. */
export function seesPrivateAsAdmin(input: {
  visibility: ProjectVisibility
  isAdmin: boolean
  viewerId: string | null
  ownerId: string | null
  memberIds: readonly string[]
}): boolean {
  if (input.visibility !== 'private' || !input.isAdmin) return false
  if (!input.viewerId) return true
  return input.viewerId !== input.ownerId && !input.memberIds.includes(input.viewerId)
}

/** What a link to a Private project says to someone who is not on it: that it is private, and who to ask. */
export function privateProjectNotice(ownerName: string | null): string {
  return ownerName
    ? `This project is private. Ask ${ownerName} or a Space Admin to add you.`
    : 'This project is private. Ask a Space Admin to add you.'
}
