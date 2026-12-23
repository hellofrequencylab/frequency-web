import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatEventWhen } from '@/lib/time/zone'

// An event keeps its own clock as UTC parts (lib/time/zone.ts). A page that prints one in the reader's zone, or
// in the event's, moves it by the whole offset: a 5:00 AM walk read "Tue 9:00pm" on its own Space home.
describe('an event time reads as the event’s own clock', () => {
  it('reads a stored start the same with or without its Z', () => {
    expect(formatEventWhen('2026-12-23T05:00:00Z', null, { withZone: false })).toBe('Wed, Dec 23, 5:00 AM')
    expect(formatEventWhen('2026-12-23T05:00:00', null, { withZone: false })).toBe('Wed, Dec 23, 5:00 AM')
    expect(formatEventWhen('2026-12-23', null, { style: 'date' })).toBe('Wed, Dec 23')
  })

  it.each([
    'app/(main)/admin/event-seeder/intake-list.tsx',
    'app/(main)/admin/import/import-client.tsx',
    'app/(main)/circles/[slug]/manage/events-section.tsx',
    'app/(main)/events/scan/creator.tsx',
    'components/frequency/members/crew/crew-body.tsx',
    'components/frequency/members/journey/journey-course-body.tsx',
    'components/journey/v2/learn/host-schedule.tsx',
    'components/journey/v2/learn/journey-overview.tsx',
    'components/journey/v2/learn/learn-player.tsx',
  ])('%s prints it through the shared reader', (file) => {
    const src = readFileSync(file, 'utf8')
    expect(src).toContain('formatEventWhen(')
    expect(src).not.toMatch(/new Date\((iso|ev\.startsAt|event\.startsAt|extraction\.startsAt)\)\.toLocale/)
  })
})
