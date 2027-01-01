import { describe, it, expect } from 'vitest'
import { BOC_FAQ, data } from './business-of-community'

// Keep Certified review in sync with the public February workshop page.
describe('business-of-community template', () => {

  it('dates the free Certified review to the February workshop window', () => {
    const cost = BOC_FAQ.find((f) => f.q === 'What does it cost?')
    expect(cost?.a).toContain('Certified review is free for Community Books submitted by March 28, 2027, then comes with the Business plan.')
  })

  it('never uses a dash or an exclamation point in its copy', () => {
    const text = JSON.stringify(data)
    expect(text).not.toMatch(/[\u2013\u2014!]/)
  })

  it('answers the nine workshop questions', () => {
    expect(BOC_FAQ).toHaveLength(9)
  })
})
