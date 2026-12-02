import { describe, it, expect } from 'vitest'
import { DRIP_MERGE_FIELDS, dripMergeValues, fillDripMergeFields } from './drip-merge'

const CALL = 'https://frequencylocal.com/spaces/frequency/book?service=abc'

describe('dripMergeValues', () => {
  it('takes the first name from context, then the contact, then falls back to "there"', () => {
    expect(dripMergeValues({ callLink: CALL, context: { first_name: 'Sam' }, contactName: 'Alex Lee' }).first_name).toBe('Sam')
    expect(dripMergeValues({ callLink: CALL, context: { name: 'Jo Park' } }).first_name).toBe('Jo')
    expect(dripMergeValues({ callLink: CALL, contactName: '  Alex   Lee ' }).first_name).toBe('Alex')
    expect(dripMergeValues({ callLink: CALL, contactName: 'alex@x.test' }).first_name).toBe('there')
    expect(dripMergeValues({ callLink: CALL }).first_name).toBe('there')
  })

  it('reads the event and claim link from context, and keeps only a real link', () => {
    const v = dripMergeValues({
      callLink: CALL,
      personalLine: ' Loved the poster. ',
      context: { event_name: 'Full Moon Sound Bath', claim_link: 'https://frequencylocal.com/events/claim/t1' },
    })
    expect(v).toEqual({
      first_name: 'there',
      personal_line: 'Loved the poster.',
      event_name: 'Full Moon Sound Bath',
      claim_link: 'https://frequencylocal.com/events/claim/t1',
      call_link: CALL,
    })
    expect(dripMergeValues({ callLink: CALL, context: { claim_link: 'javascript:alert(1)' } }).claim_link).toBe('')
    expect(dripMergeValues({ callLink: CALL, context: null }).event_name).toBe('')
  })
})

describe('fillDripMergeFields', () => {
  const full = dripMergeValues({
    callLink: CALL,
    contactName: 'Sam Rivera',
    personalLine: 'Loved the poster.',
    context: { event_name: 'Sound Bath', claim_link: 'https://f.test/claim/1' },
  })
  const bare = dripMergeValues({ callLink: CALL })

  it('fills every field in a body', () => {
    const body = 'Hi {{first_name}},\n{{personal_line}}\nI posted {{ event_name }}. Claim it: {{claim_link}}\nBook: {{call_link}}'
    expect(fillDripMergeFields(body, full)).toBe(
      `Hi Sam,\nLoved the poster.\nI posted Sound Bath. Claim it: https://f.test/claim/1\nBook: ${CALL}`,
    )
  })

  it('drops the whole line of an empty field and closes the gap', () => {
    const body = 'Hi {{first_name}},\n\n{{personal_line}}\n\nI posted {{event_name}}: {{claim_link}}\n\nBook: {{call_link}}'
    expect(fillDripMergeFields(body, bare)).toBe(`Hi there,\n\nBook: ${CALL}`)
  })

  it('fills the personal line, or drops its line when there is none', () => {
    const line = dripMergeValues({ callLink: CALL, personalLine: 'Loved the poster.' })
    expect(fillDripMergeFields('Hi,\n{{personal_line}}\nBye', line)).toBe('Hi,\nLoved the poster.\nBye')
    expect(fillDripMergeFields('Hi,\n\n{{personal_line}}\n\nBye', bare)).toBe('Hi,\n\nBye')
    expect(fillDripMergeFields('No token', line)).toBe('No token')
  })

  it('leaves an unknown token alone so a typo shows in a test send', () => {
    expect(fillDripMergeFields('Hi {{frist_name}}', full)).toBe('Hi {{frist_name}}')
  })

  it('in a subject, replaces an empty field with nothing instead of dropping the line', () => {
    expect(fillDripMergeFields('{{first_name}}, about {{event_name}}', full, { inline: true })).toBe('Sam, about Sound Bath')
    expect(fillDripMergeFields('Quick note about {{event_name}}', bare, { inline: true })).toBe('Quick note about')
  })

  it('lists the five fields the panel hints at', () => {
    expect(DRIP_MERGE_FIELDS).toEqual(['first_name', 'personal_line', 'event_name', 'claim_link', 'call_link'])
  })
})
