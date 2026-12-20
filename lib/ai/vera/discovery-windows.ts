const pageSize = 200
const maxPages = 3
const day = 86_400_000

// Events store local clock parts as UTC. Only narrow explicit calendar days
// exactly. Relative days are evaluated in the host zone by eventMatch.
export function eventWindow(args: Record<string, unknown>, now: Date) {
  const date = typeof args.date === 'string' ? args.date.trim().toLowerCase() : ''
  const hour = args.afterHour ?? 0
  if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) return null
  if (!date || date === 'today' || date === 'tomorrow') {
    return { start: new Date(now.getTime() - day).toISOString(), end: null }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const midnight = Date.parse(date + 'T00:00:00Z')
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return null
  return {
    start: new Date(midnight + hour * 3_600_000).toISOString(),
    end: new Date(midnight + day).toISOString(),
  }
}

// Page only when needed. Always filter visibility before adding a result.
// An item may cross a page boundary while the underlying catalog changes.
export async function collectPages<T extends { id: string }>(
  read: (offset: number, size: number) => Promise<{ seen: number; matches: T[] }>,
): Promise<T[]> {
  const found = new Map<string, T>()
  for (let page = 0; page < maxPages; page++) {
    const { seen, matches } = await read(page * pageSize, pageSize)
    for (const item of matches) found.set(item.id, item)
    if (found.size >= 3 || seen < pageSize) break
  }
  return Array.from(found.values())
}
