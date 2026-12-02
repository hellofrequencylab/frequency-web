// WHO MAY DELETE A PROJECT FOR GOOD (owner 2026-12-01: Delete forever, LIVE-2665). Delete cannot be
// undone and can take the project's deal with it, so it is narrower than editing: the project's owner,
// the person who started it, or a Space admin (the owner counts). Any other Editor can still move it to
// Deferred. The RLS delete policy admits every content writer, so this gate lives in the action. PURE.

export const DELETE_PROJECT_REFUSED = 'Only the project owner, the person who started it, or a Space admin can delete it for good. Move it to Deferred instead.'

export function mayDeleteProject(
  plan: { ownerProfileId: string | null; createdBy: string | null },
  viewerId: string,
  isSpaceAdmin: boolean,
): boolean {
  if (isSpaceAdmin) return true
  return plan.ownerProfileId === viewerId || plan.createdBy === viewerId
}
