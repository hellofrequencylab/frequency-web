/** The most people one event, ticket type or program may hold. Past the database's own limit an event used to
 *  fail with "Please try again", which never worked (LIVE-4831). */
export const GROUP_SIZE_MAX = 100_000

export const GROUP_SIZE_ERROR = `The largest group size is ${GROUP_SIZE_MAX.toLocaleString('en-US')}. Leave it blank for unlimited.`

/** A typed group size: a whole number, null for no limit, or 'too-big'. PURE. */
export function parseGroupSize(raw: unknown): number | null | 'too-big' {
  const n = typeof raw === 'string' && raw.trim() ? parseInt(raw.trim(), 10) : NaN
  if (!Number.isFinite(n) || n <= 0) return null
  return n > GROUP_SIZE_MAX ? 'too-big' : n
}
