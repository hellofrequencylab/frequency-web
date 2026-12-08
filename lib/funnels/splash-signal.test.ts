import { describe, expect, it } from 'vitest'
import { isTrackedEvent } from '@/lib/analytics/events'
import { parseSplashSignalBody, splashSignalKey, SPLASH_SIGNALS } from './splash-signal'

const v = 'abcdefghijklmnop'

describe('splash funnel signals (SCAN-1574)', () => {
  it('only names registered events', () => {
    for (const e of SPLASH_SIGNALS) expect(isTrackedEvent(e)).toBe(true)
  })

  it('accepts a closed body and keys it once per tab, event and sequence', () => {
    const body = parseSplashSignalBody({ v, event: 'onboarding.funnel_entered', props: { seq: 'breathwork', style: 'feature' } })
    expect(body).toEqual({ v, event: 'onboarding.funnel_entered', props: { seq: 'breathwork', style: 'feature' } })
    expect(splashSignalKey(body!)).toBe(`splash:${v}:onboarding.funnel_entered:breathwork`)
  })

  it('drops extra props instead of storing them', () => {
    const body = parseSplashSignalBody({ v, event: 'onboarding.funnel_captured', props: { seq: 'beta-default', style: 'feature', email: 'x@y.z' } })
    expect(body?.props).toEqual({ seq: 'beta-default', style: 'feature' })
  })

  it.each([
    null,
    { v: 'short', event: 'onboarding.funnel_entered', props: { seq: 'a', style: 'feature' } },
    { v, event: 'createspace.view', props: { seq: 'a', style: 'feature' } },
    { v, event: 'onboarding.funnel_entered', props: { seq: 'Has Spaces', style: 'feature' } },
    { v, event: 'onboarding.funnel_entered', props: { seq: 'a'.repeat(61), style: 'feature' } },
    { v, event: 'onboarding.funnel_entered', props: { seq: 'ok', style: 'cinematic' } },
    { v, event: 'onboarding.funnel_entered' },
  ])('refuses a malformed body (%#)', (raw) => {
    expect(parseSplashSignalBody(raw)).toBeNull()
  })
})
