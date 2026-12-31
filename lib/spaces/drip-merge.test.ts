import { describe, it, expect } from 'vitest'
import { DRIP_MERGE_FIELDS, dripMergeValues, fillDripMergeFields, fillDripMergeFieldsHtml } from './drip-merge'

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
      service_name: '',
      claim_link: 'https://frequencylocal.com/events/claim/t1',
      call_link: CALL,
      plan_name: '',
      plan_link: '',
      plan_left: '',
      plan_tip: '',
    })
    expect(dripMergeValues({ callLink: CALL, context: { claim_link: 'javascript:alert(1)' } }).claim_link).toBe('')
    expect(dripMergeValues({ callLink: CALL, context: null }).event_name).toBe('')
  })

  it('reads a starter plan from context, keeping only a real plan link', () => {
    const v = dripMergeValues({
      callLink: CALL,
      context: { plan_name: 'event plan', plan_link: 'https://frequencylocal.com/tools/events#plan=%7B%7D', plan_left: 'What day?', plan_tip: 'Share it a week ahead.' },
    })
    expect([v.plan_name, v.plan_link, v.plan_left, v.plan_tip]).toEqual(['event plan', 'https://frequencylocal.com/tools/events#plan=%7B%7D', 'What day?', 'Share it a week ahead.'])
    expect(dripMergeValues({ callLink: CALL, context: { plan_link: 'javascript:x' } }).plan_link).toBe('')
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

  it('lists the fields the panel hints at', () => {
    expect(DRIP_MERGE_FIELDS).toEqual(['first_name', 'personal_line', 'event_name', 'service_name', 'claim_link', 'call_link', 'plan_name', 'plan_link', 'plan_left', 'plan_tip'])
  })
})

describe('tracked outreach links (LIVE-3040)', () => {
  it('tags the target with the sequence, step and link', async () => {
    const { dripTrackedTarget, dripLinkSourceTag } = await import('./drip-merge')
    const out = new URL(dripTrackedTarget('https://frequencylocal.com/walkthrough', { sequenceId: 'AB12-cd34-ef', stepOrder: 2, field: 'call_link' }))
    expect(out.pathname).toBe('/walkthrough')
    expect(out.searchParams.get('utm_source')).toBe('outreach')
    expect(out.searchParams.get('utm_campaign')).toBe(dripLinkSourceTag('AB12-cd34-ef'))
    expect(out.searchParams.get('utm_content')).toBe('step2-call')
  })
  it('names one short link per person, step and link', async () => {
    const { dripLinkTitle } = await import('./drip-merge')
    expect(dripLinkTitle({ enrollmentId: 'e1', stepOrder: 1, field: 'claim_link' })).toBe('Outreach e1 step 1 claim')
  })
  it('leaves an unparsable link alone', async () => {
    const { dripTrackedTarget } = await import('./drip-merge')
    expect(dripTrackedTarget('not a url', { sequenceId: 's', stepOrder: 1, field: 'claim_link' })).toBe('not a url')
  })
})

describe('fillDripMergeFieldsHtml (EMAIL-202)', () => {
  const values = dripMergeValues({ contactName: 'Ana <b>', personalLine: '', context: { event_name: 'Tea & "talk"' }, callLink: 'https://x.test' })
  it('fills known tokens, escaped', () => {
    expect(fillDripMergeFieldsHtml('<p>Hi {{first_name}}, see {{ event_name }}</p>', values)).toBe('<p>Hi Ana, see Tea &amp; &quot;talk&quot;</p>')
  })
  it('drops an empty field to nothing and leaves unknown tokens', () => {
    expect(fillDripMergeFieldsHtml('<p>{{personal_line}}</p><p>{{nope}}</p>', values)).toBe('<p></p><p>{{nope}}</p>')
  })
  it('leaves html with no tokens alone', () => {
    expect(fillDripMergeFieldsHtml('<p>plain</p>', values)).toBe('<p>plain</p>')
  })
})
