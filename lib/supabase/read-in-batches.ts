// READ ROWS BY ID, IN BATCHES. One `.in('id', ids)` with a long list makes an address too long to send, and answers with
// at most 1,000 rows. This asks for a few at a time, tries a failed batch once more, and says which ids it could not
// read, so the caller can tell "no such row" from "we do not know".

const BATCH = 100

export async function readInBatches<T>(
  ids: readonly string[],
  read: (batch: string[]) => PromiseLike<{ data: T[] | null; error?: unknown }>,
): Promise<{ rows: T[]; failed: string[] }> {
  const wanted = [...new Set(ids)]
  const rows: T[] = []
  const failed: string[] = []
  const once = async (batch: string[]): Promise<T[] | null> => {
    try {
      const { data, error } = await read(batch)
      if (!error && data) return data
      console.error('[read-in-batches] a batch could not be read', error)
    } catch (err) {
      console.error('[read-in-batches] a batch could not be read', err)
    }
    return null
  }
  for (let i = 0; i < wanted.length; i += BATCH) {
    const batch = wanted.slice(i, i + BATCH)
    const got = (await once(batch)) ?? (await once(batch))
    if (got) rows.push(...got)
    else failed.push(...batch)
  }
  return { rows, failed }
}
