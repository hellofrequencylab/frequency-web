import { describe, expect, it } from 'vitest'
import {
  FUNNEL_STEPS, FIRST_ACTION_EVENTS, acquisitionFunnel, funnelSignalKey, isFirstActionEvent, isOutsideArrival,
  isReturnVisit, parseFunnelSignalBody,
} from './funnel-steps'
import { isClientEvent, isTrackedEvent } from './events'
import { pixelAllowsEvent } from './sanitize'

const V = 'abcdefghijklmnop'
const DAY = 86_400_000

describe('the acquisition funnel steps (EMAIL-089)', () => {
  it('names the five steps in order, each on a registered event', () => {
    expect(FUNNEL_STEPS.map((s) => s.key)).toEqual(['landing', 'cookie_choice', 'signup', 'first_action', 'return'])
    for (const s of FUNNEL_STEPS) expect(isTrackedEvent(s.event), s.event).toBe(true)
    for (const e of FIRST_ACTION_EVENTS) expect(isTrackedEvent(e), e).toBe(true)
  })

  it('keeps every funnel event first-party and off the member track endpoint', () => {
    for (const s of FUNNEL_STEPS.filter((x) => x.event.startsWith('funnel.'))) {
      expect(pixelAllowsEvent(s.event), s.event).toBe(false)
      expect(isClientEvent(s.event), s.event).toBe(false)
    }
  })

  it('admits only the two anonymous steps with their closed props', () => {
    expect(parseFunnelSignalBody({ v: V, event: 'funnel.landing', props: { path: '/secret?x=1' } })).toEqual({ v: V, event: 'funnel.landing', props: {} })
    expect(parseFunnelSignalBody({ v: V, event: 'funnel.cookie_choice', props: { choice: 'denied' } })?.props).toEqual({ choice: 'denied' })
    expect(parseFunnelSignalBody({ v: V, event: 'funnel.cookie_choice', props: { choice: 'maybe' } })).toBeNull()
    expect(parseFunnelSignalBody({ v: V, event: 'funnel.first_action' })).toBeNull()
    expect(parseFunnelSignalBody({ v: V, event: 'account.created' })).toBeNull()
    expect(parseFunnelSignalBody({ v: 'short', event: 'funnel.landing' })).toBeNull()
    expect(parseFunnelSignalBody(null)).toBeNull()
  })

  it('counts a step once per page load', () => {
    expect(funnelSignalKey({ v: V, event: 'funnel.landing', props: {} })).toBe(`funnel:${V}:funnel.landing`)
  })

  it('a first action needs a member', () => {
    expect(isFirstActionEvent('event.rsvp', 'p1')).toBe(true)
    expect(isFirstActionEvent('event.rsvp', null)).toBe(false)
    expect(isFirstActionEvent('nav.page_view', 'p1')).toBe(false)
  })

  it('a return is a later day inside the window', () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    expect(isReturnVisit(new Date(now - 2 * 3_600_000).toISOString(), now)).toBe(false)
    expect(isReturnVisit(new Date(now - 2 * DAY).toISOString(), now)).toBe(true)
    expect(isReturnVisit(new Date(now - 45 * DAY).toISOString(), now)).toBe(false)
    expect(isReturnVisit(null, now)).toBe(false)
    expect(isReturnVisit('garbage', now)).toBe(false)
  })

  it('an arrival is a direct visit or another site, never a reload or an inside link', () => {
    const host = 'www.frequencylocal.com'
    expect(isOutsideArrival({ referrer: '', host, navigationType: 'navigate' })).toBe(true)
    expect(isOutsideArrival({ referrer: 'https://www.google.com/', host, navigationType: 'navigate' })).toBe(true)
    expect(isOutsideArrival({ referrer: `https://${host}/pricing`, host, navigationType: 'navigate' })).toBe(false)
    expect(isOutsideArrival({ referrer: '', host, navigationType: 'reload' })).toBe(false)
    expect(isOutsideArrival({ referrer: '', host, navigationType: 'back_forward' })).toBe(false)
  })

  it('reads visits for the anonymous steps and members for the rest', () => {
    const rows = acquisitionFunnel([
      { eventType: 'funnel.landing', events: 40, actors: 0 },
      { eventType: 'account.created', events: 9, actors: 7 },
    ])
    expect(rows.map((r) => r.actors)).toEqual([40, 0, 7, 0, 0])
    expect(rows.every((r) => r.dropPct === null)).toBe(true)
  })
})
