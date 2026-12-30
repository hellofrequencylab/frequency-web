import { it, expect } from 'vitest'
import { reachOutcomes, reachOutcomesInWindow } from './reach-outcomes'

const day = (n: number) => new Date(Date.UTC(2026, 11, n)).toISOString()
const scan = (n: number, medium = 'qr', profile_id: string | null = 'member-a') => ({ scanned_at: day(n), profile_id, medium })
const visit = (n: number, kind = 'visit') => ({ created_at: day(n), profile_id: 'member-a', visit_day: day(n).slice(0, 10), kind })
const book = (n: number, status = 'confirmed', member_profile_id: string | null = 'member-a') => ({ created_at: day(n), member_profile_id, status })

it('counts people per channel, attributes each later action to one preceding touch and never identifies guests', () => {
  const rows = reachOutcomes(
    [scan(6, 'nfc'), scan(2), scan(3), scan(1, 'qr', null)],
    [book(1), book(4), book(5, 'cancelled'), book(7), book(8, 'confirmed', null), book(9, 'confirmed', 'member-b')],
    [visit(1), visit(9), visit(4, 'bonus'), visit(5), visit(5), visit(7)],
  )
  expect(rows).toEqual([
    { channel: 'qr', scans: 3, anonymous: 1, signedIn: 1, bookings: 1, visits: 1, returned: 0 },
    { channel: 'nfc', scans: 1, anonymous: 0, signedIn: 1, bookings: 1, visits: 2, returned: 1 },
  ])
  expect(JSON.stringify(rows)).not.toContain('member-a')
})
it('leaves unreadable outcomes unknown and a simultaneous cross-channel touch unassigned', () => {
  expect(reachOutcomes([scan(1)], null, null)[0]).toMatchObject({ bookings: null, visits: null, returned: null })
  for (const row of reachOutcomes([scan(1), scan(1, 'nfc')], [book(2)], [visit(2)])) {
    expect(row).toMatchObject({ bookings: 0, visits: 0 })
  }
})

it('uses the same 30-day window across a QR destination change, anonymous scan, booking and return', () => {
  const interactions = [
    { ...scan(0), destination: 'old' },
    { ...scan(1), destination: 'old' },
    scan(2, 'qr', null),
    { ...scan(3), destination: 'new' },
    scan(4, 'nfc'),
    scan(31),
  ]
  const result = reachOutcomesInWindow(
    interactions, [book(0), book(2), book(3, 'confirmed', null), book(5), book(31)],
    [visit(0), visit(2), visit(2), visit(5), visit(30), visit(31)], day(1), day(31),
  )
  expect(result).toEqual([
    { channel: 'qr', scans: 3, anonymous: 1, signedIn: 1, bookings: 1, visits: 1, returned: 0 },
    { channel: 'nfc', scans: 1, anonymous: 0, signedIn: 1, bookings: 1, visits: 2, returned: 1 },
  ])
})

it('withholds only malformed sources and never counts a return after the exclusive end', () => {
  const fold = (scans: ReturnType<typeof scan>[], bookings: ReturnType<typeof book>[], visits: ReturnType<typeof visit>[]) =>
    reachOutcomesInWindow(scans, bookings, visits, day(1), day(31))
  expect(fold([{ ...scan(1), scanned_at: 'invalid' }], [], [])).toBeNull()
  expect(fold([scan(1)], [{ ...book(2), created_at: 'invalid' }], [visit(30), visit(31)])?.[0])
    .toMatchObject({ bookings: null, visits: 1, returned: 0 })
  expect(fold([scan(1)], [book(2)], [{ ...visit(3), visit_day: '2027-02-29' }])?.[0])
    .toMatchObject({ bookings: 1, visits: null, returned: null })
})

it('credits the most recent named code once per booking, never guesses a tie or identifies guests', () => {
  const code = (n: number, slug: string, profile: string | null = 'member-a') =>
    ({ ...scan(n, 'qr', profile), qr_codes: { title: slug.toUpperCase(), slug } })
  const scans = [code(1, 'street'), code(2, 'desk'), code(2, 'desk'), code(3, 'street', null),
    code(5, 'desk'), code(5, 'street')]
  const rows = reachOutcomes(scans, [4, 6].map(n =>
    ({ status: 'confirmed', member_profile_id: 'member-a', created_at: day(n) })), null)
  expect(rows[0].bookings).toBe(2)
  expect(rows[0].codes).toEqual([
    { title: 'DESK', slug: 'desk', scans: 3, bookings: 1 },
    { title: 'STREET', slug: 'street', scans: 3, bookings: 0 },
  ])
  expect(JSON.stringify(rows)).not.toContain('member-a')
  expect(reachOutcomes(scans, null, null)[0].codes?.[0].bookings).toBeNull()
})
