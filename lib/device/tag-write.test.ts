import { describe, expect, it } from 'vitest'
import { cardAfterWrite, checkWritten } from './tag-write'

// Device Studio: a tag is "written" only when the board's read-back is the link that was sent. These are
// the rules alone, with invented replies. No board, reader or tag is involved.

const CARD = 'https://frequencylocal.com/c/abcdefghijklmnopqrstuv'
const DOOR = 'https://frequencylocal.com/n/4b3f1c2e-8d7a-4c1b-9e2f-1a2b3c4d5e6f?s=v1.sig&m=nfc'

describe('checkWritten', () => {
  it('verifies an exact read-back, with or without the scheme', () => {
    expect(checkWritten(CARD, { uri: CARD })).toBe('verified')
    expect(checkWritten(DOOR, { uri: DOOR.replace('https://', '') })).toBe('verified')
  })

  it('calls any other read-back a mismatch', () => {
    expect(checkWritten(CARD, { uri: 'https://frequencylocal.com/c/zzzzzzzzzzzzzzzzzzzzzz' })).toBe('mismatch')
    // The old link still on a reused tag, a truncated write, a lost marker, another host.
    expect(checkWritten(DOOR, { uri: DOOR.replace('&m=nfc', '') })).toBe('mismatch')
    expect(checkWritten(DOOR, { uri: DOOR.slice(0, 60) })).toBe('mismatch')
    expect(checkWritten(CARD, { uri: CARD.replace('frequencylocal.com', 'example.test') })).toBe('mismatch')
    expect(checkWritten(CARD, { uri: CARD.toUpperCase() })).toBe('mismatch')
  })

  it('does not confirm a write the board did not read back', () => {
    expect(checkWritten(CARD, {})).toBe('unverified')
    expect(checkWritten(CARD, { uri: '  ' })).toBe('unverified')
    // The board's note of the request is not a read-back, even when it agrees.
    expect(checkWritten(CARD, { written: 'frequencylocal.com/c/abcdefghijklmnopqrstuv' })).toBe('unverified')
    expect(checkWritten(DOOR, { written: 'frequencylocal.com/n/4b3f1c2e-8d7a-4c1b-9e2f-1a2b3c4d5e6f' })).toBe('unverified')
  })

  it('still catches a board that notes a different link', () => {
    expect(checkWritten(CARD, { written: 'frequencylocal.com/c/zzzzzzzzzzzzzzzzzzzzzz' })).toBe('mismatch')
  })

  it('trusts the read-back over the note', () => {
    expect(checkWritten(CARD, { uri: 'https://example.test/old', written: 'frequencylocal.com/c/abcdefghijklmnopqrstuv' })).toBe('mismatch')
  })
})

describe('cardAfterWrite', () => {
  it('binds a verified card, and one the board gave no read-back for', () => {
    expect(cardAfterWrite({ end: 'answered', check: 'verified' }, false)).toBe('bind')
    expect(cardAfterWrite({ end: 'answered', check: 'unverified' }, false)).toBe('bind')
    expect(cardAfterWrite({ end: 'answered', check: 'verified' }, true)).toBe('bind')
  })

  it('never binds a chip whose read-back is another link', () => {
    expect(cardAfterWrite({ end: 'answered', check: 'mismatch' }, false)).toBe('keep')
    expect(cardAfterWrite({ end: 'answered', check: 'mismatch' }, true)).toBe('keep')
  })

  it('discards the mint after a certain failure on a first attempt', () => {
    expect(cardAfterWrite({ end: 'failed' }, false)).toBe('discard')
  })

  it('keeps the mint when the cable was pulled mid-write', () => {
    expect(cardAfterWrite({ end: 'unknown' }, false)).toBe('keep')
  })

  it('keeps the mint when a retry fails for certain after an interrupted first attempt', () => {
    // The first attempt may have reached a chip. A later "no card in time" says nothing about that chip.
    expect(cardAfterWrite({ end: 'failed' }, true)).toBe('keep')
  })
})
