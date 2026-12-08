import { describe, expect, it } from 'vitest'
import { eventSearchDescription, localSearchTitle, searchDescription } from './discover-search-copy'

describe('public discovery search copy', () => {
  it('uses public locality without repeating it or matching a partial word', () => {
    expect(localSearchTitle('Craft Night', ' Vista ')).toBe('Craft Night in Vista')
    expect(localSearchTitle('Meld Coworking (VISTA)', 'Vista')).toBe('Meld Coworking (VISTA)')
    expect(localSearchTitle('Chula VistaCraft Night', 'Vista')).toBe('Chula VistaCraft Night in Vista')
    expect(localSearchTitle('Online Craft Night', null)).toBe('Online Craft Night')
  })

  it('uses a fallback for blank copy and normalizes or shortens the host’s copy', () => {
    expect(searchDescription(' \n ', 'Fallback.')).toBe('Fallback.')
    expect(searchDescription(' Bring a project.\nMeet your neighbors. ', 'Fallback.'))
      .toBe('Bring a project. Meet your neighbors.')
    const description = searchDescription('Bring a project to the table. '.repeat(8), 'Fallback.')
    expect(description.length).toBeLessThanOrEqual(155)
    expect(description).toMatch(/\b\w+\.?…$/)
  })
})

describe('eventSearchDescription (SCAN-1567)', () => {
  it('opens a dated page with its day and town', () => {
    expect(eventSearchDescription({ description: 'Yoga with kittens.', fallback: 'x', day: 'Sun, Dec 13', city: 'Oceanside' }))
      .toBe('Sun, Dec 13 in Oceanside. Yoga with kittens.')
  })
  it('does not repeat a town the description already names', () => {
    expect(eventSearchDescription({ description: 'A new moon session in Oceanside.', fallback: 'x', day: 'Thu, Dec 10', city: 'Oceanside' }))
      .toBe('Thu, Dec 10. A new moon session in Oceanside.')
  })
  it('gives a series anchor the town alone, and falls back when there is no description', () => {
    expect(eventSearchDescription({ description: null, fallback: 'Find the details.', day: null, city: 'Encinitas' }))
      .toBe('In Encinitas. Find the details.')
    expect(eventSearchDescription({ description: ' Hi ', fallback: 'x' })).toBe('Hi')
  })
  it('stays within the 155-character snippet once the page clips it', () => {
    const out = searchDescription(eventSearchDescription({ description: 'word '.repeat(60), fallback: 'x', day: 'Mon, Jan 4', city: 'Vista' }), 'x')
    expect(out.length).toBeLessThanOrEqual(155)
    expect(out.startsWith('Mon, Jan 4 in Vista. ')).toBe(true)
  })
})
