import { admissionDelivery } from '@/lib/events/visit-delivery'
import { describe, expect, it } from 'vitest'
import { decodeFirstTouch, encodeFirstTouch } from '@/lib/attribution/first-touch'
import { isAdmitted, isPendingApproval } from '@/lib/events/admission'
import { attendanceCount } from '@/lib/events/attendance'
import { eventInstant } from '@/lib/time/zone'
import { deliveries, events, referrals, seats, type VisitDelivery } from './fixtures'

/** The smallest consumer that meets the agreement. Path A replaces it with the real one. */
function converge(input: readonly VisitDelivery[]) {
  const seen = new Map(input.map((d) => [d.key, d]))
  const seatState = new Map<string, { active: boolean; admitted: boolean }>()
  for (const d of [...seen.values()].sort((a, b) => a.at.localeCompare(b.at))) {
    const key = `${d.eventId}:${d.seat.kind}:${d.seat.id}`
    const now = seatState.get(key) ?? { active: false, admitted: false }
    if (d.type === 'registered') now.active = true
    if (d.type === 'cancelled') Object.assign(now, { active: false, admitted: false })
    if (d.type === 'admitted') now.admitted = now.active
    if (d.type === 'admission_reversed') now.admitted = false
    seatState.set(key, now)
  }
  return Object.fromEntries([...seatState].sort(([a], [b]) => a.localeCompare(b)))
}

describe('Path B first-visit fixtures', () => {
  it('names each occurrence on its own and reads its start in the venue zone', () => {
    expect(new Set(Object.values(events).map((e) => e.id)).size).toBe(3)
    // 14 March 2027 is the day Los Angeles moves to UTC-7. The stored value is 6:30 pm at the venue.
    expect(eventInstant(events.open.starts_at, events.open.time_zone)?.toISOString()).toBe('2027-03-15T01:30:00.000Z')
  })

  it('agrees with the live admission rule', () => {
    expect(isAdmitted(seats.guestGoing)).toBe(true)
    expect(isPendingApproval(seats.awaitingHost)).toBe(true)
    expect(isAdmitted(seats.awaitingHost)).toBe(false)
    expect(isAdmitted(seats.guestCancelled)).toBe(false)
  })

  it('counts one person when the roster and a self check-in both saw them', () => {
    expect(attendanceCount({ rsvps: [seats.memberAdmitted], tickets: [], checkedInProfileIds: [seats.memberAdmitted.profile_id!] })).toBe(1)
  })

  it('converges when deliveries repeat or arrive backwards', () => {
    const once = converge(deliveries)
    expect(Object.values(once)).toEqual([{ active: false, admitted: false }, { active: true, admitted: true }])
    expect(converge([...deliveries, ...deliveries])).toEqual(once)
    expect(converge([...deliveries].reverse())).toEqual(once)
  })

  it('distinguishes retries, reversal and a later admission of the same seat', () => {
    const admitted = deliveries[3]
    const seat = { event_id: admitted.eventId, seat_kind: admitted.seat.kind, seat_id: admitted.seat.id }
    const reversal = admissionDelivery({ ...seat, id: '8', type: 'admission_reversed', at: '2027-03-15T01:40:00Z' })
    const again = admissionDelivery({ ...seat, id: '9007199254740993', type: 'admitted', at: '2027-03-15T01:45:00Z' })
    expect(again.key).toBe('admission:9007199254740993')
    expect(Object.values(converge([again, reversal, ...deliveries, reversal, admitted]))[1])
      .toEqual({ active: true, admitted: true })
    for (const id of [Number.MAX_SAFE_INTEGER + 1, 0, '01', '9223372036854775808']) {
      expect(() => admissionDelivery({ ...seat, id, type: 'admitted', at: admitted.at })).toThrow(RangeError)
    }
  })

  it('undoes an admission without removing the registration', () => {
    const admitted = deliveries[3]
    const reversed = { ...admitted, key: 'admission_reversed:1', type: 'admission_reversed' as const, at: '2027-03-15T01:40:00Z' }
    expect(Object.values(converge([reversed, ...deliveries]))[1]).toEqual({ active: true, admitted: false })
  })

  it('keeps the anonymous source through the cookie and leaves a missing one unknown', () => {
    expect(decodeFirstTouch(encodeFirstTouch(referrals.scanned))).toEqual(referrals.scanned)
    expect(Object.keys(referrals.scanned).sort()).toEqual(['code', 'landing', 'ts', 'utm'])
    expect(decodeFirstTouch(undefined)).toBe(referrals.missing)
  })
})
