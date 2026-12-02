import { describe, expect, it } from 'vitest'
import { creatorCallTodoTitle, movesForward, pickCreatorStage, reachOutDueAt, reachOutTodoTitle, outcomeTodoTitle, nextMorningPacific, isCallBookedStage } from './creator-deal-core'

const renamed = [
  { id: 'lead', name: 'Lead', kind: 'open', sort_order: 1 },
  { id: 'contacted', name: 'Contacted', kind: 'open', sort_order: 2 },
  { id: 'booked', name: 'Call booked', kind: 'open', sort_order: 3 },
  { id: 'held', name: 'Call held', kind: 'open', sort_order: 4 },
  { id: 'won', name: 'Won', kind: 'won', sort_order: 5 },
  { id: 'lost', name: 'Lost', kind: 'lost', sort_order: 6 },
]

describe('pickCreatorStage', () => {
  it('finds the renamed stages by name', () => {
    expect(pickCreatorStage(renamed, 'booked')?.id).toBe('booked')
    expect(pickCreatorStage(renamed, 'held')?.id).toBe('held')
    expect(pickCreatorStage(renamed, 'contacted')?.id).toBe('contacted')
  })
  it('falls back to the older names, then to the default position', () => {
    const old = renamed.map((s) => (s.id === 'booked' ? { ...s, name: 'Qualified' } : s.id === 'held' ? { ...s, name: 'Proposal' } : s))
    expect(pickCreatorStage(old, 'booked')?.id).toBe('booked')
    expect(pickCreatorStage(old, 'held')?.id).toBe('held')
    const custom = renamed.map((s) => (s.id === 'booked' ? { ...s, name: 'Intro set' } : s))
    expect(pickCreatorStage(custom, 'booked')?.id).toBe('booked')
  })
  it('never picks a won or lost stage', () => {
    expect(pickCreatorStage([{ id: 'w', name: 'Call booked', kind: 'won', sort_order: 3 }], 'booked')).toBeNull()
  })
})

describe('movesForward', () => {
  const booked = renamed[2]
  it('moves a lead or a contacted deal on to Call booked', () => {
    expect(movesForward(renamed, 'lead', booked)).toBe(true)
    expect(movesForward(renamed, 'contacted', booked)).toBe(true)
    expect(movesForward(renamed, null, booked)).toBe(true)
  })
  it('never drags a deal back, and leaves a closed deal alone', () => {
    expect(movesForward(renamed, 'held', booked)).toBe(false)
    expect(movesForward(renamed, 'booked', booked)).toBe(false)
    expect(movesForward(renamed, 'won', booked)).toBe(false)
  })
})

describe('creatorCallTodoTitle', () => {
  it('names the creator, else their email', () => {
    expect(creatorCallTodoTitle('Maya', 'm@x.co')).toBe('Creator call with Maya')
    expect(creatorCallTodoTitle('  ', 'm@x.co')).toBe('Creator call with m@x.co')
  })
})

describe('the claim reach-out to-do', () => {
  it('names the creator and their event', () => {
    expect(reachOutTodoTitle('Maya', 'm@x.co', 'Sunset Sound Bath')).toBe('Reach out to Maya (claimed Sunset Sound Bath)')
    expect(reachOutTodoTitle(null, 'm@x.co', 'their event')).toBe('Reach out to m@x.co (claimed their event)')
  })
  it('is due one hour after the claim', () => {
    expect(reachOutDueAt(new Date('2026-12-02T01:00:00.000Z'))).toBe('2026-12-02T02:00:00.000Z')
  })
})

describe('the call outcome', () => {
  it('leaves an offer to-do when held, a rebook to-do on a no-show', () => {
    expect(outcomeTodoTitle('held', 'Maya')).toBe('Send Maya the Founding Year link')
    expect(outcomeTodoTitle('no_show', 'Maya')).toBe('Rebook Maya')
  })
  it('rebooks at 9 AM Pacific the next day, in winter and in summer', () => {
    expect(nextMorningPacific(new Date('2026-12-02T23:30:00.000Z'))).toBe('2026-12-03T17:00:00.000Z')
    // 6:30 PM Pacific on Dec 2 is already Dec 3 in UTC; tomorrow is still Dec 3 Pacific.
    expect(nextMorningPacific(new Date('2026-12-03T02:30:00.000Z'))).toBe('2026-12-03T17:00:00.000Z')
    expect(nextMorningPacific(new Date('2026-07-01T20:00:00.000Z'))).toBe('2026-07-02T16:00:00.000Z')
  })
  it('knows the Call booked stage by either name', () => {
    expect(isCallBookedStage('Call booked')).toBe(true)
    expect(isCallBookedStage('Qualified')).toBe(true)
    expect(isCallBookedStage('Call held')).toBe(false)
    expect(isCallBookedStage(null)).toBe(false)
  })
})
