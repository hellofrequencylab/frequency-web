import { describe, expect, it } from 'vitest'
import { GROUP_SIZE_ERROR, parseGroupSize } from './group-size'

describe('parseGroupSize', () => {
  it('reads a whole number, and nothing or nonsense as no limit', () => {
    expect(parseGroupSize(' 24 ')).toBe(24)
    expect(parseGroupSize('100000')).toBe(100_000)
    for (const none of ['', '   ', '0', '-3', 'lots', null]) expect(parseGroupSize(none)).toBeNull()
  })

  it('refuses a size the database cannot hold, and says the limit (LIVE-4831)', () => {
    expect(parseGroupSize('100001')).toBe('too-big')
    expect(parseGroupSize('999999999999')).toBe('too-big')
    expect(GROUP_SIZE_ERROR).toBe('The largest group size is 100,000. Leave it blank for unlimited.')
  })
})
