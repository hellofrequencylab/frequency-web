import { vi } from 'vitest'

// A controlled clock. It fakes Date and nothing else, so sockets, child processes and timers still
// run. It does NOT move the clock inside Postgres: SQL that calls now() reads real time. A journey
// that uses both starts this clock at real time and moves only the app side forward.

export interface ControlledClock {
  now(): Date
  iso(): string
  /** Move by milliseconds. Refuses to go backwards: use `set` when a test means to. */
  advance(ms: number): void
  set(at: string | number | Date): void
  restore(): void
}

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

export function controlClock(start: string | number | Date = Date.now()): ControlledClock {
  const at = new Date(start)
  if (Number.isNaN(at.getTime())) throw new Error(`controlClock: not a date: ${String(start)}`)
  vi.useFakeTimers({ toFake: ['Date'], now: at })
  return {
    now: () => new Date(),
    iso: () => new Date().toISOString(),
    advance(ms) {
      if (!(ms >= 0)) throw new Error('advance() only moves forward; use set() to go back')
      vi.setSystemTime(Date.now() + ms)
    },
    set(next) {
      vi.setSystemTime(new Date(next))
    },
    restore() {
      vi.useRealTimers()
    },
  }
}
