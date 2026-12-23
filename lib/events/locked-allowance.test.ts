// The app's side of the locked allowance writes. The lock itself is proven on a real PostgreSQL in
// test/local-db/events_locked_allowance.py. Here the database is a fake and the PRICING FILES ARE
// REAL, so each boundary below is the published number: 2 personal events, 5 upcoming events on a
// free Space, 100 guests on a free Space's event.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  gatesLive: true,
  gatesThrow: false,
  tier: 'free' as string | null,
  space: { type: 'space', plan: 'free', limits_waived: false } as Record<string, unknown> | null,
  event: { space_id: 'root', host_space_id: 'space-1', host_id: 'host-1' } as Record<string, unknown> | null,
  hostingSpace: 'space-1' as string | null,
  count: 0,
  rpc: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/pricing/settings', () => ({
  featureGatesLive: async () => {
    if (state.gatesThrow) throw new Error('flag read failed')
    return state.gatesLive
  },
}))
vi.mock('@/lib/collective/member-spaces-store', () => ({
  inheritedSpacePlan: async (_id: string, plan: string | null) => plan ?? 'free',
}))
vi.mock('@/lib/events/host-space', () => ({ resolveHostingSpaceIdFromRow: async () => state.hostingSpace }))
vi.mock('@/lib/spaces/booking-cap-notify', () => ({ notifyBookingCapReached: async () => undefined }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: (...a: unknown[]) => state.rpc(...a),
    from: (table: string) => {
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'gte', 'is', 'neq', 'or', 'not']) chain[m] = () => chain
      chain.maybeSingle = async () => {
        if (table === 'profiles') return { data: { membership_tier: state.tier }, error: null }
        if (table === 'spaces') return { data: state.space, error: null }
        if (table === 'events') return { data: state.event, error: null }
        return { data: null, error: null }
      }
      chain.then = (resolve: (v: unknown) => unknown) => resolve({ count: state.count, error: null, data: null })
      return chain
    },
  }),
}))

import {
  createEventWithinAllowance,
  eventCreateLimit,
  eventCreateRequestKey,
  eventGuestLimit,
  sayYesWithinGuestAllowance,
} from './locked-allowance'
import { checkEventGuestMeter, checkSpaceEventMeter } from '@/lib/spaces/counted-meters'
import { memberWithinLeadershipAllowance } from '@/lib/pricing/member-leadership'

beforeEach(() => {
  state.gatesLive = true
  state.gatesThrow = false
  state.tier = 'free'
  state.space = { type: 'space', plan: 'free', limits_waived: false }
  state.event = { space_id: 'root', host_space_id: 'space-1', host_id: 'host-1' }
  state.hostingSpace = 'space-1'
  state.count = 0
  state.rpc.mockReset()
})

describe('the limit handed to the locked write is the published number', () => {
  it('a free member may hold 2 upcoming personal events, Crew 10', async () => {
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: null })).toBe(2)
    state.tier = 'crew'
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: null })).toBe(10)
    state.tier = null
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: null })).toBe(2)
  })

  it('a free Space may hold 5 upcoming events; Business and Collective have no limit', async () => {
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: 'space-1' })).toBe(5)
    for (const plan of ['business', 'collective']) {
      state.space = { type: 'space', plan }
      expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: 'space-1' })).toBeNull()
    }
  })

  it('a free Space event seats 100 guests; a personal event reads its host: 30 free, 100 Crew', async () => {
    expect(await eventGuestLimit('event-1')).toBe(100)
    state.hostingSpace = null
    expect(await eventGuestLimit('event-1')).toBe(30)
    state.tier = 'crew'
    expect(await eventGuestLimit('event-1')).toBe(100)
  })

  it('no limit applies while the gates are not live, for the root Space, a waived Space or a failed read', async () => {
    state.gatesLive = false
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: null })).toBeNull()
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: 'space-1' })).toBeNull()
    expect(await eventGuestLimit('event-1')).toBeNull()
    state.gatesLive = true
    state.space = { type: 'root', plan: 'free' }
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: 'space-1' })).toBeNull()
    state.space = { type: 'space', plan: 'free', limits_waived: true }
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: 'space-1' })).toBeNull()
    state.space = null
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: 'space-1' })).toBeNull()
    state.gatesThrow = true
    expect(await eventCreateLimit({ hostProfileId: 'host-1', hostSpaceId: null })).toBeNull()
    expect(await eventGuestLimit('event-1')).toBeNull()
    state.gatesThrow = false
    state.event = null
    expect(await eventGuestLimit('event-1')).toBeNull()
  })
})

describe('the boundaries of the checks that run before the write (real pricing, counted rows faked)', () => {
  it('personal events: the 1st and 2nd are allowed, the 3rd is refused', async () => {
    expect(await memberWithinLeadershipAllowance('event_create', 'free', 0)).toBe(true)
    expect(await memberWithinLeadershipAllowance('event_create', 'free', 1)).toBe(true)
    expect(await memberWithinLeadershipAllowance('event_create', 'free', 2)).toBe(false)
  })

  it('a free Space: the 4th and 5th upcoming events are allowed, the 6th is refused', async () => {
    state.count = 3
    expect(await checkSpaceEventMeter('space-1')).toEqual({ ok: true })
    state.count = 4
    expect(await checkSpaceEventMeter('space-1')).toEqual({ ok: true })
    state.count = 5
    expect((await checkSpaceEventMeter('space-1')).ok).toBe(false)
  })

  it('a free Space event: guest 100 is seated, guest 101 is sent to the waitlist', async () => {
    state.count = 99
    expect(await checkEventGuestMeter('event-1')).toEqual({ ok: true })
    state.count = 100
    expect((await checkEventGuestMeter('event-1')).ok).toBe(false)
  })

  it('none of them counts or refuses while the gates are not live', async () => {
    state.gatesLive = false
    state.count = 500
    expect(await checkSpaceEventMeter('space-1')).toEqual({ ok: true })
    expect(await checkEventGuestMeter('event-1')).toEqual({ ok: true })
    expect(await memberWithinLeadershipAllowance('event_create', 'free', 500)).toBe(true)
  })
})

describe('the call to the database', () => {
  const input = { hostProfileId: 'host-1', hostSpaceId: 'space-1', limit: 5, requestKey: 'k', row: { title: 'Sample Studio night' } }

  it('sends one row with the host, the Space, the limit and the key', async () => {
    state.rpc.mockResolvedValue({ data: { status: 'created', ids: ['e1'] }, error: null })
    expect(await createEventWithinAllowance(input)).toEqual({ status: 'created', id: 'e1' })
    expect(state.rpc).toHaveBeenCalledWith('events_create_within_allowance', {
      _host: 'host-1', _space: 'space-1', _limit: 5, _request_key: 'k', _events: [{ title: 'Sample Studio night' }],
    })
  })

  it('reads a replay, a refusal and a missing function apart', async () => {
    state.rpc.mockResolvedValue({ data: { status: 'replayed', ids: ['e1'] }, error: null })
    expect(await createEventWithinAllowance(input)).toEqual({ status: 'replayed', id: 'e1' })
    state.rpc.mockResolvedValue({ data: { status: 'over_allowance', used: 5, wanted: 1 }, error: null })
    expect(await createEventWithinAllowance(input)).toEqual({ status: 'over_allowance' })
    for (const code of ['PGRST202', '42883']) {
      state.rpc.mockResolvedValue({ data: null, error: { code, message: 'no function' } })
      expect(await createEventWithinAllowance(input)).toEqual({ status: 'unavailable' })
    }
  })

  it('any other answer is a failure, never a second unlocked write', async () => {
    state.rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate slug' } })
    expect((await createEventWithinAllowance(input)).status).toBe('failed')
    state.rpc.mockResolvedValue({ data: { status: 'key_taken' }, error: null })
    expect((await createEventWithinAllowance(input)).status).toBe('failed')
    state.rpc.mockRejectedValue(new Error('network'))
    expect((await createEventWithinAllowance(input)).status).toBe('failed')
  })

  it('the yes goes out on the member session it is given, and reads the stored seat', async () => {
    const session = { rpc: vi.fn(async () => ({ data: { status: 'waitlist', replayed: false }, error: null })) }
    expect(await sayYesWithinGuestAllowance(session, { eventId: 'event-1', limit: 100, pending: false })).toEqual({ status: 'waitlist' })
    expect(session.rpc).toHaveBeenCalledWith('event_rsvp_within_guest_allowance', { _event: 'event-1', _limit: 100, _pending: false })
    expect(state.rpc).not.toHaveBeenCalled()
    session.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'no function' } } as never)
    expect(await sayYesWithinGuestAllowance(session, { eventId: 'event-1', limit: 100, pending: false })).toEqual({ status: 'unavailable' })
    session.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'refused' } } as never)
    expect((await sayYesWithinGuestAllowance(session, { eventId: 'event-1', limit: 100, pending: false })).status).toBe('failed')
  })
})

describe('the request key', () => {
  const asked = ['Sample Studio night', '2027-03-01T19:00:00.000Z']
  it('is tied to the member and to what they asked for', () => {
    const key = eventCreateRequestKey('3f0c5a0e-8a51-4d0e-9a57-0c1f2e3d4b5a', 'host-1', asked)
    expect(key).toMatch(/^event:host-1:3f0c5a0e-8a51-4d0e-9a57-0c1f2e3d4b5a:[0-9a-f]{24}$/)
    expect(eventCreateRequestKey('3f0c5a0e-8a51-4d0e-9a57-0c1f2e3d4b5a', 'host-1', asked)).toBe(key)
    expect(eventCreateRequestKey('3f0c5a0e-8a51-4d0e-9a57-0c1f2e3d4b5a', 'host-2', asked)).not.toBe(key)
    expect(eventCreateRequestKey('3f0c5a0e-8a51-4d0e-9a57-0c1f2e3d4b5a', 'host-1', ['Another night', asked[1]])).not.toBe(key)
  })
  it('drops anything that is not a key', () => {
    for (const raw of [null, undefined, '', 'short', 'has spaces in the key!!', 'x'.repeat(65), 42]) {
      expect(eventCreateRequestKey(raw, 'host-1', asked)).toBeNull()
    }
  })
})
