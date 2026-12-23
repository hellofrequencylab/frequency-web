// Path B -> Path A: an admission, its reversal and a readmission, as `event_admission_log` holds them
// (supabase/migrations/20270402030000_door_admits_one_person_once.sql). Invented data only.
//
// The same three-row shape is produced on real PostgreSQL by test/local-db/checkin_admission.py
// ("admit, reverse, readmit log three rows, and the readmission has a new, later id"). The ids below are
// examples: only their order and their uniqueness are promised.
import { events, MEMBER } from './fixtures'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** One row of public.event_admission_log. `id` is the delivery identity: it never repeats and never
 *  changes. `at` is when it happened at the door, `recorded_at` when the server learned it (an offline
 *  scan is recorded after it happened). */
export interface AdmissionLogRow {
  id: number
  event_id: string
  seat_kind: 'rsvp' | 'ticket'
  seat_id: string
  type: 'admitted' | 'admission_reversed'
  at: string
  recorded_at: string
}

/** Local Member's RSVP. A member who also holds a ticket logs once, on the RSVP. */
export const admittedSeat = { kind: 'rsvp' as const, id: id(202), profile_id: MEMBER }
const row = { event_id: events.open.id, seat_kind: admittedSeat.kind, seat_id: admittedSeat.id }

export const admissionLog = {
  /** Scanned in at the door. */
  admitted: { ...row, id: 41, type: 'admitted', at: '2027-03-15T01:35:00Z', recorded_at: '2027-03-15T01:35:00Z' },
  /** The host took it back on the guest list: attended_at is null again, attended_cleared_at is stamped. */
  reversed: { ...row, id: 42, type: 'admission_reversed', at: '2027-03-15T01:40:00Z', recorded_at: '2027-03-15T01:40:00Z' },
  /** Scanned in again. A new row with a new id: a second visit record, not the first one restored. */
  readmitted: { ...row, id: 43, type: 'admitted', at: '2027-03-15T01:52:00Z', recorded_at: '2027-03-15T01:52:00Z' },
} satisfies Record<string, AdmissionLogRow>

/** In the order the database wrote them. Read with `where id > $last order by id`. */
export const admissionLogRows: AdmissionLogRow[] = [admissionLog.admitted, admissionLog.reversed, admissionLog.readmitted]

/** The seat row at each point, as Path A's `attended_at <= now()` read sees it. */
export const seatAfter = {
  admitted: { attended_at: '2027-03-15T01:35:00+00:00', attended_cleared_at: null as string | null },
  reversed: { attended_at: null as string | null, attended_cleared_at: '2027-03-15T01:40:00+00:00' },
  readmitted: { attended_at: '2027-03-15T01:52:00+00:00', attended_cleared_at: '2027-03-15T01:40:00+00:00' },
}

/** A follow-up booking bound to the first admission. The request to Path A: bind to the log row id, so
 *  the reversal (row 42) releases this link and the readmission (row 43) does not silently restore it. */
export const boundFollowUp = { booking_id: id(301), visit_event_id: events.open.id, visit_admission_log_id: admissionLog.admitted.id }
