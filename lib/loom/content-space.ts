// Legacy Circles and Practices carry the network root id even when personal.
// Explicit Channel ownership uses owner_space_id and does not use this sentinel.
export function contentLoomSpace(spaceId: string | null | undefined, rootId: string | null) {
  return spaceId && spaceId !== rootId ? spaceId : null
}
