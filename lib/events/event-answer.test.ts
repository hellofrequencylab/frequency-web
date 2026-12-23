import { describe, expect, it } from 'vitest'
import { answerFromRow, notSeatedLine, saidYes } from './event-answer'

describe('answerFromRow', () => {
  it('reads a request as a request, whatever status it is stored under', () => {
    expect(answerFromRow({ status: 'going', approval_status: 'pending' })).toBe('asked')
    expect(answerFromRow({ status: 'waitlist', approval_status: 'pending' })).toBe('asked')
  })
  it('keeps a seat, a waitlist place and a plain answer apart', () => {
    expect(answerFromRow({ status: 'going', approval_status: 'none' })).toBe('going')
    expect(answerFromRow({ status: 'going', approval_status: 'approved' })).toBe('going')
    expect(answerFromRow({ status: 'waitlist', approval_status: 'none' })).toBe('waitlist')
    expect(answerFromRow({ status: 'maybe' })).toBe('maybe')
    expect(answerFromRow({ status: 'not_going' })).toBe('not_going')
    expect(answerFromRow(null)).toBeNull()
  })
  it('only a yes without a seat has something to explain', () => {
    expect(notSeatedLine('going')).toBeNull()
    expect(notSeatedLine('waitlist')).toMatch(/waitlist/)
    expect(notSeatedLine('asked')).toMatch(/host says yes/)
    expect((['going', 'waitlist', 'asked', 'maybe', 'not_going'] as const).filter(saidYes)).toEqual(['going', 'waitlist', 'asked'])
  })
})
