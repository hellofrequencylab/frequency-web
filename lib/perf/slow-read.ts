// WHICH READ WAS SLOW (LIVE-4064). A page that waits on a round of reads is as slow as the slowest one, and
// nothing said which. A stopwatch times each named read and, when the whole took longer than the floor,
// writes ONE line to the function log: `[slow-read] <label> <total>ms {"plans":120,"todos":940,...}`.
// It never throws, never changes what a read returns, and writes nothing for a fast page.

/** Below this the page was fast enough that the log line would be noise. */
export const SLOW_READ_FLOOR_MS = 600

export interface SlowReadWatch {
  /** Time one read under a name. Returns the read's own promise result, untouched. */
  time<T>(name: string, read: Promise<T> | T): Promise<T>
  /** Write the line if the whole took longer than the floor. Returns the total, for tests. */
  done(): number
}

export function slowReadWatch(label: string, now: () => number = () => performance.now(), log: (line: string) => void = (line) => console.info(line)): SlowReadWatch {
  const started = now()
  const parts: Record<string, number> = {}
  return {
    async time<T>(name: string, read: Promise<T> | T): Promise<T> {
      const from = now()
      try {
        return await read
      } finally {
        parts[name] = Math.round(now() - from)
      }
    },
    done() {
      const total = Math.round(now() - started)
      if (total >= SLOW_READ_FLOOR_MS) log(`[slow-read] ${label} ${total}ms ${JSON.stringify(parts)}`)
      return total
    },
  }
}
