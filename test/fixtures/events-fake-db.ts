// A few in-memory tables behind the supabase-js chain the Events code uses, so a test can run the
// real gate and write modules together. It has no constraints, triggers or locks: anything the
// database decides is proved in test/local-db/events_seat_races.py instead.
type Row = Record<string, unknown>
type Result = { data: unknown; error: { code?: string; message: string } | null; count?: number }

export function fakeDb(tables: Record<string, Row[]>, hooks: { beforeUpdate?: (table: string) => void } = {}) {
  let nextId = 0
  return {
    from(table: string) {
      const rows = (tables[table] ??= [])
      const tests: ((r: Row) => boolean)[] = []
      const orders: string[] = []
      let write: (() => Row[]) | null = null
      let limit = Infinity
      const hit = () => rows.filter((r) => tests.every((t) => t(r)))
      const run = (): Row[] => {
        if (write) return write()
        const found = [...hit()]
        found.sort((a, b) => {
          for (const c of orders) if (a[c] !== b[c]) return String(a[c]) < String(b[c]) ? -1 : 1
          return 0
        })
        return found.slice(0, limit)
      }
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
        is: (c: string, v: null) => (tests.push((r) => r[c] === v), q),
        neq: (c: string, v: unknown) => (tests.push((r) => r[c] !== v), q),
        gte: (c: string, v: string | number) => (tests.push((r) => (r[c] as string | number) >= v), q),
        gt: (c: string, v: string | number) => (tests.push((r) => (r[c] as string | number) > v), q),
        in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q),
        order: (c: string) => (orders.push(c), q),
        limit: (n: number) => ((limit = n), q),
        update: (patch: Row) => {
          write = () => {
            hooks.beforeUpdate?.(table)
            const changed = hit()
            changed.forEach((r) => Object.assign(r, patch))
            return changed
          }
          return q
        },
        insert: (row: Row) => {
          write = () => {
            const made = { id: `new-${++nextId}`, ...row }
            rows.push(made)
            return [made]
          }
          return q
        },
        maybeSingle: async (): Promise<Result> => {
          const first = run()[0]
          return { data: first ? { ...first } : null, error: null }
        },
        then: (ok: (v: Result) => unknown) => {
          const found = run()
          return Promise.resolve({ data: found.map((r) => ({ ...r })), error: null, count: found.length }).then(ok)
        },
      }
      return q
    },
  }
}
