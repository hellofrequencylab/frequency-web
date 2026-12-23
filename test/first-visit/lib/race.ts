// Duplicate-operation and two-client race helpers. Nothing here knows about the app.

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown }

async function settle<T>(run: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await run() }
  } catch (error) {
    return { ok: false, error }
  }
}

/** Run the same operation twice, one after the other: a double tap, a retry, a second scan. */
export async function runTwice<T>(op: (attempt: 1 | 2) => Promise<T>): Promise<[Settled<T>, Settled<T>]> {
  return [await settle(() => op(1)), await settle(() => op(2))]
}

/** A meeting point: every caller waits until `parties` have arrived, then all go on together. */
export function createBarrier(parties: number, timeoutMs = 5_000) {
  let release!: () => void
  let refuse!: (e: Error) => void
  const open = new Promise<void>((resolve, reject) => {
    release = resolve
    refuse = reject
  })
  open.catch(() => {})
  let arrived = 0
  const timer = setTimeout(
    () => refuse(new Error(`barrier timed out: ${arrived} of ${parties} arrived, so the clients never overlapped`)),
    timeoutMs,
  )
  return {
    arrived: () => arrived,
    async wait(): Promise<void> {
      arrived += 1
      if (arrived >= parties) {
        clearTimeout(timer)
        release()
      }
      return open
    },
  }
}

/**
 * Race clients. All of them start together. When an operation has a known critical point, call
 * `meet()` just before it: the clients then hold there until every one has arrived, so the race is
 * forced instead of hoped for. A client that never reaches the point fails the race by timeout.
 */
export async function raceClients<C, T>(
  clients: readonly C[],
  op: (client: C, meet: () => Promise<void>) => Promise<T>,
  timeoutMs?: number,
): Promise<Settled<T>[]> {
  if (clients.length < 2) throw new Error('a race needs at least two clients')
  const start = createBarrier(clients.length, timeoutMs)
  let critical: ReturnType<typeof createBarrier> | undefined
  const meet = () => (critical ??= createBarrier(clients.length, timeoutMs)).wait()
  return Promise.all(clients.map((client) => settle(async () => {
    await start.wait()
    return op(client, meet)
  })))
}

/** Exactly one client won. Throws with every outcome printed otherwise, and returns the winner. */
export function expectOneWinner<T>(results: readonly Settled<T>[], won: (value: T) => boolean): T {
  const winners = results.flatMap((r) => (r.ok && won(r.value) ? [r.value] : []))
  if (winners.length !== 1) {
    const seen = results.map((r) => (r.ok ? JSON.stringify(r.value) : `threw ${String(r.error)}`)).join(' | ')
    throw new Error(`expected exactly one winner, got ${winners.length}: ${seen}`)
  }
  return winners[0]!
}
