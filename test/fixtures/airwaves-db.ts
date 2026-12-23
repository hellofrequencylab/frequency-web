// An in-memory stand-in for the Supabase admin client, for Airwaves tests only. It filters and
// writes real rows so a test reads stored state after a mutation. It is a MOCK: it proves the
// app-layer checks, never a database constraint, lock or race (those run in test/local-db).

export type Row = Record<string, unknown>

export interface FakeDb {
  tables: Record<string, Row[]>
  /** Every write, in order: `update recordings`, `delete podcast_shows`, `rpc airwaves_save_episode`. */
  writes: string[]
  /** Every signed link request: `[bucket, path, seconds]`. */
  signed: Array<[string, string, number]>
  /** Set to make the next signed link request fail. */
  failSigning: boolean
  client: () => unknown
}

export function fakeAirwavesDb(): FakeDb {
  const state: FakeDb = { tables: {}, writes: [], signed: [], failSigning: false, client: () => client }

  function from(table: string) {
    const rows = () => (state.tables[table] ??= [])
    const filters: Array<(row: Row) => boolean> = []
    let mode: 'select' | 'update' | 'delete' = 'select'
    let patch: Row = {}
    let inserted: Row[] | null = null
    let cap = Infinity

    const matched = () => rows().filter((row) => filters.every((test) => test(row)))
    const run = (): { data: Row[]; error: null } => {
      if (inserted) return { data: inserted, error: null }
      if (mode === 'update') {
        const hit = matched()
        for (const row of hit) Object.assign(row, patch)
        return { data: hit, error: null }
      }
      if (mode === 'delete') {
        const hit = matched()
        state.tables[table] = rows().filter((row) => !hit.includes(row))
        return { data: hit, error: null }
      }
      return { data: matched().slice(0, cap), error: null }
    }

    const query = {
      select: () => query,
      eq(key: string, value: unknown) { filters.push((row) => row[key] === value); return query },
      in(key: string, values: unknown[]) { filters.push((row) => values.includes(row[key])); return query },
      order: () => query,
      limit(n: number) { cap = n; return query },
      range: () => query,
      insert(row: Row | Row[]) {
        state.writes.push(`insert ${table}`)
        inserted = (Array.isArray(row) ? row : [row]).map((r) => ({ id: `new-${rows().length + 1}`, ...r }))
        rows().push(...inserted)
        return query
      },
      update(next: Row) { state.writes.push(`update ${table}`); mode = 'update'; patch = next; return query },
      delete() { state.writes.push(`delete ${table}`); mode = 'delete'; return query },
      async maybeSingle() { const { data } = run(); return { data: data[0] ?? null, error: null } },
      then<T>(resolve: (value: { data: Row[]; error: null }) => T) { return Promise.resolve(run()).then(resolve) },
    }
    return query
  }

  const client = {
    from,
    async rpc(name: string, args: Row) {
      state.writes.push(`rpc ${name}`)
      if (name !== 'airwaves_save_episode') return { data: null, error: { message: 'unknown function' } }
      const rows = (state.tables.airwaves_saved_episodes ??= [])
      const held = rows.filter((row) => row.profile_id === args.p_profile)
      const existing = held.find((row) => row.recording_id === args.p_recording)
      if (existing) {
        existing.title = args.p_title ?? existing.title
        existing.show_title = args.p_show_title ?? existing.show_title
        return { data: true, error: null }
      }
      if (held.length >= 200) return { data: false, error: null }
      rows.push({
        profile_id: args.p_profile, recording_id: args.p_recording, title: args.p_title ?? null,
        show_title: args.p_show_title ?? null, saved_at: new Date(Date.UTC(2027, 0, 1, 0, 0, rows.length)).toISOString(),
      })
      return { data: true, error: null }
    },
    storage: {
      from: (bucket: string) => ({
        async createSignedUrl(path: string, seconds: number) {
          state.signed.push([bucket, path, seconds])
          if (state.failSigning) return { data: null, error: { message: 'signing unavailable' } }
          return { data: { signedUrl: `https://storage.example.test/sign/${bucket}/${path}?token=t&ttl=${seconds}` }, error: null }
        },
      }),
    },
  }
  return state
}
