import { describe, expect, it } from 'vitest'
import { SLOW_READ_FLOOR_MS, slowReadWatch } from './slow-read'

describe('slowReadWatch (LIVE-4064)', () => {
  it('names each read and its time once the whole was slow, and hands every result back untouched', async () => {
    let clock = 0
    const lines: string[] = []
    const watch = slowReadWatch('projects', () => clock, (l) => lines.push(l))
    const slow = new Promise<string>((resolve) => setTimeout(() => { clock = 900; resolve('rows') }, 0))
    expect(await watch.time('plans', slow)).toBe('rows')
    expect(await watch.time('team', 7)).toBe(7)
    expect(watch.done()).toBe(900)
    expect(lines).toEqual(['[slow-read] projects 900ms {"plans":900,"team":0}'])
  })

  it('writes nothing for a fast page, and still times a read that throws', async () => {
    let clock = 0
    const lines: string[] = []
    const watch = slowReadWatch('calendar', () => clock, (l) => lines.push(l))
    await expect(watch.time('bad', Promise.reject(new Error('no')))).rejects.toThrow('no')
    clock = SLOW_READ_FLOOR_MS - 1
    watch.done()
    expect(lines).toEqual([])
  })
})
