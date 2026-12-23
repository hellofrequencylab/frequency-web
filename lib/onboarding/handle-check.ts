/**
 * Is this handle free? true or false as /api/check-handle answered, or null when nobody answered: offline, or too
 * many checks in a minute (LIVE-4669). "We do not know" is not "taken", and the profile's own unique
 * rule still decides at the end.
 */
export async function checkHandle(handle: string, userId?: string): Promise<boolean | null> {
  try {
    const own = userId ? `&userId=${encodeURIComponent(userId)}` : ''
    const res = await fetch(`/api/check-handle?handle=${encodeURIComponent(handle)}${own}`)
    if (res.ok === false) return null
    const { available } = (await res.json()) as { available?: unknown }
    return typeof available === 'boolean' ? available : null
  } catch {
    return null
  }
}
