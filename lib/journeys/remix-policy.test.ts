import { describe, expect, it } from 'vitest'
import { remixModeFor } from './remix-policy'

describe('remixModeFor (owner 2026-12-01)', () => {
  it('opens free and community Journeys by default', () => {
    expect(remixModeFor({ house: false, paid: false })).toBe('full')
  })
  it('closes paid Space Journeys by default', () => {
    expect(remixModeFor({ house: false, paid: true })).toBe('off')
    expect(remixModeFor({ house: false, paid: true, setting: null })).toBe('off')
  })
  it("lets a paid Journey's owner open it", () => {
    expect(remixModeFor({ house: false, paid: true, setting: 'outline' })).toBe('outline')
    expect(remixModeFor({ house: false, paid: true, setting: 'full' })).toBe('full')
  })
  it('never remixes a Core Course, whatever the setting says', () => {
    expect(remixModeFor({ house: true, paid: false })).toBe('off')
    expect(remixModeFor({ house: true, paid: false, setting: 'full' })).toBe('off')
  })
  it('ignores an unknown setting', () => {
    expect(remixModeFor({ house: false, paid: false, setting: 'sure' })).toBe('full')
  })
})
