import { describe, expect, it } from 'vitest'
import {
  bareHost, cleanKeyword, compareWindows, competitorFor, locationFor, movement, movers, ourBest, parseOrganicItems,
  parseStoredResults, SAN_DIEGO, seedQueries, standings, unlistedAboveUs, UNITED_STATES, weekStart, type CheckRow,
} from './core'

const r = (position: number, domain: string) => ({ position, domain, url: `https://${domain}/x`, title: domain })
const comps = [{ domain: 'meetup.com', label: 'Meetup' }, { domain: 'eventbrite.com', label: 'Eventbrite' }]

describe('hosts', () => {
  it('normalises hosts and urls', () => {
    expect(bareHost('WWW.Meetup.com')).toBe('meetup.com')
    expect(bareHost('https://www.eventbrite.com/d/ca--encinitas/')).toBe('eventbrite.com')
    expect(bareHost('not a host')).toBeNull()
    expect(bareHost('')).toBeNull()
  })
  it('matches subdomains to the most specific competitor', () => {
    expect(competitorFor('events.meetup.com', comps)?.label).toBe('Meetup')
    expect(competitorFor('notmeetup.com', comps)).toBeNull()
  })
  it('counts every Space subdomain as ours', () => {
    expect(ourBest([r(9, 'meetup.com'), r(14, 'shearkarma.frequencylocal.com'), r(4, 'frequencylocal.com')])).toEqual({ position: 4, url: 'https://frequencylocal.com/x' })
    expect(ourBest([r(1, 'meetup.com')])).toBeNull()
  })
})

describe('keywords', () => {
  it('cleans typed keywords', () => {
    expect(cleanKeyword('  Sound   Bath  Encinitas ')).toBe('sound bath encinitas')
    expect(cleanKeyword('a')).toBeNull()
    expect(cleanKeyword('x'.repeat(121))).toBeNull()
  })
  it('reads local searches from San Diego and the rest nationally', () => {
    expect(locationFor('local')).toBe(SAN_DIEGO)
    expect(locationFor('host')).toBe(UNITED_STATES)
  })
  it('seeds the most shown queries that are not watched or urls', () => {
    const rows = [
      { query: 'frequency local', clicks: 1, impressions: 50, position: 2 },
      { query: 'sound bath encinitas', clicks: 0, impressions: 90, position: 30 },
      { query: 'frequencylocal.com', clicks: 0, impressions: 80, position: 1 },
      { query: 'breathwork', clicks: 0, impressions: 10, position: 40 },
    ]
    expect(seedQueries(rows, new Set(['frequency local']), 5)).toEqual(['sound bath encinitas', 'breathwork'])
  })
})

describe('provider results', () => {
  it('keeps organic items only and drops malformed ones', () => {
    const items = [
      { type: 'organic', rank_group: 2, domain: 'www.meetup.com', url: 'https://www.meetup.com/a', title: 'A' },
      { type: 'local_pack', rank_group: 1, domain: 'x.com', url: 'https://x.com' },
      { type: 'organic', rank_group: 1, domain: 'frequencylocal.com', url: 'https://frequencylocal.com/', title: 'F' },
      { type: 'organic', rank_group: 'x', domain: 'bad.com', url: 'https://bad.com' },
      { type: 'organic', rank_group: 3, domain: 'evil.com', url: 'javascript:alert(1)' },
      null,
    ]
    expect(parseOrganicItems(items).map((x) => [x.position, x.domain])).toEqual([[1, 'frequencylocal.com'], [2, 'meetup.com']])
    expect(parseOrganicItems('nope')).toEqual([])
  })
  it('round-trips stored results', () => {
    const stored = [r(3, 'meetup.com'), { position: 0, domain: 'x.com', url: 'https://x.com', title: '' }]
    expect(parseStoredResults(stored)).toEqual([r(3, 'meetup.com')])
  })
})

describe('scoreboard', () => {
  const checks: CheckRow[] = [
    { keyword: 'a', checkedOn: '2026-12-21', ourPosition: 5, results: [r(1, 'meetup.com'), r(2, 'yelp.com'), r(5, 'frequencylocal.com'), r(8, 'eventbrite.com')] },
    { keyword: 'b', checkedOn: '2026-12-21', ourPosition: null, results: [r(1, 'yelp.com'), r(30, 'eventbrite.com')] },
  ]
  it('ranks competitors by how often they beat us', () => {
    const { us, rivals } = standings(checks, comps)
    expect(us).toMatchObject({ ranked: 1, top10: 1, avgPosition: 5 })
    expect(rivals[0]).toMatchObject({ label: 'Eventbrite', ranked: 2, top10: 1, aboveUs: 1, avgPosition: 19 })
    expect(rivals[1]).toMatchObject({ label: 'Meetup', ranked: 1, top10: 1, aboveUs: 1 })
  })
  it('finds unlisted sites above us, once per keyword, page one when we are absent', () => {
    expect(unlistedAboveUs(checks, comps)).toEqual([{ domain: 'yelp.com', keywords: 2 }])
  })
})

describe('change over time', () => {
  it('reads movement as places gained', () => {
    expect(movement(3, 8)).toBe(5)
    expect(movement(null, 8)).toBeNull()
  })
  it('compares two Search Console windows', () => {
    const rows = compareWindows(
      [{ query: 'a', clicks: 1, impressions: 20, position: 4 }, { query: 'b', clicks: 0, impressions: 40, position: 30 }, { query: 'c', clicks: 0, impressions: 5, position: 2 }],
      [{ query: 'a', clicks: 0, impressions: 10, position: 9 }, { query: 'b', clicks: 0, impressions: 30, position: 20 }, { query: 'c', clicks: 0, impressions: 5, position: 50 }],
    )
    const m = movers(rows)
    expect(m.up.map((x) => x.query)).toEqual(['a'])
    expect(m.down.map((x) => x.query)).toEqual(['b'])
  })
  it('starts the week on Monday, UTC', () => {
    expect(weekStart(new Date('2026-12-18T15:00:00Z'))).toBe('2026-12-14')
    expect(weekStart(new Date('2026-12-14T00:00:00Z'))).toBe('2026-12-14')
    expect(weekStart(new Date('2026-12-20T23:59:00Z'))).toBe('2026-12-14')
  })
})
