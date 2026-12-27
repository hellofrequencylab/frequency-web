import { describe, expect, it } from 'vitest'
import { APPROVAL_UNDO_MS, APPROVAL_WAIT_MS, approvalGate, normalizeApprovalMode, withAnswerUndone, withApprovalHold, withLetGo, countLetGo, withoutApproval } from './drip-approval'

// EMAIL-132: Ask me first. The gate the drip runner asks before each email of a sequence.

const NOW = Date.parse('2027-01-10T12:00:00Z')

describe('approvalGate', () => {
  it('sends on schedule when the sequence does not ask', () => {
    expect(approvalGate('auto', { approval_hold: { step: 1, at: '2027-01-01T00:00:00Z' } }, 1, NOW)).toEqual({ kind: 'send' })
  })

  it('holds a step nobody has answered, the first time freshly', () => {
    expect(approvalGate('ask', {}, 2, NOW)).toEqual({ kind: 'hold', since: new Date(NOW).toISOString(), fresh: true })
  })

  it('keeps holding from the first hold time', () => {
    const at = new Date(NOW - 3_600_000).toISOString()
    expect(approvalGate('ask', { approval_hold: { step: 2, at } }, 2, NOW)).toEqual({ kind: 'hold', since: at, fresh: false })
  })

  it('lets an unanswered step pass by after 48 hours', () => {
    const at = new Date(NOW - APPROVAL_WAIT_MS).toISOString()
    expect(approvalGate('ask', { approval_hold: { step: 2, at } }, 2, NOW)).toEqual({ kind: 'expire' })
  })

  it('sends the step the owner approved, and only that step', () => {
    expect(approvalGate('ask', { approved_step: 2 }, 2, NOW)).toEqual({ kind: 'send' })
    expect(approvalGate('ask', { approved_step: 2 }, 3, NOW).kind).toBe('hold')
  })

  it('passes by the step the owner skipped', () => {
    expect(approvalGate('ask', { skipped_step: 1 }, 1, NOW)).toEqual({ kind: 'skip' })
  })

  it('treats an old hold for another step as a fresh hold', () => {
    expect(approvalGate('ask', { approval_hold: { step: 1, at: '2026-01-01T00:00:00Z' } }, 2, NOW)).toMatchObject({ kind: 'hold', fresh: true })
  })
})

describe('approval context helpers', () => {
  it('records a hold without losing other facts', () => {
    expect(withApprovalHold({ event_name: 'Sunday' }, 2, 'x')).toEqual({ event_name: 'Sunday', approval_hold: { step: 2, at: 'x' } })
  })

  it('clears the hold and any answer once the step is done', () => {
    expect(withoutApproval({ event_name: 'Sunday', approval_hold: {}, approved_step: 2, skipped_step: 1 })).toEqual({ event_name: 'Sunday' })
  })

  it('reads only ask as ask', () => {
    expect(normalizeApprovalMode('ask')).toBe('ask')
    expect(normalizeApprovalMode('ASK')).toBe('auto')
    expect(normalizeApprovalMode(null)).toBe('auto')
  })
})

describe('withAnswerUndone (EMAIL-142)', () => {
  it('puts a Send back on hold from when it was first held', () => {
    const ctx = { approved_step: 2, answered: 'yes', held_at: '2027-01-10T10:00:00.000Z', keep: 1 }
    expect(withAnswerUndone(ctx, Date.parse('2027-01-10T12:00:00Z'))).toEqual({
      keep: 1,
      approval_hold: { step: 2, at: '2027-01-10T10:00:00.000Z' },
    })
  })
  it('puts a Skip back too, and the gate holds it again', () => {
    const now = Date.parse('2027-01-10T12:00:00Z')
    const back = withAnswerUndone({ skipped_step: 1, answered: 'skip' }, now)
    expect(approvalGate('ask', back, 1, now)).toEqual({ kind: 'hold', since: new Date(now).toISOString(), fresh: false })
  })
  it('has nothing to take back without an answer', () => {
    expect(withAnswerUndone({ approval_hold: { step: 1, at: 'x' } }, 0)).toBeNull()
  })
  it('gives at least the 10 seconds the screen counts', () => {
    expect(APPROVAL_UNDO_MS).toBeGreaterThanOrEqual(10_000)
  })
})

describe('let go (EMAIL-143)', () => {
  it('marks what was let go and clears the hold', () => {
    const ctx = withLetGo({ approval_hold: { step: 1, at: 'x' }, keep: 1 }, 1, '2027-01-10T12:00:00.000Z')
    expect(ctx).toEqual({ keep: 1, let_go: { step: 1, at: '2027-01-10T12:00:00.000Z' } })
  })
  it('counts only the last week', () => {
    const since = Date.parse('2027-01-03T12:00:00Z')
    const rows = [
      { let_go: { step: 1, at: '2027-01-10T12:00:00Z' } },
      { let_go: { step: 1, at: '2027-01-01T12:00:00Z' } },
      {},
    ]
    expect(countLetGo(rows, since)).toBe(1)
  })
})
