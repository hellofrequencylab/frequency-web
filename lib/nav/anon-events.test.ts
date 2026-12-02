import { describe, expect, it } from 'vitest'
import { anonEventsRewrite, EVENTS_PUBLIC_PATH } from './anon-events'

describe('anonEventsRewrite (PERF-045)', () => {
  it('sends a signed-out events index to the light public page', () => {
    expect(anonEventsRewrite('/events', false)).toBe(EVENTS_PUBLIC_PATH)
    expect(anonEventsRewrite('/events/', false)).toBe(EVENTS_PUBLIC_PATH)
  })

  it('leaves a member on the member page', () => {
    expect(anonEventsRewrite('/events', true)).toBeNull()
  })

  it('never touches an event, the create flow or any other path', () => {
    for (const p of ['/events/sound-bath', '/events/new', '/events/calendar', '/events/mine', '/feed', '/']) {
      expect(anonEventsRewrite(p, false), p).toBeNull()
    }
  })
})
