// The initial small read does not need ordering. When truncated, restart in ID order.
type Page<T> = PromiseLike<{ data: T[] | null; count: number | null; error: unknown }>
type Reader<T> = {
  limit: (size: number) => Page<T>
  order: (key: 'id', options: { ascending: boolean }) => {
    gt: (key: 'id', value: string) => { limit: (size: number) => Page<T> }
    limit: (size: number) => Page<T>
  }
}

export async function completeReachRows<T extends { id: string }>(read: () => Reader<T>): Promise<T[] | null> {
  const size = 1000
  try {
    const { data, count, error } = await read().limit(size)
    if (error || !data || count == null || count > 25000) return null
    if (!Number.isSafeInteger(count) || count < 0) return null
    if (data.length === count) {
      // The small-result path must reject repeated source rows too.
      const ids = data.map(row => row.id)
      if (ids.some(id => typeof id !== 'string' || !id.trim())) return null
      if (new Set(ids).size !== ids.length) return null
      return data
    }
    if (data.length !== size || count < size) return null
    const result: T[] = []
    let last = ''
    while (result.length < count) {
      const query = read().order('id', { ascending: true })
      const remaining = count - result.length
      const batch = await (last ? query.gt('id', last) : query).limit(size)
      if (batch.error || !batch.data || batch.count !== remaining ||
          batch.data.length !== Math.min(size, remaining)) return null
      for (const row of batch.data) {
        if (!row.id || row.id <= last) return null
        result.push(row)
        last = row.id
      }
    }
    return result
  } catch {
    return null
  }
}
