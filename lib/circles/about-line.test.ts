import { describe, expect, it } from 'vitest'
import { aboutBesideName } from './about-line'

describe('aboutBesideName', () => {
  it('skips an opening line that only repeats the name', () => {
    expect(aboutBesideName('Dawn walks', 'Dawn walks\n\nEarly risers')).toBe('Early risers')
    expect(aboutBesideName('Dawn walks', 'dawn walks.\nEarly risers')).toBe('Early risers')
  })
  it('keeps a sentence that merely starts with the name', () => {
    expect(aboutBesideName('Dawn walks', 'Dawn walks are for early risers.')).toBe('Dawn walks are for early risers.')
  })
  it('reads an About that is only the name, or nothing, as none', () => {
    expect(aboutBesideName('Dawn walks', 'Dawn walks')).toBeNull()
    expect(aboutBesideName('Dawn walks', '  ')).toBeNull()
    expect(aboutBesideName('Dawn walks', null)).toBeNull()
  })
})
