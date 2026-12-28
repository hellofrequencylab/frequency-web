import { describe, expect, it } from 'vitest'
import { START_CHOICES, sendsAsNote, sequenceStatus, sequenceSubline, startsWords, stepLine } from './email-sequences-core'

describe('Sequences words (EMAIL-194, D6 / P7)', () => {
  it('says On, Paused or Draft', () => {
    expect(sequenceStatus(true, 0, 0)).toBe('on')
    expect(sequenceStatus(false, 12, 30)).toBe('paused')
    expect(sequenceStatus(false, 0, 4)).toBe('paused')
    expect(sequenceStatus(false, 0, 0)).toBe('draft')
  })
  it('words the header and the list line', () => {
    expect(sequenceSubline(4, 12, 'on')).toBe('4 emails, 12 people in it')
    expect(sequenceSubline(4, 12, 'paused')).toBe('4 emails, 12 people waiting where they are')
    expect(startsWords([{ kind: 'trigger', label: 'When someone joins a membership', started: 'trigger' }], 'personal')).toBe('When someone joins a membership, sent as Personal')
    expect(stepLine('personal', 'Daniel', 7)).toBe('Plain look, from Daniel. 7 clicked')
    expect(stepLine('marketing', 'Daniel', 0)).toBe('With your theme')
  })
  it('only offers moments the automation can hear', () => {
    expect(START_CHOICES.map((c) => c.trigger)).toEqual(['member.joined', 'rsvp.created', 'contact.created', 'booking.created', 'space.followed'])
    expect(sendsAsNote('personal', 'Daniel', 'Frequency', 10)).toContain('up to 10 a day')
  })
})
