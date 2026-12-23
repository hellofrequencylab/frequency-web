// WHO A SEND REACHES IS READ WHOLE OR NOT AT ALL. PostgREST returns at most 1,000 rows per response
// (supabase/config.toml max_rows and the hosted default) whatever `.limit()` asks for, and says nothing
// about the rest, so an audience read in one request quietly lost everyone past the first thousand.
// This walks the table by id, a page at a time. A page that fails throws AudienceReadError: a caller that
// is about to send stops, and a caller that only draws a list may fall back to an empty one. Nobody ever
// gets the half that happened to load.

const AUDIENCE_PAGE = 1000

export class AudienceReadError extends Error {
  constructor(what: string) {
    super(`The ${what} could not be read in full.`)
    this.name = 'AudienceReadError'
  }
}

export interface RowQuery {
  gt: (col: string, val: string) => RowQuery
  order: (col: string, o: { ascending: boolean }) => RowQuery
  limit: (n: number) => PromiseLike<{ data: Record<string, unknown>[] | null; error?: unknown }>
}

/** Every row of a filtered query, in id order. `query` makes a fresh one each time and must select `id`:
 *  reading on from the last id keeps the walk whole while people join or leave part way through it. */
export async function readEveryRow(what: string, query: () => unknown): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = []
  let last: string | null = null
  for (;;) {
    let next = query() as RowQuery
    if (last) next = next.gt('id', last)
    const { data, error } = await next.order('id', { ascending: true }).limit(AUDIENCE_PAGE)
    if (error || !data) throw new AudienceReadError(what)
    rows.push(...data)
    if (data.length < AUDIENCE_PAGE) return rows
    const id = data[data.length - 1].id
    // A walk that cannot move on would repeat itself for ever, or stop short: neither is an audience.
    if (typeof id !== 'string' || (last !== null && id <= last)) throw new AudienceReadError(what)
    last = id
  }
}

/** Rows for a long list of ids, asked for in parts short enough for a URL. A failed part throws. */
export async function readRowsForIds(what: string, ids: readonly string[], query: (part: string[]) => PromiseLike<{ data: unknown[] | null; error?: unknown }>): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await query(ids.slice(i, i + 200))
    if (error || !data) throw new AudienceReadError(what)
    rows.push(...(data as Record<string, unknown>[]))
  }
  return rows
}

/** `strict` for a send: a read that fails throws AudienceReadError. Otherwise it degrades to empty. */
export interface AudienceReadOptions { strict?: boolean }

export async function orEmpty<T>(read: Promise<T>, empty: T, options: AudienceReadOptions = {}): Promise<T> {
  try { return await read } catch (error) {
    if (options.strict) throw error instanceof AudienceReadError ? error : new AudienceReadError('audience')
    return empty
  }
}
