import { describe, expect, it } from 'vitest'
import { mentionsMoney, parseReplyMove, replyForModel } from './creator-reply'

describe('parseReplyMove', () => {
  it('reads a clean pick in range', () => {
    expect(parseReplyMove('{"move":"pick","pick":2}', 3)).toEqual({ move: 'pick', pick: 2 })
  })

  it('reads a fenced answer', () => {
    expect(parseReplyMove('```json\n{"move":"other_time"}\n```', 3)).toEqual({ move: 'other_time' })
  })

  it('reads stop', () => {
    expect(parseReplyMove('{"move":"stop"}', 3)).toEqual({ move: 'stop' })
  })

  it('hands off a pick out of range or not a whole number', () => {
    expect(parseReplyMove('{"move":"pick","pick":4}', 3)).toEqual({ move: 'handoff' })
    expect(parseReplyMove('{"move":"pick","pick":0}', 3)).toEqual({ move: 'handoff' })
    expect(parseReplyMove('{"move":"pick","pick":1.5}', 3)).toEqual({ move: 'handoff' })
    expect(parseReplyMove('{"move":"pick","pick":"1"}', 3)).toEqual({ move: 'handoff' })
  })

  it('hands off when nothing was offered', () => {
    expect(parseReplyMove('{"move":"pick","pick":1}', 0)).toEqual({ move: 'handoff' })
  })

  it('hands off anything malformed, unknown or too long', () => {
    expect(parseReplyMove('', 3)).toEqual({ move: 'handoff' })
    expect(parseReplyMove('sure, number 2', 3)).toEqual({ move: 'handoff' })
    expect(parseReplyMove('[1,2]', 3)).toEqual({ move: 'handoff' })
    expect(parseReplyMove('{"move":"refund"}', 3)).toEqual({ move: 'handoff' })
    expect(parseReplyMove(`{"move":"stop","x":"${'a'.repeat(500)}"}`, 3)).toEqual({ move: 'handoff' })
  })
})

describe('mentionsMoney', () => {
  it('catches money words', () => {
    expect(mentionsMoney('How much does it cost?')).toBe(true)
    expect(mentionsMoney('Can I get a refund')).toBe(true)
    expect(mentionsMoney('Is it $49 a month')).toBe(true)
    expect(mentionsMoney('what plans do you have')).toBe(true)
  })

  it('leaves a plain pick alone', () => {
    expect(mentionsMoney('2 works for me, thanks!')).toBe(false)
    expect(mentionsMoney('None of those work, anything Friday?')).toBe(false)
  })
})

describe('replyForModel', () => {
  it('cuts quoted history', () => {
    const body = 'Number 2 please\n\nOn Mon, Dec 1, 2026 at 9:00 AM The Frequency team wrote:\n> Here are a few open times'
    expect(replyForModel(body)).toBe('Number 2 please')
  })

  it('cuts at the first quoted line', () => {
    expect(replyForModel('Thursday works\n> 1. Wed\n> 2. Thu')).toBe('Thursday works')
  })

  it('bounds the length', () => {
    expect(replyForModel('a'.repeat(5000)).length).toBe(2000)
  })
})
