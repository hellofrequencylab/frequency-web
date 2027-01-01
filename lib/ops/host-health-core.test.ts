import { describe, expect, it } from 'vitest'
import {
  buildHostHealth,
  filterHosts,
  hostFilter,
  isUnclaimedListing,
  spaceOwnReason,
  suggestionFor,
  weekIndex,
  type HostEventIn,
  type HostHealthInput,
  type HostPersonIn,
  type HostRsvpIn,
  type HostSpaceIn,
} from './host-health-core'

const NOW = Date.parse('2026-12-14T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const ago = (days: number) => new Date(NOW - days * DAY).toISOString()
const ahead = (days: number) => new Date(NOW + days * DAY).toISOString()

const person = (id: string, over: Partial<HostPersonIn> = {}): HostPersonIn => ({
  id, name: id, handle: id, lastSeenAt: null, platform: false, internal: false, ...over,
})
const space = (id: string, ownerId: string | null, over: Partial<HostSpaceIn> = {}): HostSpaceIn => ({
  id, slug: id, name: id, status: 'active', type: 'business', ownerId, createdAt: ago(100), awaitingClaim: false, ...over,
})
const event = (id: string, over: Partial<HostEventIn> = {}): HostEventIn => ({
  id, hostId: null, hostSpaceId: null, spaceId: 'root', startsAt: ahead(3), status: 'published', cancelled: false, organizerName: null, ...over,
})
const rsvp = (eventId: string, daysAgo: number, over: Partial<HostRsvpIn> = {}): HostRsvpIn => ({
  eventId, profileId: 'fan', guestInternal: false, createdAt: ago(daysAgo), ...over,
})

const input = (over: Partial<HostHealthInput>): HostHealthInput => ({
  now: NOW, rootSpaceId: 'root', houseSpaceSlugs: ['hq'], spaces: [], people: [], events: [], rsvps: [], circles: [], crm: [], ...over,
})

const people = [
  person('ann'), person('bo'), person('fan'), person('fan2'),
  person('house', { handle: 'frequency', platform: true }),
  person('staff', { internal: true }),
]

describe('host health: who is a host', () => {
  it('reads the chip off the URL, defaulting to all', () => {
    expect(hostFilter('zero')).toBe('zero')
    expect(hostFilter('nope')).toBe('all')
    expect(hostFilter(undefined)).toBe('all')
  })

  it('treats an event with no host on either axis as a listing nobody has claimed', () => {
    expect(isUnclaimedListing({ hostId: null, hostSpaceId: null })).toBe(true)
    expect(isUnclaimedListing({ hostId: 'ann', hostSpaceId: null })).toBe(false)
    expect(isUnclaimedListing({ hostId: null, hostSpaceId: 's1' })).toBe(false)
  })

  it('counts unclaimed listings apart and never as a host', () => {
    const { rows, numbers } = buildHostHealth(input({
      people,
      events: [
        event('u1', { organizerName: 'Sun Yoga' }),
        event('u2', { organizerName: 'sun yoga ', startsAt: ago(5) }),
        event('u3', { organizerName: 'Moon Club', spaceId: 's-venue' }),
        event('u4', { organizerName: 'Draft Co', status: 'draft' }),
      ],
      rsvps: [rsvp('u1', 2)],
    }))
    expect(rows).toHaveLength(0)
    expect(numbers.unclaimedDates).toBe(3)
    expect(numbers.unclaimedUpcomingDates).toBe(2)
    expect(numbers.unclaimedOrganizers).toBe(2)
    expect(numbers.unclaimedRsvps).toBe(1)
    expect(numbers.rsvpsCounted).toBe(0)
  })

  it('marks the house Space, ownerless Spaces, house-account Spaces and team Spaces as our own', () => {
    const p = new Map(people.map((x) => [x.id, x]))
    expect(spaceOwnReason(space('hq', 'ann'), p.get('ann'), ['hq'])).toBe("Frequency's own Space")
    expect(spaceOwnReason(space('s', null), undefined, ['hq'])).toBe('No owner yet')
    expect(spaceOwnReason(space('s', 'house', { awaitingClaim: true }), p.get('house'), ['hq'])).toBe('Set up by Frequency, not claimed yet')
    expect(spaceOwnReason(space('s', 'house'), p.get('house'), ['hq'])).toBe('Run from the Frequency account')
    expect(spaceOwnReason(space('s', 'staff'), p.get('staff'), ['hq'])).toBe('Run by the Frequency team')
    expect(spaceOwnReason(space('s', 'ann'), p.get('ann'), ['hq'])).toBeNull()
  })

  it('leaves the root Space and a suspended Space off the list', () => {
    const { rows } = buildHostHealth(input({
      people,
      spaces: [space('root', null, { type: 'root' }), space('gone', 'ann', { status: 'suspended' }), space('live', 'bo')],
    }))
    expect(rows.map((r) => r.key)).toEqual(['space:live'])
  })

  it('folds a member’s personal events into the Space they own, and keeps a Space-less member as a member host', () => {
    const { rows, numbers } = buildHostHealth(input({
      people,
      spaces: [space('anns', 'ann')],
      events: [
        event('e1', { hostId: 'ann' }),
        event('e2', { hostId: 'ann', hostSpaceId: 'anns', spaceId: 'anns' }),
        event('e3', { hostId: 'bo' }),
      ],
    }))
    expect(rows.map((r) => [r.key, r.upcoming])).toEqual([['space:anns', 2], ['member:bo', 1]])
    expect(numbers.outsideHosts).toBe(2)
  })

  it('never folds the house account’s own events into a Space it holds for someone else', () => {
    const { rows } = buildHostHealth(input({
      people,
      spaces: [space('held', 'house', { awaitingClaim: true })],
      events: [event('e1', { hostId: 'house' })],
    }))
    const held = rows.find((r) => r.key === 'space:held')
    expect(held?.upcoming).toBe(0)
    expect(rows.find((r) => r.key === 'member:house')?.own).toBe(true)
  })

  it('lists a member who hosts a live Circle of their own, with no event yet', () => {
    const { rows } = buildHostHealth(input({
      people,
      spaces: [space('anns', 'ann')],
      circles: [
        { hostId: 'bo', spaceId: 'root', status: 'active' },
        { hostId: 'fan', spaceId: 'root', status: 'draft' },
        { hostId: 'fan2', spaceId: 'anns', status: 'active' },
      ],
    }))
    expect(rows.map((r) => r.key).sort()).toEqual(['member:bo', 'space:anns'])
    expect(rows.find((r) => r.key === 'member:bo')?.suggestion).toMatch(/Circle with no event yet/)
  })
})

describe('host health: what counts', () => {
  it('counts published events only, drafts beside, cancelled never', () => {
    const { rows } = buildHostHealth(input({
      people,
      events: [
        event('e1', { hostId: 'ann' }),
        event('e2', { hostId: 'ann', status: 'draft' }),
        event('e3', { hostId: 'ann', cancelled: true }),
        event('e4', { hostId: 'ann', startsAt: ago(10) }),
        event('e5', { hostId: 'ann', startsAt: ago(2) }),
      ],
    }))
    const ann = rows[0]
    expect(ann.upcoming).toBe(1)
    expect(ann.upcomingDrafts).toBe(1)
    expect(ann.events).toBe(3)
    expect(ann.lastEventAt).toBe(ago(2))
    expect(ann.nextEventAt).toBe(ahead(3))
  })

  it('counts a guest RSVP and leaves out the host’s own, the team’s and test addresses', () => {
    const { rows, numbers } = buildHostHealth(input({
      people,
      spaces: [space('anns', 'ann')],
      events: [event('e1', { hostId: 'bo', hostSpaceId: 'anns', spaceId: 'anns' })],
      rsvps: [
        rsvp('e1', 1),
        rsvp('e1', 2, { profileId: null }),
        rsvp('e1', 2, { profileId: null, guestInternal: true }),
        rsvp('e1', 2, { profileId: 'ann' }),
        rsvp('e1', 2, { profileId: 'bo' }),
        rsvp('e1', 2, { profileId: 'staff' }),
        rsvp('e1', 2, { profileId: 'house' }),
        rsvp('missing', 2),
      ],
    }))
    expect(rows[0].rsvps7).toBe(2)
    expect(rows[0].upcomingRsvps).toBe(2)
    expect(numbers.rsvpsCounted).toBe(2)
    expect(numbers.guestRsvpsCounted).toBe(1)
    expect(numbers.rsvpsLeftOut).toBe(5)
  })

  it('puts an RSVP in the right 7-day window', () => {
    expect(weekIndex(ago(0.5), NOW)).toBe(0)
    expect(weekIndex(ago(7.5), NOW)).toBe(1)
    expect(weekIndex(ago(27.9), NOW)).toBe(3)
    expect(weekIndex(ago(28.1), NOW)).toBeNull()
    expect(weekIndex(ahead(1), NOW)).toBeNull()
    expect(weekIndex(null, NOW)).toBeNull()
  })

  it('calls a host weekly at 3 of 4 weeks, not at 2, however many RSVPs land in one week', () => {
    const { rows, numbers } = buildHostHealth(input({
      people,
      events: [event('a', { hostId: 'ann' }), event('b', { hostId: 'bo' })],
      rsvps: [
        rsvp('a', 1), rsvp('a', 9), rsvp('a', 22, { profileId: 'fan2' }),
        rsvp('b', 1), rsvp('b', 2, { profileId: 'fan2' }), rsvp('b', 3, { profileId: null }), rsvp('b', 10),
      ],
    }))
    const ann = rows.find((r) => r.key === 'member:ann')!
    const bo = rows.find((r) => r.key === 'member:bo')!
    expect(ann.weeks).toEqual([1, 0, 1, 1])
    expect(ann.weekly).toBe(true)
    expect(bo.weeksWithRsvps).toBe(2)
    expect(bo.weekly).toBe(false)
    expect(numbers.outsideHostsWeekly).toBe(1)
    expect(numbers.outsideHostsWeeklyTarget).toBe(20)
    expect(numbers.hostsWithRsvps30d).toBe(2)
  })

  it('never counts our own toward the numbers', () => {
    const { numbers, rows } = buildHostHealth(input({
      people,
      spaces: [space('hq', 'house'), space('demo', 'house')],
      events: [event('h', { hostId: 'staff', hostSpaceId: 'hq', spaceId: 'hq' })],
      rsvps: [rsvp('h', 1), rsvp('h', 8), rsvp('h', 15)],
    }))
    expect(rows.find((r) => r.key === 'space:hq')?.weekly).toBe(true)
    expect(numbers.outsideHosts).toBe(0)
    expect(numbers.outsideHostsWeekly).toBe(0)
    expect(numbers.ownHosts).toBe(2)
    expect(numbers.hostsNoUpcoming).toBe(0)
  })
})

describe('host health: the numbers, the order and the advice', () => {
  const built = buildHostHealth(input({
    people,
    spaces: [
      space('zero', 'ann'),
      space('fresh', 'bo', { createdAt: ago(5) }),
      space('old', 'fan2', { createdAt: ago(200) }),
      space('demo', 'house'),
    ],
    events: [
      event('z1', { hostSpaceId: 'zero', spaceId: 'zero' }),
      event('z2', { hostSpaceId: 'zero', spaceId: 'zero' }),
      event('o1', { hostSpaceId: 'old', spaceId: 'old', startsAt: ago(40) }),
      event('g1', { hostId: 'fan' }),
    ],
    rsvps: [rsvp('g1', 1, { profileId: 'ann' })],
    crm: [
      { profileId: 'ann', kind: 'contact', id: 'c1', open: false, createdAt: ago(9) },
      { profileId: 'ann', kind: 'deal', id: 'd-lost', open: false, createdAt: ago(3) },
      { profileId: 'ann', kind: 'deal', id: 'd-open', open: true, createdAt: ago(8) },
      { profileId: 'bo', kind: 'contact', id: 'c2', open: false, createdAt: ago(9) },
    ],
  }))

  it('adds up the top numbers', () => {
    expect(built.numbers).toMatchObject({
      outsideHosts: 4, outsideHostsWeekly: 0, hostsWithRsvps30d: 1, hostsAtZero: 1, hostsNoUpcoming: 2,
      newSpaces: 1, newSpacesNoEvent: 1, ownHosts: 1,
    })
  })

  it('sorts worst first and keeps our own at the bottom', () => {
    expect(built.rows.map((r) => r.key)).toEqual(['space:zero', 'space:old', 'space:fresh', 'member:fan', 'space:demo'])
  })

  it('filters with the same rules the numbers use', () => {
    expect(filterHosts(built.rows, 'zero').map((r) => r.key)).toEqual(['space:zero'])
    expect(filterHosts(built.rows, 'no-upcoming')).toHaveLength(built.numbers.hostsNoUpcoming)
    expect(filterHosts(built.rows, 'getting')).toHaveLength(built.numbers.hostsWithRsvps30d)
    expect(filterHosts(built.rows, 'own').map((r) => r.key)).toEqual(['space:demo'])
    expect(filterHosts(built.rows, 'all')).toHaveLength(5)
  })

  it('links each host to its page, its events and the best CRM record', () => {
    const zero = built.rows.find((r) => r.key === 'space:zero')!
    expect(zero.href).toBe('/spaces/zero')
    expect(zero.eventsHref).toBe('/spaces/zero/events')
    expect(zero.crmHref).toBe('/admin/crm/pipeline/d-open')
    expect(zero.crmLabel).toBe('Deal')
    expect(built.rows.find((r) => r.key === 'space:fresh')?.crmHref).toBe('/admin/crm/contacts/c2')
    const fan = built.rows.find((r) => r.key === 'member:fan')!
    expect(fan.href).toBe('/people/fan')
    expect(fan.crmHref).toBeNull()
  })

  it('says one plain thing to do for each host', () => {
    const say = (key: string) => built.rows.find((r) => r.key === key)!.suggestion
    expect(say('space:zero')).toBe('Has 2 events coming up and no RSVPs: help them share the link.')
    expect(say('space:fresh')).toBe('New Space with no event yet: help them post their first one.')
    expect(say('space:old')).toBe('Last event was 40 days ago and nothing is coming up: ask about the next date.')
    expect(say('member:fan')).toBe('Got RSVPs in 1 of the last 4 weeks: help them make it every week.')
    expect(say('space:demo')).toBe('Run by Frequency. Does not count toward the 20.')
    for (const r of built.rows) expect(r.suggestion).not.toMatch(/—/)
    expect(suggestionFor({ ...built.rows[0], upcoming: 1, upcomingRsvps: 0 }, NOW)).toMatch(/^Has 1 event coming up/)
  })
})

describe('Creator Beta signals', () => {
  const read = (rsvps: HostRsvpIn[]) => buildHostHealth(input({
    people, events: [
      event('a', { hostId: 'ann', startsAt: ago(5) }),
      event('b', { hostId: 'ann', startsAt: ago(2) }),
      event('c', { hostId: 'ann', startsAt: ago(2) }),
      event('draft', { hostId: 'ann', status: 'draft' }),
      event('other', { hostId: 'bo', startsAt: ago(1) }),
    ], rsvps,
  })).rows.find(r => r.key === 'member:ann')!.signals

  it('orders by the first valid RSVP, ignoring self, staff, internal guests and drafts', () => {
    expect(read([
      rsvp('a', 10, { profileId: null, matchedId: 'ann' }), rsvp('a', 9, { profileId: 'staff' }),
      rsvp('a', 8, { guestInternal: true }), rsvp('draft', 9),
      rsvp('b', 4), rsvp('a', 7), rsvp('other', 8),
    ])).toEqual({ 'host.first_outside_rsvp': ago(7), 'host.repeat_attendee': 0 })
  })
  it('counts a returning guest once across two checked-in days without exposing their key', () => {
    const visitor = { profileId: null, guestKey: 'guest:1', attendedAt: ago(1) }
    const once = [rsvp('b', 5, visitor), rsvp('c', 5, visitor), rsvp('other', 5, visitor)]
    expect(read(once)['host.repeat_attendee']).toBe(0)
    expect(read([...once, rsvp('a', 7, visitor), rsvp('a', 7, visitor)])).toEqual({
      'host.first_outside_rsvp': ago(7), 'host.repeat_attendee': 1,
    })
  })
})
