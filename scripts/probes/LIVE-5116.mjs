import assert from 'node:assert/strict'
import { buildHostHealth } from '../../lib/ops/host-health-core.ts'
const t = day => `2027-01-0${day}T20:00:00.000Z`
const events = [1,2].map(id => ({ id, hostId: 'host', startsAt: t(id), status: 'published' }))
const rsvps = events.map(e => ({eventId: e.id, profileId: 'outside', createdAt: t(1), attendedAt: e.startsAt}))
const result = seats => buildHostHealth({
  now: Date.parse(t(3)), rootSpaceId: null, houseSpaceSlugs: [], spaces: [], people: [{id:'host', name:'Host'}],
  events, rsvps: seats, circles: [], crm: [],
}).rows[0].signals
assert.equal(result(rsvps)['host.first_outside_rsvp'], t(1))
assert.equal(result(rsvps)['host.repeat_attendee'], 1)
assert.equal(result(rsvps.map(r => ({ ...r, attendedAt: null })))['host.repeat_attendee'], 0)
assert.equal(result(rsvps.map(r => ({ ...r, profileId: 'host' })))['host.first_outside_rsvp'], null)
