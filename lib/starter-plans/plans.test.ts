import { describe, expect, it } from 'vitest'
import { builderDraft, circleBrief, cleanAnswers, isStarterApp, planText, progress, STARTER_APPS } from './plans'
import { buildStarterPlanEmail } from './email'
import { answersFromHash, planHref } from './link'

describe('starter plans', () => {
  it('covers the six first apps', () => {
    expect([...STARTER_APPS].sort()).toEqual(['book', 'circles', 'drive', 'events', 'spot', 'web'])
    expect(isStarterApp('circles')).toBe(true)
    expect(isStarterApp('maps')).toBe(false)
    expect(isStarterApp('__proto__')).toBe(false)
  })

  it('keeps only known keys in their shape', () => {
    const a = cleanAnswers('events', {
      title: '  Sunrise   walk ',
      date: '2027-01-09',
      time: '25:00',
      capacity: '20',
      evil: 'x',
    })
    expect(a).toEqual({ title: 'Sunrise walk', date: '2027-01-09', capacity: '20' })
    expect(cleanAnswers('circles', { access: 'Anyone at all', day: 'Tuesday' })).toEqual({ day: 'Tuesday' })
    expect(cleanAnswers('circles', { invites: 'Ana\nBo\nCy\nDee' }).invites).toBe('Ana\nBo\nCy')
    expect(cleanAnswers('events', null)).toEqual({})
  })

  it('counts progress and lists what is still to decide', () => {
    const a = cleanAnswers('circles', { name: 'Book club', time: '19:00', day: 'Tuesday' })
    expect(progress('circles', a)).toEqual({ done: 3, total: 9 })
    const text = planText('circles', a)
    expect(text).toContain('7:00 PM')
    expect(text).toContain('Still to decide')
  })

  it('fills the builder draft without blanks', () => {
    expect(builderDraft('events', { title: 'Walk', capacity: 'about 20' })).toEqual({ feature: 'event', draft: { title: 'Walk', capacity: '20' } })
    expect(builderDraft('spot', { name: 'Jo', links: 'https://a.co\nhttps://b.co' })).toEqual({ feature: 'spotlight', draft: { name: 'Jo', link: 'https://a.co' } })
    expect(builderDraft('book', { business: 'X' })).toBeNull()
  })

  it('turns a first meeting plan into the Circle brief', () => {
    const b = circleBrief(cleanAnswers('circles', { name: 'Book club', topic: 'One book a month', day: 'Tuesday', time: '19:00', place: 'The library' }))
    expect(b.topic).toBe('Book club: One book a month')
    expect(b.cadence).toBe('Every Tuesday at 7:00 PM at The library')
  })

  it('round-trips the answers through the email link fragment', () => {
    const answers = { title: 'Walk & talk', place: 'Beach #2' }
    const href = planHref('/tools/events', answers, 'https://frequencylocal.com')
    expect(href.startsWith('https://frequencylocal.com/tools/events#plan=')).toBe(true)
    expect(answersFromHash(new URL(href).hash)).toEqual(answers)
    expect(answersFromHash('#nothing')).toBeNull()
    expect(answersFromHash('#plan=%7Bbad')).toBeNull()
  })

  it('emails the plan with one Keep building button and escapes answers', () => {
    const mail = buildStarterPlanEmail({
      to: 'a@b.co',
      app: 'events',
      answers: { title: '<b>Walk</b>' },
      pagePath: '/tools/events',
      appName: 'Events',
    })
    expect(mail.subject).toBe('Your event plan for Events')
    expect(mail.html).toContain('&lt;b&gt;Walk&lt;/b&gt;')
    expect(mail.html).toContain('Keep building your event')
    expect(mail.text).toContain('Still to decide')
  })
})
