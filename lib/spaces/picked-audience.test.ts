import { describe, expect, it } from 'vitest'
import { definitionToFilter, normalizeContactIds, MAX_PICKED_CONTACTS } from './audiences'
import { storedAudience } from './stored-audience'
import { filterKey, pickedLabel, PICKED_KEY } from './email-review-core'

// LIVE-4960: a message to people picked in the CRM must never widen to the Space's whole contact book.
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('LIVE-4960 picked by hand', () => {
  it('keeps only real contact ids, once each, up to the cap', () => {
    expect(normalizeContactIds([A, A.toUpperCase(), ' ' + B, 'nope', 7])).toEqual([A, B])
    expect(normalizeContactIds(Array.from({ length: 40 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`))).toHaveLength(MAX_PICKED_CONTACTS)
  })

  it('reads a list with nothing valid as nobody, and a missing key as no narrowing', () => {
    expect(normalizeContactIds(['junk'])).toEqual([])
    expect(normalizeContactIds(undefined)).toBeNull()
    expect(normalizeContactIds('not a list')).toBeNull()
  })

  it('survives being stored and read back, so a saved draft never turns into everyone', () => {
    expect(definitionToFilter({ contacts: [A] })).toEqual({ contacts: [A] })
    expect(storedAudience({ contacts: [A] })).toEqual({ contacts: [A] })
    expect(storedAudience({ contacts: ['junk'] })).toEqual({ contacts: [] })
  })

  it('never reads as the whole list on Review', () => {
    expect(filterKey({ contacts: [A] })).toBe(PICKED_KEY)
    expect(filterKey({ contacts: [] })).toBe(PICKED_KEY)
    expect(pickedLabel(1)).toBe('One person you picked')
    expect(pickedLabel(3)).toBe('3 people you picked')
  })
})

describe('a follow-up audience never widens (EMAIL-221)', () => {
  it('keeps the follow-up on a stored draft, and a bad one narrows to nobody', async () => {
    const { definitionToFilter, normalizeFollowUp } = await import('./audiences')
    const id = '3f2b9c1e-1111-4222-8333-444455556666'
    expect(definitionToFilter({ followUp: { campaign: id, who: 'quiet' } })).toEqual({ followUp: { campaign: id, who: 'quiet' } })
    expect(definitionToFilter({ followUp: { campaign: 'nope', who: 'clicked', link: 'x.com/a' } }).followUp).toEqual({ campaign: 'invalid', who: 'clicked', link: 'x.com/a' })
    expect(normalizeFollowUp('everyone')).toBeNull()
    expect(filterKey({ followUp: { campaign: id, who: 'quiet' } })).toBe('followup')
  })
})
