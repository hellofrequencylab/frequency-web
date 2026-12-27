import { describe, expect, it } from 'vitest'
import { AUTOPILOT_STARTERS, autopilotStarter, starterRearms, starterRunAt, starterSendLane, startersFor } from './autopilot-starters'
import { dripMergeValues, fillDripMergeFields } from './drip-merge'

const starter = (kind: string) => {
  const s = autopilotStarter(kind)
  if (!s) throw new Error(`no starter ${kind}`)
  return s
}
const H = 3_600_000

describe('Autopilot starters (EMAIL-134)', () => {
  it('has one starter per kind, each on a trigger that exists, with no em dashes', () => {
    const kinds = AUTOPILOT_STARTERS.map((s) => s.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (const s of AUTOPILOT_STARTERS) {
      expect(['space.followed', 'rsvp.created', 'booking.created']).toContain(s.trigger)
      expect(`${s.subject}${s.body}${s.name}`).not.toMatch(/[\u2013\u2014]/)
    }
    expect(autopilotStarter('nope')).toBeNull()
    expect(autopilotStarter(null)).toBeNull()
  })

  it('sends the confirmation right away', () => {
    const now = new Date('2027-01-10T18:00:00Z')
    expect(starterRunAt(starter('event_confirm'), {}, now)).toEqual(now)
  })

  it('reminds the day before, and not at all when the yes came inside that window', () => {
    const now = new Date('2027-01-10T18:00:00Z')
    const start = new Date('2027-01-15T03:00:00Z')
    expect(starterRunAt(starter('event_reminder'), { eventStartsAt: start }, now)).toEqual(new Date(start.getTime() - 24 * H))
    expect(starterRunAt(starter('event_reminder'), { eventStartsAt: new Date(now.getTime() + 5 * H) }, now)).toBeNull()
    expect(starterRunAt(starter('event_reminder'), {}, now)).toBeNull()
  })

  it('thanks at 9 the morning after, in the event zone', () => {
    const now = new Date('2027-01-10T18:00:00Z')
    // Jan 14, 7 to 9 PM in Los Angeles (UTC-8): the morning after is Jan 15, 9 AM Pacific = 17:00Z.
    const moment = { eventStartsAt: new Date('2027-01-15T03:00:00Z'), eventEndsAt: new Date('2027-01-15T05:00:00Z'), eventTimeZone: 'America/Los_Angeles' }
    expect(starterRunAt(starter('event_thanks'), moment, now)?.toISOString()).toBe('2027-01-15T17:00:00.000Z')
    // No end: taken as two hours long.
    expect(starterRunAt(starter('event_thanks'), { ...moment, eventEndsAt: null }, now)?.toISOString()).toBe('2027-01-15T17:00:00.000Z')
    // Long past: no thank-you.
    expect(starterRunAt(starter('event_thanks'), moment, new Date('2027-02-01T00:00:00Z'))).toBeNull()
  })

  it('checks in two days after the booked time', () => {
    const at = new Date('2027-01-20T17:00:00Z')
    expect(starterRunAt(starter('booking_followup'), { bookingStartsAt: at }, new Date('2027-01-10T00:00:00Z'))).toEqual(new Date(at.getTime() + 48 * H))
    expect(starterRunAt(starter('booking_followup'), {}, new Date())).toBeNull()
  })

  it('gives a new Space every starter and an existing one only what fits', () => {
    expect(startersFor(null)).toHaveLength(AUTOPILOT_STARTERS.length)
    expect(startersFor({ hostsEvents: false, takesBookings: true }).map((s) => s.kind)).toEqual(['welcome_follower', 'booking_followup'])
    expect(startersFor({ hostsEvents: false, takesBookings: false }).map((s) => s.kind)).toEqual(['welcome_follower'])
  })

  it('fills its merge fields, dropping the service line when there is no service', () => {
    const s = starter('booking_followup')
    const withService = fillDripMergeFields(s.body, dripMergeValues({ callLink: '', contactName: 'Mara Lopez', context: { service_name: 'Massage' } }))
    expect(withService).toContain('Hi Mara,')
    expect(withService).toContain('your Massage went well')
    const without = fillDripMergeFields(s.body, dripMergeValues({ callLink: '', contactName: 'Mara Lopez', context: {} }))
    expect(without).not.toContain('{{')
    expect(without).not.toContain('went well')
  })

  it('EMAIL-135: sends an event starter as the host to its own guest, everything else as before', () => {
    expect(starterSendLane(starter('event_confirm'), { event_id: 'e1' })).toEqual({ topic: 'events', lane: 'event_host' })
    expect(starterSendLane(starter('event_reminder'), { event_id: 'e1' })).toEqual({ topic: 'events', lane: 'event_host' })
    expect(starterSendLane(starter('event_confirm'), {})).toEqual({})
    expect(starterSendLane(starter('booking_followup'), { event_id: 'e1' })).toEqual({})
    expect(starterSendLane(null, { event_id: 'e1' })).toEqual({})
  })

  it('EMAIL-136: welcomes a new follower right away, on the follow trigger', () => {
    const s = starter('welcome_follower')
    expect(s.trigger).toBe('space.followed')
    const now = new Date('2027-01-10T18:00:00Z')
    expect(starterRunAt(s, {}, now)).toEqual(now)
    expect(starterSendLane(s, { event_id: 'e1' })).toEqual({})
  })
})

describe('starterRearms (EMAIL-137)', () => {
  it('only a finished Autopilot run starts again', () => {
    const welcome = autopilotStarter('welcome_follower')
    expect(starterRearms(welcome, 'done')).toBe(true)
    expect(starterRearms(welcome, 'enrolled')).toBe(false)
    expect(starterRearms(welcome, 'sending')).toBe(false)
    expect(starterRearms(welcome, 'stopped')).toBe(false)
    expect(starterRearms(null, 'done')).toBe(false)
  })
})
