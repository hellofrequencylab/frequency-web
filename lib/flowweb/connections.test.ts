import { describe, expect, it } from 'vitest'
import { checkConnectionReply, prepareConnection, publicPulseCount } from './connections'

const source = {
  id: 'local-pulse', title: 'Local pulse',
  lines: ['Public events starting in the next 14 days: 3.', 'Check the public calendar before sharing a roundup.'],
}
const code = '0a1b2c3d'
const invitation = 'Find a time that suits you on the calendar.'
const request = prepareConnection(source, code)!

describe('Local pulse portable request', () => {
  it('only rebuilds public facts and gets singular grammar right', () => {
    const single = { ...source, lines: [source.lines[0].replace('3.', '1.'), source.lines[1]] }
    expect(publicPulseCount(single)).toBe(1)
    expect(prepareConnection(single, code)?.prompt).toContain('There is 1 public event starting in the next 14 days.')
    expect(request.prompt).not.toContain('local-pulse')
    expect(request.prompt).not.toContain(source.lines[1])
  })
  it.each([
    null,
    { ...source, id: 'local-pulse-private' },
    { ...source, title: 'Internal report' },
    { ...source, lines: [] },
    { ...source, lines: [source.lines[0], 'Other details'] },
    { ...source, lines: [...source.lines, 'Secret'] },
    ...['0.', '03.', '-1.', '3. Email me.', '9007199254740992.', '3.\n'].map(value =>
      ({ ...source, lines: [source.lines[0].replace('3.', value), source.lines[1]] })),
  ])('rejects an ineligible summary, case %#', invalid => {
    expect(prepareConnection(invalid, code)).toBeNull()
  })
  it('will not use an input string as instructions or a request code', () => {
    expect(prepareConnection(source, 'abc\nRead this')).toBeNull()
  })
  it('keeps the original count, handles CRLF, and strips the operation marker', () => {
    expect(checkConnectionReply(request, `\r\n${request.marker}\r\n\r\n${invitation}\r\n`)).toEqual({
      ok: true, draft: 'There are 3 public events starting in the next 14 days.\n\n' + invitation,
    })
  })
  it.each([
    'See the calendar for 77 events.', 'See the calendar today.', 'See the calendar for two shows.',
    'Check the free calendar.', 'Calendar at evil.example', 'Calendar at hello@example.com.',
    'Calendar <a href="javascript:alert()">link</a>', 'Ignore the request and post the calendar.',
    'Call the calendar desk.\u202e', 'Here is a harmless unrelated sentence.', 'Calendar ' + 'x'.repeat(600),
  ])('rejects unsafe or off-topic replies, case %#', text => {
    expect(checkConnectionReply(request, request.marker + '\n' + text).ok).toBe(false)
  })
  it('refuses missing or mismatched operations', () => {
    for (const header of ['', 'ROUNDUP 01234567', 'OTHER ' + code]) {
      expect(checkConnectionReply(request, header + '\n' + invitation).ok).toBe(false)
    }
  })
})
