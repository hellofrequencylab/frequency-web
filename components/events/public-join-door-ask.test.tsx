import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/components/events/guest-rsvp-form', () => ({ GuestRsvpForm: () => <form data-rsvp /> }))
vi.mock('@/components/events/guest-ticket-form', () => ({ GuestTicketForm: () => <form data-tickets /> }))
import { PublicJoinDoorBox } from './public-join-door'
import type { PublicJoinDoor } from '@/lib/events/public-join-door'

const draw = (door: PublicJoinDoor, askHref?: string | null) =>
  renderToStaticMarkup(<PublicJoinDoorBox door={door} eventId="e1" slug="reiki" askHref={askHref} onSite />)

// LIVE-3909: on a Space website, an event whose joining is not open yet (no tickets on sale, or sold through) still gives
// a visitor somewhere to go: the site's own way to write in, to ask to hold a seat.
describe('a closed join door on a website offers to hold a seat (LIVE-3909)', () => {
  it('links to the site when tickets are not on sale yet', () => {
    const html = draw({ kind: 'not_ready', line: 'Tickets aren’t on sale for this event yet.' } as PublicJoinDoor, '/visit#ask')
    expect(html).toContain('Tickets aren’t on sale for this event yet.')
    expect(html).toContain('href="/visit#ask"')
    expect(html).toContain('Ask to hold a seat')
  })
  it('leaves the line alone where there is no site to write to', () => {
    expect(draw({ kind: 'not_ready', line: 'Tickets aren’t on sale for this event yet.' } as PublicJoinDoor)).not.toContain('Ask to hold a seat')
  })
})
