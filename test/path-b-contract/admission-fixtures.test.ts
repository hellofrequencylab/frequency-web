import { describe, expect, it } from 'vitest'
import { admissionLog, admissionLogRows, boundFollowUp, seatAfter, type AdmissionLogRow } from './admission-fixtures'

/** The smallest consumer that meets the agreement. Path A replaces it with the real one. It stores by
 *  log row id, so a repeat changes nothing, and it applies rows in id order whatever order they came in. */
function reconcile(input: readonly AdmissionLogRow[], bound: { visit_admission_log_id: number } | null) {
  const rows = [...new Map(input.map((r) => [r.id, r])).values()].sort((a, b) => a.id - b.id)
  let currentVisit: number | null = null
  let link = bound?.visit_admission_log_id ?? null
  const released: number[] = []
  for (const r of rows) {
    if (r.type === 'admitted') currentVisit = r.id
    else {
      // A reversal ends the visit it follows. A link to that visit is released, once.
      if (link !== null && link === currentVisit) { released.push(link); link = null }
      currentVisit = null
    }
  }
  return { admitted: currentVisit !== null, currentVisit, link, released, processed: rows.map((r) => r.id) }
}

describe('Path B admission, reversal and readmission fixtures', () => {
  it('gives the readmission its own id, later than the reversal', () => {
    const [first, undo, again] = admissionLogRows
    expect([first.type, undo.type, again.type]).toEqual(['admitted', 'admission_reversed', 'admitted'])
    expect(first.id).toBeLessThan(undo.id)
    expect(undo.id).toBeLessThan(again.id)
    expect(new Set(admissionLogRows.map((r) => r.id)).size).toBe(3)
    expect(new Set(admissionLogRows.map((r) => `${r.seat_kind}:${r.seat_id}`)).size).toBe(1)
  })

  it('agrees with what the seat row shows at each point', () => {
    expect(seatAfter.admitted.attended_at).not.toBeNull()
    expect(seatAfter.reversed).toMatchObject({ attended_at: null })
    expect(Date.parse(seatAfter.reversed.attended_cleared_at!)).toBe(Date.parse(admissionLog.reversed.at))
    expect(Date.parse(seatAfter.readmitted.attended_at!)).toBe(Date.parse(admissionLog.readmitted.at))
    // The cleared stamp stays after a readmission, so it alone never means "not admitted now".
    expect(seatAfter.readmitted.attended_cleared_at).toBe(seatAfter.reversed.attended_cleared_at)
  })

  it('releases a bound follow-up on the reversal and does not restore it on the readmission', () => {
    expect(reconcile(admissionLogRows.slice(0, 1), boundFollowUp)).toMatchObject({ admitted: true, link: 41, released: [] })
    expect(reconcile(admissionLogRows.slice(0, 2), boundFollowUp)).toMatchObject({ admitted: false, link: null, released: [41] })
    expect(reconcile(admissionLogRows, boundFollowUp)).toMatchObject({ admitted: true, currentVisit: 43, link: null, released: [41] })
  })

  it('converges when rows repeat or arrive backwards', () => {
    const once = reconcile(admissionLogRows, boundFollowUp)
    expect(reconcile([...admissionLogRows, ...admissionLogRows], boundFollowUp)).toEqual(once)
    expect(reconcile([...admissionLogRows].reverse(), boundFollowUp)).toEqual(once)
    expect(once.processed).toEqual([41, 42, 43])
  })

  it('shows why a key built from the seat is not enough: it repeats on readmission', () => {
    const seatKey = (r: AdmissionLogRow) => `${r.type}:${r.seat_kind}:${r.seat_id}`
    expect(seatKey(admissionLog.admitted)).toBe(seatKey(admissionLog.readmitted))
    expect(admissionLog.admitted.id).not.toBe(admissionLog.readmitted.id)
  })
})
