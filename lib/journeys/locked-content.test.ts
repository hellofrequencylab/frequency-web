import { describe, it, expect } from 'vitest'
import { buildJourneyTree } from './tree'
import { withholdLockedLessons } from './locked-content'
import type { LessonContent } from './store'

// A WEEK THAT HAS NOT OPENED SENDS NOTHING TO THE BROWSER. The player page hands every lesson's
// content to a client component, so whatever is in that map can be read from the page source by
// anyone who opens /journeys/<slug>/play?lesson=<a locked lesson>. Pure, no mocks.

const content = (id: string): LessonContent => ({
  id,
  type: 'video',
  title: `Lesson ${id}`,
  body: 'The words of the lesson.',
  media: { video: 'https://video.example.test/private', files: [{ url: 'https://files.example.test/workbook.pdf' }] },
  estMinutes: 5,
  practiceId: null,
  required: true,
  check: { question: 'Which one?', options: ['A', 'B'], answer: 1, explanation: 'B, because.' },
  coachingPrompt: 'A coaching line.',
  warmupMessage: 'A warm-up line.',
  extraCredit: false,
  bonusZaps: 0,
})

const tree = buildJourneyTree(
  [
    { id: 'week-1', parent_id: null, block_type: 'phase', sort_order: 0, title: 'Week 1', required: true, est_minutes: null, practice_id: null },
    { id: 'week-2', parent_id: null, block_type: 'phase', sort_order: 1, title: 'Week 2', required: true, est_minutes: null, practice_id: null },
    { id: 'open', parent_id: 'week-1', block_type: 'video', sort_order: 0, title: 'Open', required: true, est_minutes: 5, practice_id: null },
    { id: 'locked', parent_id: 'week-2', block_type: 'video', sort_order: 0, title: 'Locked', required: true, est_minutes: 5, practice_id: null },
  ],
  [],
)
const locks = [
  { locked: false, unlockAt: null },
  { locked: true, unlockAt: new Date('2027-01-08T00:00:00Z') },
]

describe('withholdLockedLessons', () => {
  const source = { open: content('open'), locked: content('locked') }
  const out = withholdLockedLessons(tree, locks, source)

  it('sends an open lesson whole', () => {
    expect(out.open).toEqual(source.open)
  })

  it('sends none of a locked lesson: no words, media, check answer or coaching', () => {
    expect(out.locked.body).toBeNull()
    expect(out.locked.media).toBeNull()
    expect(out.locked.check).toBeNull()
    expect(out.locked.coachingPrompt).toBeNull()
    expect(out.locked.warmupMessage).toBeNull()
    expect(JSON.stringify(out.locked)).not.toContain('example.test')
  })

  it('keeps what the outline needs to name the locked step', () => {
    expect(out.locked).toMatchObject({ id: 'locked', title: 'Lesson locked', type: 'video', required: true, estMinutes: 5 })
  })

  it('leaves the source map untouched', () => {
    expect(source.locked.body).toBe('The words of the lesson.')
  })

  it('withholds nothing when no week is locked', () => {
    expect(withholdLockedLessons(tree, [{ locked: false, unlockAt: null }, { locked: false, unlockAt: null }], source)).toEqual(source)
  })
})
