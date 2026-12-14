import { describe, expect, it, vi } from 'vitest'

// React's cache() only remembers inside a server request. Here it is swapped for a plain memo keyed on the
// arguments, which is what one request looks like, so the wiring around it can be checked.
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
    const seen = new Map<string, R>()
    return (...args: A): R => {
      const key = JSON.stringify(args)
      if (!seen.has(key)) seen.set(key, fn(...args))
      return seen.get(key) as R
    }
  },
}))

import { perRequest, requestNow } from './request-now'

describe('one read per request (LIVE-3747)', () => {
  it('hands every caller in a request the same instant', () => {
    expect(requestNow()).toBe(requestNow())
  })

  it('runs a loader once for one instant, however many cards ask', async () => {
    const compute = vi.fn(async (now: Date) => now.toISOString())
    const load = perRequest(compute)
    const at = new Date('2026-12-14T20:00:00Z')
    const [a, b, c] = await Promise.all([load(at), load(new Date(at.getTime())), load(at)])
    expect(compute).toHaveBeenCalledTimes(1)
    expect([a, b, c]).toEqual(['2026-12-14T20:00:00.000Z', '2026-12-14T20:00:00.000Z', '2026-12-14T20:00:00.000Z'])
  })

  it('runs again for a different instant, so a caller with its own clock reads fresh', async () => {
    const compute = vi.fn(async (now: Date) => now.getTime())
    const load = perRequest(compute)
    await load(new Date(1000))
    await load(new Date(2000))
    expect(compute).toHaveBeenCalledTimes(2)
  })

  it('shares a failure too, so a broken read is not retried by every card', async () => {
    const compute = vi.fn(async () => { throw new Error('down') })
    const load = perRequest(compute)
    await expect(load(new Date(1))).rejects.toThrow('down')
    await expect(load(new Date(1))).rejects.toThrow('down')
    expect(compute).toHaveBeenCalledTimes(1)
  })
})
