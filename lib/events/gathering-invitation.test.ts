import { expect, it } from 'vitest'
import { gatheringInvitation, type PublicGathering } from './gathering-invitation'
import { buildFirstTouch } from '@/lib/attribution/first-touch'
import { pixelSafeAttributionQuery } from '@/lib/analytics/sanitize'

const event: PublicGathering = { id: 'ev', slug: 'tea', host_id: 'a', visibility: 'public', status: 'published',
  removed_at: null, is_cancelled: false, starts_at: '2027-01-05T18:00Z', ends_at: '2027-01-05T19:00Z' }
const now = new Date('2027-01-02T18:00Z')

it('keeps first-touch labels separate and leaves an internal feature out of paid acquisition', () => {
  const invitation = gatheringInvitation(event, 'a', now)
  if (invitation?.step !== 'invite') throw new Error('Expected links')
  const urls = invitation.links.map(link => new URL(link.href, 'https://example.org'))
  expect(urls.map(u => u.pathname)).toEqual(Array(3).fill('/events/tea'))
  expect(urls.map(u => buildFirstTouch(u.searchParams, u.pathname, null).utm?.content))
    .toEqual(['host_invite', 'partner_listing', 'frequency_calendar'])
  expect(urls.map(u => pixelSafeAttributionQuery(u.search)))
    .toEqual(['?utm_source=share&utm_medium=social', '?utm_source=partner&utm_medium=referral', ''])
})

it('does not expose links to nonhosts, private or inactive events, or unsafe paths', () => {
  for (const actor of [null, 'other']) expect(gatheringInvitation(event, actor, now)).toBeNull()
  for (const patch of [{ visibility: 'private' }, { status: 'draft' }, { is_cancelled: true }, { removed_at: 'y' },
    { slug: 'foo?email=abc' }, { slug: '..' }, { starts_at: 'unknown' }, { ends_at: '2025-01-01' }])
    expect(gatheringInvitation({ ...event, ...patch }, 'a', now)).toBeNull()
})

it('supports hosts without a Space at the door and starts a new draft only on request', () => {
  const at = (s: string) => gatheringInvitation(event, 'a', new Date(s))
  expect(at('2027-01-05T17:00Z')).toEqual({ step: 'door', href: '/events/tea/manage?section=guests' })
  expect(at('2027-01-05T19:00Z')).toEqual({ step: 'again', href: '/events/new?duplicate=ev' })
  expect(at('2027-01-01T07:59Z')).toBeNull()
  expect(at('2027-04-01T07:00Z')).toBeNull()
})
