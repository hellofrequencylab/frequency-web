import { describe, expect, it } from 'vitest'
import { audienceLabel } from './audience-label'

describe('audienceLabel', () => {
  it('names builtin audiences in plain words', () => {
    expect(audienceLabel('members')).toBe('All members')
    expect(audienceLabel('imported_contacts')).toBe("Daniel's personal list")
    expect(audienceLabel('quiet_14')).toBe('Members quiet for 14 days')
  })

  it('never shows a raw id for hand-picked people', () => {
    const id = '0552b215-7135-4987-98d1-94972b0fa059'
    expect(audienceLabel(`profiles:${id}`, new Map([[id, 'Logan Moore']]))).toBe('Logan Moore')
    expect(audienceLabel(`contact:${id}`)).toBe('1 person')
    expect(audienceLabel('profiles:a,b,c,d')).toBe('4 people')
    expect(audienceLabel(`profiles:${id}`)).not.toContain(id)
  })

  it('uses a saved segment label without its prefix', () => {
    expect(audienceLabel('seg:yoga', new Map(), new Map([['seg:yoga', 'Segment: Yoga people']]))).toBe('Yoga people')
  })
})
