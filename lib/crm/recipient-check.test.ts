import { describe, expect, it } from 'vitest'
import { checkFounderRecipient } from './recipient-check'

const ok = {
  firstName: 'Rebekah',
  personalLine: 'I came across your hot yoga studio in Encinitas, and Bikram with music sounds like a fun way to revisit a familiar sequence.',
  eventName: 'your classes',
  needsEvent: true,
}

describe('the recipient check (EMAIL-124)', () => {
  it('lets a named person with a specific line and a hook through', () => {
    expect(checkFounderRecipient(ok)).toEqual([])
    expect(checkFounderRecipient({ ...ok, personalLine: 'I came across your weekly sound gathering with crystal bowls and gongs, and I love what you are up to.' })).toEqual([])
  })

  it('holds a note with no real first name', () => {
    expect(checkFounderRecipient({ ...ok, firstName: 'there' })[0]).toMatch(/no real first name/)
    expect(checkFounderRecipient({ ...ok, firstName: '' })[0]).toMatch(/no real first name/)
  })

  it('holds a missing or stock personal line', () => {
    expect(checkFounderRecipient({ ...ok, personalLine: '' })[0]).toMatch(/no personal line/)
    expect(checkFounderRecipient({ ...ok, personalLine: 'I came across Leucadia 101 Main Street while looking at who hosts things nearby.' })[0]).toMatch(/generic/)
    expect(checkFounderRecipient({ ...ok, personalLine: 'I came across your Pilates classes in Escondido, and I love what you are up to.' })[0]).toMatch(/generic/)
  })

  it('holds a note that invites them to nothing, only when the step names the thing', () => {
    expect(checkFounderRecipient({ ...ok, eventName: '' })[0]).toMatch(/nothing to invite/)
    expect(checkFounderRecipient({ ...ok, eventName: '', needsEvent: false })).toEqual([])
  })

  it('takes the stock words off a line', () => {
    expect(checkFounderRecipient({ ...ok, personalLine: 'I came across your adult jiu-jitsu and boxing classes, and I love what you are up to.' })).toEqual([])
    expect(checkFounderRecipient({ ...ok, personalLine: 'I came across your studio, and I love what you are up to.' })[0]).toMatch(/generic/)
  })
})
