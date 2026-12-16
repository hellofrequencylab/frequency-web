import { beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1476. The live Plan list reads in pages of 200, so a Space with more than 200 projects keeps its
// older ones on Today, the digest and the Projects board.

vi.mock('server-only', () => ({}))
const warn = vi.fn()
vi.mock('@/lib/log', () => ({ log: { info: vi.fn(), warn: (...a: unknown[]) => warn(...a), error: vi.fn() } }))
vi.mock('./plans', async (orig) => ({ ...(await orig<typeof import('./plans')>()), mapPlanRow: (r: { id: string }) => ({ id: r.id }) }))

let total = 0
const ranges: [number, number][] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => {
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'is', 'or', 'order']) c[m] = () => c
      c.range = (from: number, to: number) => {
        ranges.push([from, to])
        const n = Math.max(0, Math.min(to + 1, total) - from)
        return Promise.resolve({ data: Array.from({ length: n }, (_, i) => ({ id: `p${from + i}` })), error: null })
      }
      return c
    },
  }),
}))

import { listSpacePlans } from './plans-store'

beforeEach(() => { ranges.length = 0; warn.mockClear() })

describe('listSpacePlans (SCAN-1476)', () => {
  it('reads past 200 live projects', async () => {
    total = 450
    const plans = await listSpacePlans('s1')
    expect(plans).toHaveLength(450)
    expect(ranges).toEqual([[0, 199], [200, 399], [400, 599]])
  })

  it('stops after one read for a small Space', async () => {
    total = 14
    expect(await listSpacePlans('s1')).toHaveLength(14)
    expect(ranges).toHaveLength(1)
  })

  it('logs when a Space reaches the ceiling instead of cutting it silently', async () => {
    total = 5000
    expect(await listSpacePlans('s1')).toHaveLength(2000)
    expect(warn).toHaveBeenCalledWith('calendar.plan.list_ceiling', expect.objectContaining({ space_id: 's1' }))
  })
})
