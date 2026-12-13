import { describe, expect, it } from 'vitest'
import { askHint, cardParts, checkinStreak, lowEnergyRun, sanitizeAnswers, sanitizeCard, strongStages, weekStartOf } from './player-core'

describe('sanitizeCard', () => {
  it('keeps known values and drops the rest', () => {
    const card = sanitizeCard({
      give: '  Clear asks  ',
      decide: 'night',
      ask: 'nope',
      hours: ['evening', 'morning', 'never'],
      capacityHours: '10',
      motives: ['values', 'people', 'career'],
      stages: { spark: 5, finish: '2', rally: 9 },
      birthDate: '1990-01-01',
    })
    expect(card.give).toBe('Clear asks')
    expect(card.decide).toBe('night')
    expect(card.ask).toBeNull()
    expect(card.hours).toEqual(['morning', 'evening'])
    expect(card.capacityHours).toBe(10)
    expect(card.motives).toEqual(['values', 'career'])
    expect(card.stages).toEqual({ spark: 5, finish: 2 })
    expect(card).not.toHaveProperty('birthDate')
  })

  it('returns an empty card for junk', () => {
    expect(cardParts(sanitizeCard(null))).toBe(0)
    expect(cardParts(sanitizeCard('x'))).toBe(0)
  })
})

describe('askHint', () => {
  it('reads as one plain line', () => {
    const card = sanitizeCard({ ask: 'yesno', decide: 'night', hours: ['morning', 'evening'] })
    expect(askHint('Ana Ruiz', card)).toBe('Ana likes a yes or no question and needs a night on big decisions. Best in the mornings and evenings.')
  })
  it('is null when the card says nothing about asking', () => {
    expect(askHint('Ana', sanitizeCard({ give: 'quiet' }))).toBeNull()
  })
})

describe('strongStages', () => {
  it('lists stages rated 4 or 5, strongest first', () => {
    expect(strongStages(sanitizeCard({ stages: { spark: 4, finish: 5, build: 3 } }))).toEqual(['finish', 'spark'])
  })
})

describe('weeks', () => {
  it('finds the Monday', () => {
    expect(weekStartOf('2026-12-13')).toBe('2026-12-07')
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14')
  })
  it('counts a streak back from this week or last', () => {
    expect(checkinStreak(['2026-12-07', '2026-11-30'], '2026-12-14')).toBe(2)
    expect(checkinStreak(['2026-12-14', '2026-11-30'], '2026-12-14')).toBe(1)
  })
  it('flags three low weeks in a row, and only then', () => {
    const low = [{ weekStart: '2026-12-14', energy: 2 }, { weekStart: '2026-12-07', energy: 1 }, { weekStart: '2026-11-30', energy: 2 }]
    expect(lowEnergyRun(low, '2026-12-14')).toBe(true)
    expect(lowEnergyRun([...low.slice(0, 2), { weekStart: '2026-11-30', energy: 4 }], '2026-12-14')).toBe(false)
    expect(lowEnergyRun(low.slice(1).concat({ weekStart: '2026-11-23', energy: 1 }), '2026-12-14')).toBe(true)
  })
})

describe('sanitizeAnswers', () => {
  it('keeps the five prompts only', () => {
    expect(sanitizeAnswers({ loved: 'the circle', extra: 'x' })).toEqual({ loved: 'the circle', drained: '', topTwo: '', need: '', drop: '' })
  })
})
