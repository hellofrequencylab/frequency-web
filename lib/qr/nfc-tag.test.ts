import { describe, expect, it } from 'vitest'
import { nfcTagMessage, readTagUrl, tagMatches } from './nfc-tag'

const enc = (s: string) => new DataView(new TextEncoder().encode(s).buffer as ArrayBuffer)
const LINK = 'https://frequencylocal.com/n/abc?s=v1.x.y'

describe('nfc-tag', () => {
  it('builds a single url record with the link unchanged', () => {
    expect(nfcTagMessage(LINK)).toEqual({ records: [{ recordType: 'url', data: LINK }] })
  })
  it('reads the url back from a tag', () => {
    expect(readTagUrl([{ recordType: 'url', data: enc(LINK) }])).toBe(LINK)
  })
  it('matches only when the link is the single record', () => {
    expect(tagMatches([{ recordType: 'url', data: enc(LINK) }], LINK)).toBe(true)
    expect(tagMatches([{ recordType: 'url', data: enc(LINK + '&m=nfc') }], LINK)).toBe(false)
    expect(tagMatches([{ recordType: 'url', data: enc(LINK) }, { recordType: 'text' }], LINK)).toBe(false)
    expect(tagMatches([], LINK)).toBe(false)
  })
  it('supports one record type: a URL record. Anything else on the tag is not the link', () => {
    // Device Studio: the browser writer puts exactly one NDEF URL record on a tag. A text record that
    // spells the link, a contact card (vCard) record, an empty record and a blank tag are all "not it",
    // so read-back never confirms a tag a phone would not open as this link.
    expect(nfcTagMessage(LINK).records.map((r) => r.recordType)).toEqual(['url'])
    expect(readTagUrl([{ recordType: 'text', data: enc(LINK) }])).toBeNull()
    expect(tagMatches([{ recordType: 'text', data: enc(LINK) }], LINK)).toBe(false)
    expect(tagMatches([{ recordType: 'mime', data: enc('BEGIN:VCARD\nURL:' + LINK + '\nEND:VCARD') }], LINK)).toBe(false)
    expect(tagMatches([{ recordType: 'url', data: null }], LINK)).toBe(false)
    expect(tagMatches([{ recordType: 'empty' }], LINK)).toBe(false)
    expect(tagMatches([{ recordType: 'url', data: enc(LINK) }, { recordType: 'url', data: enc(LINK) }], LINK)).toBe(false)
  })
})
