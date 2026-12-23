import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withVisibleLocation } from './visible-location'

// LIVE-4750. `hide_address` kept leaking because each new list read `location` and never the flag. This
// walks the source: a file that asks the database for an event's location must read the flag too, or be
// named here with the reason its readers may hold the exact address.
const EXACT_BY_RIGHT: Record<string, string> = {
  'lib/importer/materialize.ts': 'staff import',
  'lib/flowweb/claim.ts': 'the organizer claiming their own event',
  'app/(main)/circles/[slug]/manage/events-actions.ts': 'the Circle\'s hosts',
  'app/(main)/admin/events/load-events.ts': 'staff and hosts',
  'app/(main)/admin/events/actions.ts': 'staff and hosts',
  'app/(main)/admin/events/[id]/page.tsx': 'staff and hosts',
  'app/(main)/events/scan/actions.ts': 'the member who scanned the flyer',
  'lib/calendar/entries.ts': 'the team\'s private calendar entries, not events',
  'app/calendar/private/[token]/route.ts': 'the team\'s private calendar entries, not events',
  'lib/events/event-drafts.ts': 'staff review of drafts',
  'app/(main)/circles/[slug]/manage/events-section.tsx': 'the Circle\'s hosts',
  'app/(main)/events/actions.ts': 'hosts editing, and the confirmation sent to someone admitted (admission.ts)',
  'app/events/claim/[token]/card/route.ts': 'the organizer\'s claim card',
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.tsx?$/.test(entry.name) && !entry.name.includes('.test.') ? [path] : []
  })
}

describe('a hidden address', () => {
  it('gives way to the city, and an open one is left alone', () => {
    const row = { location: '12 Sample St', city: 'Encinitas', region: 'CA' }
    expect(withVisibleLocation({ ...row, hide_address: true }).location).toBe('Encinitas, CA')
    expect(withVisibleLocation({ ...row, hide_address: false }).location).toBe('12 Sample St')
    expect(withVisibleLocation({ location: '12 Sample St', hide_address: true }).location).toBeNull()
  })

  it('is asked about wherever an event location is read', () => {
    const missing = ['lib', 'components', 'app'].flatMap(sources).filter((path) => {
      if (path in EXACT_BY_RIGHT) return false
      const text = readFileSync(path, 'utf8')
      const selects = [...text.matchAll(/(['"`])((?:(?!\1)[^\n])*)\1/g)].map((m) => m[2])
      return selects.some((s) => /\bstarts_at\b/.test(s) && /\blocation\b/.test(s) && /,/.test(s)) && !/hide_address|VISIBLE_LOCATION_COLUMNS|readUpcomingSeries/.test(text)
    })
    expect(missing.join("\n")).toBe("")
  })
})
