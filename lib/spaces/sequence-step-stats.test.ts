import { describe, expect, it } from 'vitest'
import { replyStep, sentSteps, sequenceStepStats, stepCardLine } from '@/lib/spaces/sequence-step-stats'

// EMAIL-188 (D6c): each email in a sequence with what it did.
const steps = [
  { id: 's1', stepOrder: 1 },
  { id: 'c', stepOrder: 2, kind: 'condition' },
  { id: 's3', stepOrder: 3 },
]
const enr = (id: string, context: unknown, extra: Partial<{ status: string; current_step: number; conversation_id: string }> = {}) => ({
  id, status: extra.status ?? 'enrolled', current_step: extra.current_step ?? 1, context, conversation_id: extra.conversation_id ?? null, created_at: '2026-12-01T00:00:00Z',
})

describe('EMAIL-188 sequence step stats', () => {
  it('reads stamped sends, and older personal sends up to the last one', () => {
    expect([...sentSteps(enr('a', { step_sent: { 1: '2026-12-02T10:00:00Z' } }), [1, 3], true).keys()]).toEqual([1])
    const legacy = sentSteps(enr('b', { last_step_sent: 3, last_step_sent_at: '2026-12-05T10:00:00Z' }), [1, 3], true)
    expect([...legacy.entries()]).toEqual([[1, null], [3, '2026-12-05T10:00:00Z']])
  })

  it('gives a reply to the last email sent before it', () => {
    const sent = new Map<number, string | null>([[1, null], [3, '2026-12-05T10:00:00Z']])
    expect(replyStep(sent, '2026-12-06T00:00:00Z')).toBe(3)
    expect(replyStep(sent, '2026-12-04T00:00:00Z')).toBe(1)
  })

  it('counts sent, clicked (no scanners) and replied per email step', () => {
    const stats = sequenceStepStats({
      steps,
      personal: true,
      enrollments: [
        enr('a', { step_sent: { 1: '2026-12-02T10:00:00Z', 3: '2026-12-05T10:00:00Z' } }, { conversation_id: 'conv-a' }),
        enr('b', { last_step_sent: 1, last_step_sent_at: '2026-12-02T10:00:00Z' }),
      ],
      replies: [
        { conversationId: 'conv-a', at: '2026-11-20T00:00:00Z' },
        { conversationId: 'conv-a', at: '2026-12-03T00:00:00Z' },
      ],
      clicks: [
        { enrollmentId: 'a', stepOrder: 1, linkCreatedAt: '2026-12-02T10:00:00Z', at: '2026-12-02T10:00:30Z' },
        { enrollmentId: 'b', stepOrder: 1, linkCreatedAt: '2026-12-02T10:00:00Z', at: '2026-12-02T15:00:00Z' },
        { enrollmentId: 'b', stepOrder: 1, linkCreatedAt: '2026-12-02T10:00:00Z', at: '2026-12-02T16:00:00Z' },
      ],
    })
    expect(stats.s1).toEqual({ sent: 2, clicked: 1, replied: 1 })
    expect(stats.s3).toEqual({ sent: 1, clicked: 0, replied: 0 })
    expect(stats.c).toBeUndefined()
    expect(stepCardLine(stats.s1)).toBe('1 clicked')
    expect(stepCardLine({ sent: 0, clicked: 0, replied: 0 })).toBeNull()
  })
})
