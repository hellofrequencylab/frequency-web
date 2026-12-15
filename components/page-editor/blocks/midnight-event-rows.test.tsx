import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { midnightPracticeComponents } from './midnight-practice'
import { hrefOf } from './midnight'

// LIVE-2593. On a Space's own website host the Nocturne event rows drew every upcoming event with its price and no
// button: the row's link is an absolute app URL (<origin>/events/<slug>) and hrefOf dropped any absolute URL on the
// app's own origin, so visitors to House of Fates' Events page could see a $44 night and had no way to get a ticket.

const links = { origin: 'https://frequency.example', slug: 'house', siteBase: '', pages: ['home'], contactHref: '/contact-us', bookHref: '/book', email: null }
const event = { id: 'e1', slug: 'hypnotic-sound-2099-12-02', title: 'Hypnotic Sound', startsAt: '2099-12-02T18:00:00.000Z', location: 'Carlsbad, CA', priceLabel: '$44' }

function draw(metadata: Record<string, unknown>, props: Record<string, unknown> = {}) {
  const c = midnightPracticeComponents.MidnightEventRows
  const el = (c.render as (p: Record<string, unknown>) => React.ReactNode)({ ...c.defaultProps, ...props, puck: { metadata } })
  return renderToStaticMarkup(<>{el}</>)
}

describe('Nocturne event rows on a website host', () => {
  it('gives every live event row a button to its event page', () => {
    const html = draw({ space: { events: [event], series: [] }, links })
    expect(html).toContain('$44')
    // LIVE-3879: the Space's event is drawn on its own website, so the button stays on the site.
    expect(html).toContain('href="/events/hypnotic-sound-2099-12-02"')
  })

  it('keeps an owner-typed event link on the site, and other app pages on the app origin', () => {
    expect(hrefOf('https://frequency.example/events/x', { links })).toBe('/events/x')
    expect(hrefOf('https://frequency.example/market/y', { links })).toBe('https://frequency.example/market/y')
  })

  it('still refuses an app URL outside the public paths, and leaves other sites alone', () => {
    expect(hrefOf('https://frequency.example/admin', { links })).toBeNull()
    expect(hrefOf('https://elsewhere.example/a', { links })).toBe('https://elsewhere.example/a')
  })
})
