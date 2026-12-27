import { describe, expect, it } from 'vitest'
import { firstEventSlug } from './post-event-link'
import { shareLine } from './share-line'

describe('firstEventSlug (LIVE-4893)', () => {
  it('reads the Share line the composer writes', () => {
    const body = shareLine({ kind: 'event', label: 'Full Moon Sound Bath', href: '/events/full-moon-sound-bath' })
    expect(body).toBe('I’m going to [Full Moon Sound Bath](/events/full-moon-sound-bath)')
    expect(firstEventSlug(body)).toBe('full-moon-sound-bath')
  })

  it('reads a pasted link on our own host, with or without www, and a trailing query or slash', () => {
    expect(firstEventSlug('Come! https://frequencylocal.com/events/ecstatic-dance-vista?ref=x')).toBe('ecstatic-dance-vista')
    expect(firstEventSlug('https://www.frequencylocal.com/events/Breathwork-1/')).toBe('breathwork-1')
    expect(firstEventSlug('see /events/kirtan.')).toBe('kirtan')
  })

  it('takes the first event when a post links two', () => {
    expect(firstEventSlug('/events/one and /events/two')).toBe('one')
  })

  it('never reads a page under /events as an event', () => {
    expect(firstEventSlug('make one at /events/new')).toBeNull()
    expect(firstEventSlug('/events/calendar /events/mine /events/drafts /events/scan')).toBeNull()
    expect(firstEventSlug('/events/new then /events/real-one')).toBe('real-one')
  })

  it('leaves another site’s /events/ path alone, and empty bodies', () => {
    expect(firstEventSlug('https://example.com/events/party')).toBeNull()
    expect(firstEventSlug('the word events/party')).toBeNull()
    expect(firstEventSlug('')).toBeNull()
    expect(firstEventSlug(null)).toBeNull()
  })
})
