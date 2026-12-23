import { describe, expect, it } from 'vitest'
import { completeReachRows } from './reach-pages'
import { reachOutcomes } from './reach-outcomes'

function sample(size: number, change?: 'drift' | 'partial' | 'repeat' | 'throw') {
  const data = Array.from({ length: size }, (_, i) => ({ id: String(i + 1).padStart(6, '0') }))
  const after: string[] = []
  function read() {
    let cursor = ''
    const reader = {
      order() { return reader },
      gt(_: string, last: string) { after.push(last); cursor = last; return reader },
      async limit(limit: number) {
        if (cursor && change === 'throw') throw Error('offline')
        const start = Number(cursor)
        const count = size - start + (cursor && change === 'drift' ? 1 : 0)
        const rows = data.slice(start, start + limit)
        if (cursor && change === 'repeat') rows[0] = data[start - 1]
        if (cursor && change === 'partial') rows.pop()
        return { count, data: rows, error: null }
      },
    }
    return reader
  }
  return { read, after }
}

describe('Owner outcome report pagination', () => {
  it('resumes by id and checks the full remainder', async () => {
    const { read, after } = sample(2123)
    const rows = await completeReachRows(read)
    expect(rows).toHaveLength(2123)
    expect(after).toEqual(['001000', '002000'])
    expect(rows?.at(-1)?.id).toBe('002123')
  })
  it.each(['throw', 'drift', 'partial', 'repeat'] as const)('withholds unreliable totals on %s', async (change) => {
    expect(await completeReachRows(sample(2192, change).read)).toBeNull()
  })
  it('does not issue an unlimited series of requests', async () => {
    const { read, after } = sample(25001)
    expect(await completeReachRows(read)).toBeNull()
    expect(after).toEqual([])
  })
  it('does not award unknown channels or ambiguous same-time touches to QR', () => {
    const scan = (medium: string, day: number) => ({ medium, profile_id: 'm', scanned_at: '2026-02-0' + day })
    const book = (day: number) => ({ member_profile_id: 'm', status: 'confirmed', created_at: '2026-02-0' + day })
    const [qr, nfc] = reachOutcomes(
      [scan('unknown', 1), scan('nfc', 3), scan('qr', 3), scan('qr', 3), scan('nfc', 6)],
      [book(2), book(4), book(6)], [],
    )
    expect(qr).toMatchObject({ scans: 2, bookings: 0 })
    expect(nfc).toMatchObject({ scans: 2, bookings: 1 })
  })
})

it('includes exactly 25,000 source rows, but withholds duplicate IDs in a small result', async () => {
  const { read, after } = sample(25_000)
  expect(await completeReachRows(read)).toHaveLength(25_000)
  expect(after).toHaveLength(24)
  const repeated = {
    limit: async () => ({ data: [{ id: 'one' }, { id: 'one' }], count: 2, error: null }),
    order: () => { throw Error('A complete short read should need no pagination') },
  }
  expect(await completeReachRows(() => repeated)).toBeNull()
})

it('withholds a small result with a missing source identifier', async () => {
  expect(await completeReachRows(() => ({
    limit: async () => ({ data: [{ id: '' }], count: 1, error: null }),
    order: () => { throw Error('A complete short read should not need pagination') },
  }))).toBeNull()
})
