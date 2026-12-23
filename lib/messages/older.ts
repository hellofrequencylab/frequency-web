// OLDER MESSAGES, the shared rules (pure). A thread opens on its newest THREAD_PAGE messages; "Load older
// messages" asks for the page before the oldest one on screen. The page, the dock and the action all count
// in the same page size, and read newest first by (created_at, id), so a page boundary that falls between
// two messages of the same instant neither repeats nor skips one.

export const THREAD_PAGE = 100

export interface OlderCursor { created_at: string; id: string }

const ISO = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}(:?\d{2})?)$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The PostgREST filter for "strictly before this message", or null for a cursor that is not one. The
 *  shapes are checked because the values are written into a filter string. The timestamp is passed on as
 *  the database gave it, microseconds and all: a Date would round it and lose the tie. */
export function beforeCursor(cursor: unknown): string | null {
  const c = cursor as Partial<OlderCursor> | null
  if (!c || typeof c.created_at !== 'string' || typeof c.id !== 'string' || !ISO.test(c.created_at) || !UUID.test(c.id)) return null
  return `created_at.lt."${c.created_at}",and(created_at.eq."${c.created_at}",id.lt.${c.id})`
}

/** The oldest message on screen the database knows: a bubble still sending has no row to page from. */
export function oldestOf<M extends OlderCursor>(messages: readonly M[]): OlderCursor | null {
  const first = messages.find(m => UUID.test(m.id))
  return first ? { created_at: first.created_at, id: first.id } : null
}

/** Older rows in front of what is on screen, each message once. */
export function prependOlder<M extends { id: string }>(older: readonly M[], current: readonly M[]): M[] {
  const have = new Set(current.map(m => m.id))
  return [...older.filter(m => !have.has(m.id)), ...current]
}
