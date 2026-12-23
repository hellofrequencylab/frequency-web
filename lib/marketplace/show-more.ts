// How much of a board is loaded. "Show more" grows one list instead of turning pages, so the instant find,
// Near me and Sort keep working over everything on screen. PURE.

const MAX = 400

/** The number of listings to show for `?show=`, in whole steps, never past the ceiling. */
export function showCount(raw: string | undefined, step: number): number {
  const n = Math.ceil((Number(raw) || step) / step) * step
  return Math.min(Math.max(n, step), Math.floor(MAX / step) * step)
}

/** The link that loads one more step, or null when everything is shown (or the ceiling is reached). */
export function showMoreHref(path: string, params: Record<string, string | string[] | undefined>, shown: number, step: number, hasMore: boolean): string | null {
  if (!hasMore || shown + step > MAX) return null
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (k === 'show' || !v) continue
    for (const one of Array.isArray(v) ? v : [v]) q.append(k, one)
  }
  q.set('show', String(shown + step))
  return `${path}?${q}`
}
