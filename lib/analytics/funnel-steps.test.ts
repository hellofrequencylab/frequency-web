import { describe, expect, it } from 'vitest'
import {
  FUNNEL_STEPS, FIRST_ACTION_EVENTS, acquisitionFunnel, funnelSignalKey, isFirstActionEvent, isOutsideArrival,
  isReturnVisit, outreachStepProps, parseFunnelSignalBody,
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

describe('the cold outreach pages (EMAIL-127)', () => {
  it('keeps the outreach tags only when the visit came from an outreach link', () => {
    expect(outreachStepProps('niche', 'view', '?utm_source=outreach&utm_medium=email&utm_campaign=outreach-abcd1234&utm_content=step2-claim'))
      .toEqual({ page: 'niche', step: 'view', campaign: 'outreach-abcd1234', content: 'step2-claim' })
    expect(outreachStepProps('walkthrough', 'view', '?utm_source=google&utm_campaign=outreach-abcd1234')).toEqual({ page: 'walkthrough', step: 'view' })
    expect(outreachStepProps('claim', 'click', '?utm_source=outreach&utm_campaign=someone@shop.com')).toEqual({ page: 'claim', step: 'click' })
  })

  it('admits the closed body only, first-party and off the member endpoint, once per page load and step', () => {
    expect(isTrackedEvent('funnel.outreach_step')).toBe(true)
    expect(pixelAllowsEvent('funnel.outreach_step')).toBe(false)
    expect(isClientEvent('funnel.outreach_step')).toBe(false)
    const ok = parseFunnelSignalBody({ v: V, event: 'funnel.outreach_step', props: { page: 'claim', step: 'click', campaign: 'outreach-abcd1234', email: 'x@y.z' } })
    expect(ok).toEqual({ v: V, event: 'funnel.outreach_step', props: { page: 'claim', step: 'click', campaign: 'outreach-abcd1234' } })
    expect(parseFunnelSignalBody({ v: V, event: 'funnel.outreach_step', props: { page: '/secret', step: 'view' } })).toBeNull()
    expect(parseFunnelSignalBody({ v: V, event: 'funnel.outreach_step', props: { page: 'niche', step: 'scroll' } })).toBeNull()
    expect(funnelSignalKey(ok!)).toBe(`funnel:${V}:funnel.outreach_step:claim:click`)
  })
})
