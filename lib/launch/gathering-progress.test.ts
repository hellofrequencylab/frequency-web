import { expect, it } from 'vitest'
import { gatheringProgress } from './gathering-progress'
const event = { id: 'ev', slug: 'tea', published_at: '2027-01-02T20:00Z', starts_at: '2027-01-10T20:00Z', ends_at: '2027-01-10T21:00Z' }
const read = (time: string, seat = false) => gatheringProgress('s', event, seat, new Date(time))

it('does not require a business upgrade or a campaign to start', () => {
  expect(gatheringProgress('a/b', null, false, new Date('2027-01-01T08:00Z'))).toMatchObject({
    step: 'publish', href: '/events/new?space=a%2Fb', published: false,
  })
})

it('changes the invitation after 72 hours, until the first confirmed RSVP', () => {
  expect(read('2027-01-05T19:59:59Z')?.step).toBe('share')
  expect(read('2027-01-05T20:00Z')).toMatchObject({ step: 'day3', href: '/events/tea', published: true })
  expect(read('2027-01-05T20:00Z', true)?.step).toBe('welcome')
})

it('prioritizes the guest list at the door, then the next event, without creating a post', () => {
  expect(read('2027-01-10T19:00Z')).toMatchObject({ step: 'door', href: '/events/tea/manage?section=guests' })
  expect(read('2027-01-10T21:00Z', true)).toMatchObject({ step: 'again', href: '/events/new?space=s&duplicate=ev' })
})

it('respects the Pacific boundaries, including daylight saving', () => {
  expect(read('2027-01-01T07:59:59Z')).toBeNull()
  expect(read('2027-04-01T06:59:59Z')?.step).toBe('again')
  expect(read('2027-04-01T07:00Z')).toBeNull()
})
