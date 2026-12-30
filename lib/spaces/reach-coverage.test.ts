import { expect, it } from 'vitest'
import { scanCoverage } from './reach-outcomes'

it('counts signed-in interactions against all channel activity, including anonymous scans', () => {
  expect(scanCoverage([{scans: 5, anonymous: 2}, {scans: 7, anonymous: 5}])).toEqual({ identified: 5, total: 12, percent: '41.7' })
  expect(scanCoverage([{scans: 2, anonymous: 2}])?.percent).toBe('0')
})
it('never invents a rate for absent, empty or inconsistent data', () => {
  for (const rows of [[], [{scans: 0, anonymous: 0}], [{scans: 4, anonymous: 5}], [{scans: -1, anonymous: 0}]]) {
    expect(scanCoverage(rows)).toBeNull()
  }
})
