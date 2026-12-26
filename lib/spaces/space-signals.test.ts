import { beforeEach, describe, expect, it, vi } from 'vitest'

// EMAIL-131: the Space signal emitters. Each one fires its trigger with the contact (or profile) and the
// moment's merge facts, and does nothing at all when the Space or the person is missing.

const fire = vi.fn(async () => {})
vi.mock('@/lib/spaces/drip-enroll', () => ({ fireSpaceTrigger: (...a: unknown[]) => fire(...(a as [])) }))

import { signalContext, signalSpaceBooking, signalSpaceRsvp } from './space-signals'

beforeEach(() => fire.mockClear())

describe('signalContext', () => {
  it('keeps trimmed facts and drops blank ones', () => {
    expect(signalContext({ event_name: '  Sunday circle ', event_id: '', x: null, y: undefined })).toEqual({
      event_name: 'Sunday circle',
    })
  })

  it('caps a long value at 200 characters', () => {
    expect(signalContext({ event_name: 'a'.repeat(300) }).event_name).toHaveLength(200)
  })
})

describe('signalSpaceRsvp', () => {
  it('fires rsvp.created for the contact with the event facts', async () => {
    await signalSpaceRsvp({ spaceId: 's1', contactId: 'c1', eventId: 'e1', eventTitle: 'Sunday circle' })
    expect(fire).toHaveBeenCalledWith('s1', 'rsvp.created', {
      contactId: 'c1',
      context: { event_name: 'Sunday circle', event_id: 'e1' },
    })
  })

  it('is a no-op without a Space or a contact', async () => {
    await signalSpaceRsvp({ spaceId: null, contactId: 'c1' })
    await signalSpaceRsvp({ spaceId: 's1', contactId: null })
    expect(fire).not.toHaveBeenCalled()
  })
})

describe('signalSpaceBooking', () => {
  it('fires booking.created for a guest contact', async () => {
    await signalSpaceBooking({ spaceId: 's1', contactId: 'c1', serviceName: 'Cut', startsAt: '2027-01-09T18:00:00Z' })
    expect(fire).toHaveBeenCalledWith('s1', 'booking.created', {
      contactId: 'c1',
      profileId: null,
      context: { service_name: 'Cut', booking_starts_at: '2027-01-09T18:00:00Z' },
    })
  })

  it('fires booking.created for a member by profile', async () => {
    await signalSpaceBooking({ spaceId: 's1', profileId: 'p1' })
    expect(fire).toHaveBeenCalledWith('s1', 'booking.created', { contactId: null, profileId: 'p1', context: {} })
  })

  it('is a no-op without a Space or a person', async () => {
    await signalSpaceBooking({ spaceId: 's1' })
    await signalSpaceBooking({ spaceId: null, contactId: 'c1' })
    expect(fire).not.toHaveBeenCalled()
  })
})
