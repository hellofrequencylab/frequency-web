import { describe, expect, it } from 'vitest'
import { leftOutLine } from './email-writer-core'

const none = { invalid: 0, duplicate: 0, unknownConsent: 0, unsubscribed: 0, suppressed: 0, muted: 0 }

describe('desktop email writer, who is left out (EMAIL-164)', () => {
  it('says nothing before the audience is counted', () => {
    expect(leftOutLine(null)).toBeNull()
  })
  it('names every reason with its count, unsubscribed and bounced first', () => {
    expect(leftOutLine({ ...none, unsubscribed: 3, suppressed: 1, unknownConsent: 2 })).toBe(
      'Left out: 3 unsubscribed, 1 bounced or marked spam, 2 never said yes.',
    )
  })
  it('says so when nobody is left out', () => {
    expect(leftOutLine(none)).toBe('Nobody in this audience is left out.')
  })
})
