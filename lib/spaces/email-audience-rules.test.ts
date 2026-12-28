import { describe, expect, it } from 'vitest'
import { filterToRules, kindsLeft, optionsFor, ruleChoices, rulesToFilter } from '@/lib/spaces/email-audience-rules'

// EMAIL-186 (D7b): the New audience rules turn into the one filter a send resolves.
const choices = ruleChoices(
  [
    { key: 'members', label: 'Members' },
    { key: 'tier:t1', label: 'Gold' },
    { key: 'circle:c1', label: 'Tuesday Circle' },
    { key: 'event:e1', label: 'Full moon night' },
  ],
  ['Course leads'],
)

describe('EMAIL-186 audience rules', () => {
  it('splits member lists into events, Circles and memberships', () => {
    expect(optionsFor('event', choices)).toEqual([{ value: 'event:e1', label: 'Full moon night' }])
    expect(optionsFor('circle', choices)).toEqual([{ value: 'circle:c1', label: 'Tuesday Circle' }])
    expect(optionsFor('membership', choices).map((o) => o.label)).toEqual(['All members', 'Gold'])
    expect(optionsFor('tag', choices)).toEqual([{ value: 'Course leads', label: 'Course leads' }])
  })

  it('builds one member list and one tag', () => {
    expect(rulesToFilter([{ kind: 'event', value: 'event:e1' }, { kind: 'tag', value: 'Course leads' }])).toEqual({ tag: 'Course leads', memberSegment: 'event:e1' })
    expect(rulesToFilter([{ kind: 'event', value: '' }])).toBeNull()
  })

  it('offers one list rule and one tag rule', () => {
    expect(kindsLeft([], choices)).toEqual(['event', 'circle', 'membership', 'tag'])
    expect(kindsLeft([{ kind: 'circle', value: 'circle:c1' }], choices)).toEqual(['tag'])
    expect(kindsLeft([{ kind: 'circle', value: '' }, { kind: 'tag', value: '' }], choices)).toEqual([])
  })

  it('opens a saved audience with its rules', () => {
    expect(filterToRules({ tag: 'Course leads', memberSegment: 'tier:t1' })).toEqual([
      { kind: 'membership', value: 'tier:t1' },
      { kind: 'tag', value: 'Course leads' },
    ])
  })
})
