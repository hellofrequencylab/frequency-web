import { expect, it } from 'vitest'
import { reachPeriod, reachTotalsOnly } from './reach-outcomes'

it('words the period, and refuses an unreadable or backwards one', () => {
  expect(reachPeriod('2026-12-31T10:00:00Z', '2027-01-30T10:00:00Z')).toEqual({ label: 'Dec 31, 2026 to Jan 30, 2027, UTC days', file: '2026-12-31-to-2027-01-30' })
  expect(reachPeriod('nope', '2027-01-30')).toBeNull()
  expect(reachPeriod('2027-01-30', '2027-01-30')).toBeNull()
})
it('keeps a true zero apart from a missing or impossible count', async () => {
  expect(await reachTotalsOnly(async () => 0)).toEqual([])
  expect(await reachTotalsOnly(async (c) => (c === 'nfc' ? null : 5))).toBeNull()
  expect(await reachTotalsOnly(async (_c, guests) => (guests ? 6 : 5))).toBeNull()
  expect(await reachTotalsOnly(async () => { throw new Error('offline') })).toBeNull()
})
