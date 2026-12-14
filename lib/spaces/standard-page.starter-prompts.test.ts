import { describe, expect, it } from 'vitest'
import { standardPageDocument, withOwnerWords, withoutStarterPrompts, isUntouchedStarterPrompt } from './standard-page'

type Doc = { rows: Array<{ id: string; cells: Array<Array<{ type: string; content?: Record<string, unknown> }>> }> }
const types = (doc: Doc) => doc.rows.flatMap((r) => r.cells.flat().map((n) => n.type))

describe('withoutStarterPrompts (SCAN-1618)', () => {
  it('leaves out every untouched sample block of a new page and keeps the data blocks', () => {
    const doc = standardPageDocument('Yoga Loft', 'yoga-loft') as Doc
    const out = withoutStarterPrompts(doc)
    expect(types(out)).not.toEqual(expect.arrayContaining(['editorial']))
    for (const t of ['cardGrid', 'zigzag', 'features', 'accentBeat']) expect(types(out)).not.toContain(t)
    for (const t of ['offerings', 'booking', 'memberships', 'faq', 'contactForm', 'contact', 'business']) expect(types(out)).toContain(t)
    expect(JSON.stringify(out)).not.toMatch(/Edit this block|worth counting|Tell the story/)
  })
  it('keeps a block the owner wrote', () => {
    const doc = withOwnerWords(standardPageDocument('Yoga Loft', 'yoga-loft'), 'Yoga Loft', 'Slow flow in Vista every morning.') as Doc
    expect(types(withoutStarterPrompts(doc))[0]).toBe('editorial')
  })
  it('keeps an edited card grid', () => {
    expect(isUntouchedStarterPrompt({ type: 'cardGrid', content: { cards: [{ text: 'Tea first.' }, { text: 'Then breath.' }, { text: 'Then rest.' }] } })).toBe(false)
  })
  it('returns a layout with nothing to drop as the same object', () => {
    const layout = { rows: [{ id: 'r', cells: [[{ type: 'faq' }]] }] }
    expect(withoutStarterPrompts(layout)).toBe(layout)
    expect(withoutStarterPrompts(null)).toBe(null)
  })
})
