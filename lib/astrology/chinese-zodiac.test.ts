import { describe, it, expect } from 'vitest'
import { chineseYear, pairChinese } from './chinese-zodiac'

describe('chineseYear', () => {
  it('names the solar year from Li Chun', () => {
    expect(chineseYear('1984-06-01', 70)).toEqual({ year: 1984, animal: 'Rat', element: 'Wood', polarity: 'Yang' })
    expect(chineseYear('2000-08-01', 129)).toMatchObject({ animal: 'Dragon', element: 'Metal' })
    expect(chineseYear('1990-03-10', 349)).toMatchObject({ animal: 'Horse', element: 'Metal' })
    // Before the Sun reaches 315 degrees it is still the prior year.
    expect(chineseYear('1990-02-02', 313)).toMatchObject({ year: 1989, animal: 'Snake', element: 'Earth', polarity: 'Yin' })
    expect(chineseYear('1990-01-20', 299)).toMatchObject({ year: 1989 })
    expect(chineseYear('1990-02-05', 315.6)).toMatchObject({ year: 1990 })
  })
  it('returns null on junk', () => {
    expect(chineseYear('nope', 10)).toBeNull()
    expect(chineseYear('1990-01-01', Number.NaN)).toBeNull()
  })
})

describe('pairChinese', () => {
  const y = (animal: string, element = 'Wood') => ({ year: 0, animal, element, polarity: 'Yang' }) as never
  it('reads the classic animal relations', () => {
    expect(pairChinese(y('Rat'), y('Ox')).animals).toBe('six-harmony')
    expect(pairChinese(y('Rat'), y('Dragon')).animals).toBe('trine')
    expect(pairChinese(y('Rat'), y('Horse')).animals).toBe('clash')
    expect(pairChinese(y('Rat'), y('Goat')).animals).toBe('harm')
    expect(pairChinese(y('Rat'), y('Rat')).animals).toBe('same')
    expect(pairChinese(y('Rat'), y('Tiger')).animals).toBe('neutral')
  })
  it('reads the five-element cycles both ways', () => {
    expect(pairChinese(y('Rat', 'Wood'), y('Ox', 'Fire')).elements).toBe('a-feeds-b')
    expect(pairChinese(y('Rat', 'Fire'), y('Ox', 'Wood')).elements).toBe('b-feeds-a')
    expect(pairChinese(y('Rat', 'Wood'), y('Ox', 'Earth')).elements).toBe('a-checks-b')
    expect(pairChinese(y('Rat', 'Earth'), y('Ox', 'Wood')).elements).toBe('b-checks-a')
  })
})
