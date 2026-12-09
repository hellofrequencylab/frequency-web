import { describe, expect, it } from 'vitest'
import { standardPageDocument, withHostName } from './standard-page'

describe('the standard Space page introduces its host (LIVE-3347)', () => {
  const doc = standardPageDocument('Saltwater', 'saltwater')
  it('names the host on the story block and leaves its words and every other block alone', () => {
    const out = withHostName(doc, '  Ana   Ruiz ')
    const at = doc.rows.findIndex((r) => r.cells.some((c) => c.some((n) => n.type === 'zigzag')))
    const story = out.rows[at]!.cells.flat().find((n) => n.type === 'zigzag')!
    const before = doc.rows[at]!.cells.flat().find((n) => n.type === 'zigzag')!
    expect(story.content).toMatchObject({ ...before.content, eyebrow: 'Meet Ana Ruiz' })
    expect(out.rows.filter((_, i) => i !== at)).toEqual(doc.rows.filter((_, i) => i !== at))
    expect(before.content).toMatchObject({ eyebrow: 'Our story' })
  })
  it('keeps the page as it is when there is no name', () => {
    expect(withHostName(doc, '')).toBe(doc)
    expect(withHostName(doc, null)).toBe(doc)
  })
})
