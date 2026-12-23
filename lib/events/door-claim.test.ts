import { describe, expect, it } from 'vitest'
import { type AttendanceDb, type AttendancePatch, setSeatAttended } from './attendance'

// Model one database row. Evaluate the filters at write time, as a conditional UPDATE does.
function stationDb(record: Record<string, string | null>) {
  return {
    from(table: string) {
      return {
        update(patch: AttendancePatch) {
          const match: (() => boolean)[] = [() => record.table === table]
          const query = {
            eq(key: string, value: string) { match.push(() => record[key] === value); return query },
            neq(key: string, value: string) { match.push(() => record[key] !== value); return query },
            is(key: string, value: null) { match.push(() => record[key] === value); return query },
            select() { return query },
            async maybeSingle() {
              if (!match.every((p) => p())) return { data: null, error: null }
              Object.assign(record, patch)
              return { data: { id: record.id }, error: null }
            },
          }
          return query
        },
      }
    },
  } as unknown as AttendanceDb
}

const base = { event_id: 'a', id: 'b', attended_at: null, attended_by: null }
const ticket = { ...base, table: 'event_tickets', status: 'succeeded', refunded_at: null, disputed_at: null }
const rsvp = { ...base, table: 'event_rsvps', status: 'going', approval_status: 'none' }
const claim = (db: AttendanceDb, kind: 'ticket' | 'rsvp', station: string) =>
  setSeatAttended(db, { eventId: 'a', seat: { id: 'b', kind }, attended: true, byProfileId: station, firstScanOnly: true })

describe('first-scan attendance marks', () => {
  it.each(['ticket', 'rsvp'] as const)('only one station can claim a %s row', async (kind) => {
    const row = { ...(kind === 'ticket' ? ticket : rsvp) }
    const db = stationDb(row)
    const [first, second] = await Promise.all([claim(db, kind, 'first'), claim(db, kind, 'second')])
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(false)
    expect(row.attended_by).toBe('first')
  })
  it.each([
    { ...ticket, event_id: 'other' },
    { ...ticket, id: 'other' },
    { ...ticket, refunded_at: 'yesterday' },
    { ...ticket, status: 'refunded' },
    { ...rsvp, approval_status: 'pending' },
    { ...rsvp, status: 'waitlist' },
    { ...rsvp, status: 'not_going' },
  ])('refuses a seat whose eligibility changed before the write', async (row) => {
    const result = await claim(stationDb(row), row.table === 'event_tickets' ? 'ticket' : 'rsvp', 'first')
    expect(result.ok).toBe(false)
    expect(row.attended_at).toBeNull()
  })
})
