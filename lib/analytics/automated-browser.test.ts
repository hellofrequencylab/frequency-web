import { describe, expect, it } from 'vitest'
import { isAutomatedBrowser } from './automated-browser'

describe('isAutomatedBrowser (LIVE-3547)', () => {
  it('is true only when the browser reports webdriver', () => {
    expect(isAutomatedBrowser({ webdriver: true })).toBe(true)
    expect(isAutomatedBrowser({ webdriver: false })).toBe(false)
    expect(isAutomatedBrowser({})).toBe(false)
    expect(isAutomatedBrowser(undefined)).toBe(false)
  })
})
