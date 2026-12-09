import { describe, expect, it } from 'vitest'
import { standardPageDocument, withOwnerWords } from './standard-page'

describe('the standard Space page with the owner\'s own line (LIVE-3342)', () => {
  const doc = standardPageDocument('Launch Audit Studio', 'launch-audit-studio')
  it('opens with their line instead of an instruction, and leaves every other block alone', () => {
    const out = withOwnerWords(doc, 'Launch Audit Studio', '  Weekly breathwork  classes in Encinitas. ')
    const opening = out.rows[0]!.cells[0]![0]!
    expect(opening.type).toBe('editorial')
    expect(opening.content).toMatchObject({ eyebrow: 'What we offer', title: 'Welcome to *Launch Audit Studio*', body: 'Weekly breathwork classes in Encinitas.' })
    expect(JSON.stringify(opening.content)).not.toMatch(/Edit this block/)
    expect(out.rows.slice(1)).toEqual(doc.rows.slice(1))
    expect(doc.rows[0]!.cells[0]![0]!.content).toMatchObject({ title: 'This might be *you*' })
  })
  it('keeps the sample words when there is no line', () => {
    expect(withOwnerWords(doc, 'X', '')).toBe(doc)
    expect(withOwnerWords(doc, 'X', null)).toBe(doc)
  })
  it('closes with Contact, which always answers, not a Book page a new Space cannot fill yet', () => {
    const beat = doc.rows.find((r) => r.cells[0]![0]!.type === 'accentBeat')!.cells[0]![0]!
    expect(beat.content).toMatchObject({ buttonLabel: 'Get in touch', buttonUrl: '/spaces/launch-audit-studio/contact' })
  })
})
