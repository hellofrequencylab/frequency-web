import { describe, expect, it } from 'vitest'
import { FEATURE_SIGNALS, featureSignalKey, parseFeatureSignalBody } from './signal'
import { ANALYTICS_EVENTS } from '@/lib/analytics/events'

// SCAN-1368: the quick builder signals carry a feature id and a closed method word, never text.

const V = 'abcdefghijklmnop'

describe('the quick builder signals', () => {
  it('are registered in the taxonomy, server-side only, with the finish', () => {
    for (const s of [...FEATURE_SIGNALS, 'featurebuilder.finished']) {
      const def = ANALYTICS_EVENTS.find((e) => e.name === s)
      expect(def, s).toBeDefined()
      expect(def?.clientEmittable, s).toBe(false)
    }
  })

  it('keep only the feature id on a start', () => {
    expect(parseFeatureSignalBody({ v: V, event: 'featurebuilder.started', props: { feature: 'spotlight', name: 'typed' } })).toEqual({ v: V, event: 'featurebuilder.started', props: { feature: 'spotlight' } })
  })

  it('need a closed method on a claim', () => {
    expect(parseFeatureSignalBody({ v: V, event: 'featurebuilder.claimed', props: { feature: 'email', method: 'google', email: 'a@b.c' } })).toEqual({ v: V, event: 'featurebuilder.claimed', props: { feature: 'email', method: 'google' } })
    expect(parseFeatureSignalBody({ v: V, event: 'featurebuilder.claimed', props: { feature: 'email' } })).toBeNull()
    expect(parseFeatureSignalBody({ v: V, event: 'featurebuilder.claimed', props: { feature: 'email', method: 'sms' } })).toBeNull()
  })

  it('refuse anything else', () => {
    expect(parseFeatureSignalBody(null)).toBeNull()
    expect(parseFeatureSignalBody('x')).toBeNull()
    expect(parseFeatureSignalBody({ v: 'short', event: 'featurebuilder.started', props: { feature: 'space' } })).toBeNull()
    expect(parseFeatureSignalBody({ v: V, event: 'featurebuilder.finished', props: { feature: 'space' } })).toBeNull()
    expect(parseFeatureSignalBody({ v: V, event: 'featurebuilder.started', props: { feature: 'nope' } })).toBeNull()
    expect(parseFeatureSignalBody({ v: V, event: 'featurebuilder.started' })).toBeNull()
  })

  it('key each tab, event and feature once', () => {
    const b = parseFeatureSignalBody({ v: V, event: 'featurebuilder.started', props: { feature: 'website' } })
    expect(b && featureSignalKey(b)).toBe(`feature_builder:${V}:featurebuilder.started:website`)
  })
})
