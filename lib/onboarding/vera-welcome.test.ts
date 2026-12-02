import { describe, it, expect } from 'vitest'
import { BETA_ENDS_FULL_LABEL } from '@/lib/core/launch-dates'
import { buildVeraOpening, buildWelcomeSlides } from './vera-welcome'

describe('buildVeraOpening', () => {
  it('continues from the member intent rather than asking cold', () => {
    const o = buildVeraOpening({ firstName: 'Mara', intent: 'meet people who run trails', interests: null, location: null })
    expect(o.message).toContain('Mara')
    expect(o.message).toContain('meet people who run trails')
    // It must NOT open with the cold "what brought you here" greeting.
    expect(o.message.toLowerCase()).not.toContain('what brought you here')
    expect(o.stage).toBe('orient')
    expect(o.suggestions.length).toBeGreaterThan(0)
  })

  it('falls back to interests when there is no stated intent', () => {
    const o = buildVeraOpening({ firstName: 'Sam', intent: null, interests: 'vinyl, cold plunges', location: null })
    expect(o.message).toContain('vinyl, cold plunges')
  })

  it('still greets warmly with neither intent nor interests', () => {
    const o = buildVeraOpening({ firstName: null, intent: null, interests: null, location: null })
    expect(o.message).toContain('Welcome in')
    expect(o.message).toContain('circle')
  })

  it('sanitizes wrapping quotes and trailing periods from intent', () => {
    const o = buildVeraOpening({ firstName: 'Lee', intent: '"a running club."', interests: null, location: null })
    // No doubled quotes or stray trailing period inside the quoted phrase.
    expect(o.message).toContain('"a running club."')
    expect(o.message).not.toContain('""')
  })
})

describe('buildWelcomeSlides', () => {
  it('opens personalized, then walks the site (incl. a circles slide), every slide illustrated', () => {
    const slides = buildWelcomeSlides({ firstName: 'Mara', intent: 'find a running club', interests: null, location: null })
    expect(slides.length).toBeGreaterThanOrEqual(5)
    // First slide reflects who they are + what they came for.
    expect(slides[0].title).toContain('Mara')
    expect(slides[0].body).toContain('find a running club')
    // The tour explains circles somewhere in the deck.
    expect(slides.some((s) => s.title.toLowerCase().includes('circle'))).toBe(true)
    // Every slide names a vector illustration to render.
    expect(slides.every((s) => typeof s.art === 'string' && s.art.length > 0)).toBe(true)
  })

  it('degrades gracefully with no context', () => {
    const slides = buildWelcomeSlides({ firstName: null, intent: null, interests: null, location: null })
    expect(slides.length).toBeGreaterThanOrEqual(5)
    expect(slides[0].title.length).toBeGreaterThan(0)
    expect(slides[0].art).toBe('welcome')
  })

  it('no longer references the induction oath in the no-context opening', () => {
    const o = buildVeraOpening({ firstName: null, intent: null, interests: null, location: null })
    expect(o.message.toLowerCase()).not.toContain('oath')
  })
})

describe('buildVeraOpening branches by persona (LIVE-796, ADR-1715)', () => {
  const base = { firstName: 'Sam', intent: null, interests: null, location: null }
  it('hands a host one Circle', () => {
    const o = buildVeraOpening({ ...base, persona: 'builder' })
    expect(o.message).toMatch(/one Circle/)
    expect(o.suggestions[0]).toBe('Start one Circle')
  })
  // LIVE-2904 (owner 2026-12-02): a free Space is no longer a plan. During the beta a new Space stays free;
  // after it, a new Space runs on Crew.
  it('hands a practitioner their own Space', () => {
    const o = buildVeraOpening({ ...base, persona: 'practitioner', now: new Date('2026-12-15T12:00:00Z') })
    expect(o.message).toMatch(/Open your Space/)
    expect(o.message).toMatch(/stays free/)
    expect(o.message).not.toMatch(/free Space|Hosting is free/)
    expect(o.suggestions[0]).toBe('Open your Space')
  })
  // The beta runs THROUGH its last day (Pacific), so on that day a new Space still stays free and the line
  // says "by", never "before".
  it('still says a new Space stays free on the last day of the beta', () => {
    const o = buildVeraOpening({ ...base, persona: 'practitioner', now: new Date('2027-01-31T20:00:00Z') })
    expect(o.message).toContain(`A Space you open by ${BETA_ENDS_FULL_LABEL} stays free.`)
    expect(o.message).not.toMatch(/before January/)
  })
  it('names the same new-Space rule on the Spaces slide, either side of the beta end', () => {
    const during = buildWelcomeSlides({ ...base, now: new Date('2027-01-31T20:00:00Z') }).find((s) => s.art === 'spaces')!
    expect(during.body).toContain(`A Space you open by ${BETA_ENDS_FULL_LABEL} stays free.`)
    const after = buildWelcomeSlides({ ...base, now: new Date('2027-02-02T12:00:00Z') }).find((s) => s.art === 'spaces')!
    expect(after.body).toContain('A new Space runs on Crew')
    expect(after.body).not.toMatch(/stays free/)
  })
  it('says a new Space runs on Crew once the beta is over', () => {
    const o = buildVeraOpening({ ...base, persona: 'practitioner', now: new Date('2027-02-02T12:00:00Z') })
    expect(o.message).toMatch(/runs on Crew/)
    expect(o.message).not.toMatch(/stays free/)
  })
  it('keeps the tour for everyone else', () => {
    expect(buildVeraOpening({ ...base, persona: 'visitor' })).toEqual(buildVeraOpening(base))
  })
  it('never uses an em dash', () => {
    for (const persona of ['builder', 'practitioner']) expect(buildVeraOpening({ ...base, persona }).message).not.toContain('—')
  })
})
