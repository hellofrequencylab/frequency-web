import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NetworkBandBlock, NetworkCirclesBlock } from './network'
import type { SiteLinkMap } from '@/lib/sites/house-theme'

// LIVE-3931 (owner ask 2026-12-15): on a Network website, a link to an event, chapter or circle "bounces back over to
// Frequency where it is hosted". A full Frequency address the owner typed opens on Frequency as written, and a circle
// card can carry its own link to the group's page there.
const links: SiteLinkMap = { origin: 'https://frequencylocal.com', slug: 'the-group', siteBase: '', pages: ['fridays'], contactHref: '/contact', bookHref: null, email: null }
const metadata = { links, space: { community: [] }, events: [] }

describe('Network blocks send typed Frequency links to Frequency', () => {
  it('keeps a full Frequency event address instead of folding it onto the site', () => {
    const html = renderToStaticMarkup(
      <NetworkBandBlock
        metadata={metadata}
        p={{ title: 'PitchFest', primaryLabel: 'See the night', primaryHref: 'https://frequencylocal.com/events/tg-pitchfest-presentations-party-2026-10-21', secondaryLabel: 'Host your event', secondaryHref: 'https://frequencylocal.com/post-your-event' }}
      />,
    )
    expect(html).toContain('href="https://frequencylocal.com/events/tg-pitchfest-presentations-party-2026-10-21"')
    expect(html).toContain('href="https://frequencylocal.com/post-your-event"')
  })

  it('still turns the Space’s own page path into the site page', () => {
    const html = renderToStaticMarkup(<NetworkBandBlock metadata={metadata} p={{ title: 'Fridays', primaryLabel: 'Fridays', primaryHref: '/spaces/the-group/fridays' }} />)
    expect(html).toContain('href="/fridays"')
  })

  it('opens a circle card on its typed Frequency link', () => {
    const html = renderToStaticMarkup(
      <NetworkCirclesBlock
        metadata={metadata}
        p={{ circles: [{ title: 'Breathwork in the Park', href: 'https://frequencylocal.com/spaces/breathwork-in-the-park' }, { title: 'No link yet' }] }}
      />,
    )
    expect(html).toContain('href="https://frequencylocal.com/spaces/breathwork-in-the-park"')
    expect(html).toContain('See details')
  })
})

describe('the website footer sends another Space to Frequency', () => {
  it('opens a chapter path on Frequency and keeps the site’s own page on the site', async () => {
    const { siteFooterFor } = await import('@/lib/sites/site-footer')
    const footer = siteFooterFor(
      { columns: [{ title: 'Locations', lines: [], links: [{ label: 'La Jolla', href: '/spaces/the-group-la-jolla' }, { label: 'Fridays', href: '/spaces/the-group/fridays' }] }], blurb: null, line: null, note: null, suffix: null, copyright: null, logo: null, band: null, subscribe: null, utility: null },
      links,
      'https://frequencylocal.com',
    )
    expect(footer?.columns[0].links.map((l) => l.href)).toEqual(['https://frequencylocal.com/spaces/the-group-la-jolla', '/fridays'])
  })
})
