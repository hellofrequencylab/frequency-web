import { describe, expect, it } from 'vitest'
import { parseTellNote, tellNotePrompt } from '@/lib/ai/tell-people-note-core'

// EMAIL-149: Vera writes the Tell your people note; anything off is dropped and the plain note stays.
describe('EMAIL-149 Vera tell-people note', () => {
  const url = 'https://x.test/e'
  it('keeps a clean note and adds the link when missing', () => {
    const n = parseTellNote('{"subject":"Sunday circle is on","body":"We are gathering Sunday.\\n\\nCome sit with us."}', url)
    expect(n?.subject).toBe('Sunday circle is on')
    expect(n?.body.endsWith(url)).toBe(true)
  })
  it('drops a note with a dash, a placeholder or no JSON', () => {
    expect(parseTellNote('{"subject":"Hi \u2014 there","body":"x"}', url)).toBeNull()
    expect(parseTellNote('{"subject":"Hi","body":"Dear {{first_name}}"}', url)).toBeNull()
    expect(parseTellNote('Sure! Here it is.', url)).toBeNull()
  })
  it('bounds the facts', () => {
    const p = tellNotePrompt({ kind: 'event', spaceName: 'Cedar', title: 'Sit', when: 'Sun', place: null, about: 'a'.repeat(2000), url })
    expect(p.length).toBeLessThan(900)
    expect(p).toContain('Link: https://x.test/e')
  })
})
