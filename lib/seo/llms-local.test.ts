import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SITE_URL } from '@/lib/site'

// The pure line builder is exercised here; the reads are pinned by source shape, the same archetype as
// lib/events/series-seo.test.ts (a stubbed client would pass a read that gates nothing).
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('no db in this test') } }))

import { localListingLines, eventDayLabel, LOCAL_HEADING } from './llms-local'

const NOW = Date.parse('2027-01-04T18:00:00Z') // a Monday
const day = (n: number) => new Date(NOW + n * 24 * 3600_000).toISOString()

const opts = { events: 30, circles: 60, spaces: 60, level: '##' as const }

describe('localListingLines', () => {
  it('names events soonest first, with the weekday, date, city and the canonical /events URL', () => {
    const out = localListingLines(
      {
        events: [
          { slug: 'later', title: 'Beach cleanup', startsAt: day(3), city: 'Oceanside', isSeriesHome: false },
          { slug: 'sooner', title: 'Morning [run] club', startsAt: day(1), isSeriesHome: true, timeZone: 'America/Los_Angeles' },
        ],
        circles: [],
        spaces: [],
        now: NOW,
      },
      opts,
    )
    expect(out[0]).toBe(`## ${LOCAL_HEADING}`)
    const lines = out.filter((l) => l.startsWith('- ['))
    expect(lines[0]).toBe(`- [Morning (run) club](${SITE_URL}/events/sooner): Tuesday, January 5, 2027.`)
    expect(lines[1]).toBe(`- [Beach cleanup](${SITE_URL}/events/later): Thursday, January 7, 2027, Oceanside.`)
    expect(out.join('\n')).not.toContain('—')
  })

  it('drops a series home whose own date has passed, and caps the list', () => {
    const out = localListingLines(
      {
        events: [
          { slug: 'old-home', title: 'Old', startsAt: day(-3), isSeriesHome: true },
          ...Array.from({ length: 5 }, (_, i) => ({ slug: `e${i}`, title: `E${i}`, startsAt: day(i + 1), isSeriesHome: false })),
        ],
        circles: [],
        spaces: [],
        now: NOW,
      },
      { ...opts, events: 3 },
    )
    const text = out.join('\n')
    expect(text).not.toContain('/events/old-home')
    expect(out.filter((l) => l.includes('/events/')).length).toBe(3)
  })

  it('groups Circles and Spaces by town, founding towns first', () => {
    const out = localListingLines(
      {
        events: [],
        circles: [
          { id: '1', slug: 'run', name: 'Run club', city: 'Escondido' },
          { id: '2', slug: 'sit', name: 'Sit', city: 'Oceanside' },
          { id: '3', slug: 'paint', name: 'Paint', city: null },
        ],
        spaces: [{ slug: 'studio', name: 'The Studio', city: 'Carlsbad' }],
        now: NOW,
      },
      opts,
    )
    const text = out.join('\n')
    expect(text.indexOf('Oceanside:')).toBeLessThan(text.indexOf('Escondido:'))
    expect(text.indexOf('Escondido:')).toBeLessThan(text.indexOf('Town not listed:'))
    expect(text).toContain(`- [Run club](${SITE_URL}/discover/circles/run)`)
    expect(text).toContain(`- [The Studio](${SITE_URL}/spaces/studio)`)
  })

  it('prints nothing at all when there is nothing to name', () => {
    expect(localListingLines({ events: [], circles: [], spaces: [], now: NOW }, opts)).toEqual([])
  })

  it('names the day the host typed for an early-morning start (starts_at is wall clock as UTC parts)', () => {
    // SCAN-1565: a midnight Pacific start is stored as 00:00Z; read as an instant it printed the day before.
    expect(eventDayLabel('2026-12-08T00:00:00+00:00', 'America/Los_Angeles')).toBe('Tuesday, December 8, 2026')
    expect(eventDayLabel('2026-12-08T07:30:00+00:00', null)).toBe('Tuesday, December 8, 2026')
  })

  it('falls back to the home zone on a bad zone', () => {
    expect(eventDayLabel(day(1), 'Not/AZone')).toBe('Tuesday, January 5, 2027')
  })
})

describe('reads only what the sitemap reads', () => {
  const src = readFileSync(join(process.cwd(), 'lib/seo/llms-local.ts'), 'utf8')
  it('uses the sitemap readers under the operator occurrence knob, and fails soft', () => {
    expect(src).toContain('listSitemapEventEntries({ occurrences: indexedOccurrences')
    expect(src).toContain('getPublicCircles(')
    expect(src).toContain('listNetworkedSpaces()')
    expect(src).toContain('resolveProfileSiteCanonical(')
    expect(src).toMatch(/catch \{\s*return \[\]/)
  })
})
