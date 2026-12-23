import { afterEach, describe, expect, it, vi } from 'vitest'
import { askConfirm, askText, confirmRequest, hasAskHost, registerAskHost, splitQuestion } from './ask'

afterEach(() => vi.unstubAllGlobals())

describe('how a question is laid out', () => {
  it('puts the question on top and what it means under it', () => {
    expect(splitQuestion('Delete this code? Its history goes too.')).toEqual({ title: 'Delete this code?', body: 'Its history goes too.' })
  })
  it('lifts a question that comes last', () => {
    expect(splitQuestion('Nobody can see your changes yet. Close anyway?')).toEqual({ title: 'Close anyway?', body: 'Nobody can see your changes yet.' })
  })
  it('keeps a question mark inside a quoted name with the name', () => {
    expect(splitQuestion('Remove "What size?"? Answers go too.').title).toBe('Remove "What size?"?')
  })
  it('names the button after the verb and never says OK', () => {
    expect(confirmRequest('Delete this code?')).toMatchObject({ yes: 'Delete', no: 'Cancel', danger: true })
    expect(confirmRequest('Cancel this request?')).toMatchObject({ yes: 'Yes, cancel', no: 'Keep it', danger: true })
    expect(confirmRequest('Is that right?')).toMatchObject({ yes: 'Continue', danger: false })
  })
})

describe('who answers', () => {
  it('falls back to the browser when no dialog is mounted', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('window', { confirm, prompt: () => null })
    expect(hasAskHost()).toBe(false)
    expect(await askConfirm('Delete?')).toBe(false)
    expect(confirm).toHaveBeenCalledWith('Delete?')
  })
  it('treats anything but a plain yes as a no, and tells an empty answer from no answer', async () => {
    let answer: boolean | string | null = null
    const off = registerAskHost(async () => answer)
    expect(await askConfirm('Delete?')).toBe(false)
    expect(await askText('Name?')).toBeNull()
    answer = ''
    expect(await askConfirm('Delete?')).toBe(false)
    expect(await askText('Name?')).toBe('')
    off()
    expect(hasAskHost()).toBe(false)
  })
})
