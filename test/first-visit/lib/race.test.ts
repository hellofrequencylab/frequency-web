import { describe, expect, it } from 'vitest'
import { createBarrier, expectOneWinner, raceClients, runTwice } from './race'

describe('duplicate operations', () => {
  it('runs in order and keeps a second failure instead of throwing', async () => {
    const seen: number[] = []
    const [first, second] = await runTwice(async (n) => {
      seen.push(n)
      if (n === 2) throw new Error('already done')
      return 'done'
    })
    expect(seen).toEqual([1, 2])
    expect(first).toEqual({ ok: true, value: 'done' })
    expect(second).toMatchObject({ ok: false, error: { message: 'already done' } })
  })
})

describe('two-client race', () => {
  it('catches a check-then-write bug every time by holding both clients at the write', async () => {
    let admitted = 0
    const results = await raceClients(['door A', 'door B'], async (_door, meet) => {
      const free = admitted === 0
      await meet()
      if (free) admitted += 1
      return free
    })
    expect(admitted).toBe(2)
    expect(() => expectOneWinner(results, (v) => v)).toThrow(/got 2/)
  })

  it('names the one winner of an atomic claim', async () => {
    let holder: string | null = null
    const results = await raceClients(['A', 'B', 'C'], async (door, meet) => {
      await meet()
      if (holder) return null
      holder = door
      return door
    })
    expect(expectOneWinner(results, (v) => v !== null)).toBe(holder)
  })

  it('fails when nobody wins, and when a client never reaches the critical point', async () => {
    expect(() => expectOneWinner([{ ok: false, error: new Error('x') }], () => true)).toThrow(/got 0.*threw/)
    const results = await raceClients(['A', 'B'], async (door, meet) => {
      if (door === 'A') await meet()
      return door
    }, 20)
    expect(results[0]).toMatchObject({ ok: false, error: { message: expect.stringContaining('1 of 2') } })
  })

  it('needs two clients', async () => {
    await expect(raceClients(['only'], async () => 1)).rejects.toThrow(/two clients/)
    const barrier = createBarrier(1)
    await barrier.wait()
    expect(barrier.arrived()).toBe(1)
  })
})
