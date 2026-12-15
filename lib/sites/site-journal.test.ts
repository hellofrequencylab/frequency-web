import { describe, it, expect } from 'vitest'
import { docHasLibraryRole, journalSlugPart, readSiteJournalRows, readTime, siteJournalFrom, siteJournalRows, splitAnnouncement } from './site-journal'

const ID_A = '1a2b3c4d-0000-4000-8000-000000000001'
const ID_B = '9f8e7d6c-0000-4000-8000-000000000002'
const wall = [
  { id: ID_B, body: 'A member said hello', post_type: 'feed', created_at: '2026-03-01T10:00:00Z' },
  { id: ID_A, body: 'Slow beauty, explained\n\nFirst paragraph of the piece.\n\nSecond paragraph.', post_type: 'announcement', created_at: '2025-08-09T10:00:00Z', media_urls: ['https://cdn.example.com/a.jpg'] },
  { id: ID_B, body: 'A newer note\n\nWith some words.', post_type: 'announcement', created_at: '2026-02-01T10:00:00Z' },
]
const practices = {
  journeys: [{ kind: 'journey' as const, id: 'j1', slug: 'gentle-reset', title: 'Gentle reset', summary: 'Seven days of care.', emoji: null, adoptCount: 12, category: 'Care' }],
  practices: [{ kind: 'practice' as const, id: 'p1', slug: 'scalp-ritual', title: 'Scalp ritual', summary: 'Five minutes.', emoji: null, adoptCount: 0 }],
}
const on = { journeys: true, practices: true }

describe('a Space website journal (LIVE-3883)', () => {
  it('makes posts from the team announcements only, newest first, with title, excerpt, read time and photo', () => {
    const entries = siteJournalFrom({ wall, practices: null, switches: on })
    expect(entries.map((e) => e.title)).toEqual(['A newer note', 'Slow beauty, explained'])
    const piece = entries[1]
    expect(piece).toMatchObject({ kind: 'post', category: 'Journal', slug: 'slow-beauty-explained-1a2b3c4d', meta: '1 min read', date: 'August 2025', image: 'https://cdn.example.com/a.jpg', appPath: null })
    expect(piece.paragraphs).toEqual(['First paragraph of the piece.', 'Second paragraph.'])
    expect(piece.excerpt).toBe('First paragraph of the piece. Second paragraph.')
  })

  it('adds the Space Journeys and Practices after the posts, each behind its own switch', () => {
    const entries = siteJournalFrom({ wall, practices, switches: on })
    expect(entries.map((e) => e.slug)).toEqual(['a-newer-note-9f8e7d6c', 'slow-beauty-explained-1a2b3c4d', 'journey-gentle-reset', 'practice-scalp-ritual'])
    expect(entries[2]).toMatchObject({ kind: 'journey', category: 'Care', meta: '12 on it', appPath: '/journeys/gentle-reset', paragraphs: [] })
    expect(entries[3]).toMatchObject({ kind: 'practice', category: 'Practice', appPath: '/practices/p1' })
    expect(siteJournalFrom({ wall: null, practices, switches: { journeys: false, practices: true } }).map((e) => e.kind)).toEqual(['practice'])
  })

  it('has no posts when nobody outside may read the wall', () => {
    expect(siteJournalFrom({ wall: null, practices: null, switches: on })).toEqual([])
  })

  it('titles a one-paragraph post by its opening and keeps every word as the body', () => {
    const one = splitAnnouncement('We won an award this spring. Thank you to everyone who came in.')
    expect(one.title).toBe('We won an award this spring')
    expect(one.paragraphs).toEqual(['We won an award this spring. Thank you to everyone who came in.'])
    expect(splitAnnouncement('   ')).toEqual({ title: '', paragraphs: [] })
  })

  it('links every row to its reading page on the site', () => {
    const rows = siteJournalRows(siteJournalFrom({ wall, practices, switches: on }))
    expect(rows.map((r) => r.href)).toEqual(['/journal/a-newer-note-9f8e7d6c', '/journal/slow-beauty-explained-1a2b3c4d', '/journal/journey-gentle-reset', '/journal/practice-scalp-ritual'])
    expect(rows[1]).toMatchObject({ kind: 'Journal', meta: '1 min read · August 2025', image: 'https://cdn.example.com/a.jpg' })
    expect(readSiteJournalRows({ journal: { rows } })).toEqual(rows)
    expect(readSiteJournalRows({})).toEqual([])
    expect(readSiteJournalRows({ journal: { rows: [{ title: ' ' }, null] } })).toEqual([])
  })

  it('keeps slugs to letters, digits and hyphens, and reads time at an easy pace', () => {
    expect(journalSlugPart('  Café & Crème: a note!  ')).toBe('cafe-creme-a-note')
    expect(readTime(Array.from({ length: 660 }, () => 'word').join(' '))).toBe('3 min read')
    expect(docHasLibraryRole({ content: [{ type: 'RoleLibrary', props: {} }] })).toBe(true)
    expect(docHasLibraryRole({ content: [{ type: 'RoleShop', props: {} }] })).toBe(false)
  })
})
