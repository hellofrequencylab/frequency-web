// A NUMBER IS EITHER READ OR NOT KNOWN (LIVE-4815). Several Insights readers ignored a failed read and
// carried on with nothing, so the page showed zeros, "Nothing needs attention" or an empty table as facts.
// They also counted one response, which stops at 1,000 rows. These two throw instead, so the section can say
// it could not be read.

type Answer = { data: unknown; error: { message: string } | null }

const PAGE = 1000

/** The data of one read, or a throw naming what was being read. */
export function answered<T>(label: string, { data, error }: Answer): T {
  if (error) throw new Error(`Could not read ${label}: ${error.message}`)
  return data as T
}

/** Every row of a read ordered by a unique key, a page at a time. One failed page throws: a partial count is
 *  a wrong count. */
export async function wholeRead<T>(label: string, page: (from: number, to: number) => PromiseLike<Answer>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const rows = answered<T[] | null>(label, await page(from, from + PAGE - 1)) ?? []
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}
