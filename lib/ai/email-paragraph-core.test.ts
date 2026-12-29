import { describe, expect, it } from 'vitest'
import { normalizeParagraphAsk, normalizeTone, paragraphPrompt, parseParagraph } from '@/lib/ai/email-paragraph-core'

// EMAIL-187 (D3 Vera tab): one suggested paragraph, checked before it is shown.
describe('EMAIL-187 Vera paragraph', () => {
  it('bounds the ask and the tone', () => {
    expect(normalizeParagraphAsk('  ')).toBeNull()
    expect(normalizeParagraphAsk('Add a line about bringing a friend')).toBe('Add a line about bringing a friend')
    expect(normalizeTone('warmer')).toBe('warmer')
    expect(normalizeTone('louder')).toBeNull()
    expect(normalizeTone('spelling')).toBe('spelling')
    expect(normalizeTone('voice')).toBe('voice')
  })
  it('puts the rewrite in the prompt only with a tone', () => {
    const p = paragraphPrompt({ spaceName: 'Frequency', ask: 'invite', subject: 'Sunday', current: 'Hi', previous: 'Come sit with us.', tone: 'shorter' })
    expect(p).toContain('Rewrite this paragraph to be shorter')
    expect(paragraphPrompt({ spaceName: 'F', ask: 'invite', subject: '', current: '', previous: 'x' })).not.toContain('Rewrite')
  })
  it('refuses dashes, placeholders and empty answers', () => {
    expect(parseParagraph('"Bring a friend; there is room at the table for everyone."')).toBe('Bring a friend; there is room at the table for everyone.')
    expect(parseParagraph('Bring a friend \u2014 there is room.')).toBeNull()
    expect(parseParagraph('Hi {{first_name}}, bring a friend along.')).toBeNull()
    expect(parseParagraph('ok')).toBeNull()
  })
})
