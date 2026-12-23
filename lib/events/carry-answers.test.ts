import { describe, expect, it } from 'vitest'
import { carryAnswers } from './carry-answers'

const none = { what: '', when: '', where: '', details: '' }

describe('carryAnswers', () => {
  it('fills the title, place and description, and hands the time back in their words', () => {
    expect(carryAnswers({ what: 'Sunrise trail walk.\n', when: 'Tomorrow at 5am', where: 'San Elijo Lagoon', details: 'Bring a tent.' }))
      .toEqual({ initial: { title: 'Sunrise trail walk', location: 'San Elijo Lagoon', description: 'Bring a tent.' }, when: 'Tomorrow at 5am' })
  })

  it('keeps a long first line as the description and leaves the title to them', () => {
    const what = 'A slow Sunday sound bath and tea circle for beginners who have never been to one before, by the water'
    expect(carryAnswers({ ...none, what }).initial).toEqual({ description: what })
  })

  it('keeps later lines and a pasted write-up', () => {
    expect(carryAnswers({ ...none, what: 'Tea circle\nAll welcome' }, 'From the flyer').initial)
      .toEqual({ title: 'Tea circle', description: 'All welcome\n\nFrom the flyer' })
  })

  it('marks an online event as online instead of naming a place', () => {
    expect(carryAnswers({ ...none, where: 'Online' }).initial).toEqual({ attendanceMode: 'online' })
  })

  it('gives nothing for empty answers, so the form keeps its own starting values', () => {
    expect(carryAnswers(none)).toEqual({ initial: {}, when: '' })
  })
})
