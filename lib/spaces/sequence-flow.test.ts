import { describe, expect, it } from 'vitest'
import { buildSequenceFlow, waitLabel } from './sequence-flow'
import type { SpaceAutomationRule, SpaceDripStep } from './automation-types'

// EMAIL-166: a sequence reads as what starts it, each wait and email, then the stop rules.
const step = (id: string, order: number, delayHours: number): SpaceDripStep => ({ id, order, delayHours, subject: `S${order}`, body: 'b', enabled: true, replyInThread: false })
const rule = (over: Partial<SpaceAutomationRule>): SpaceAutomationRule => ({
  id: 'r', name: 'r', triggerEvent: 'member.joined', actionType: 'email_audience', config: { audience: {}, subject: '', body: '' }, enabled: true, createdAt: null, sequenceId: 'q', ...over,
})

describe('sequence flow (EMAIL-166)', () => {
  it('says waits in plain words', () => {
    expect(waitLabel(0)).toBe('Sends right away')
    expect(waitLabel(5)).toBe('Wait 5 hours')
    expect(waitLabel(24)).toBe('Wait 1 day')
    expect(waitLabel(51)).toBe('Wait 2 days and 3 hours')
  })
  it('starts from the rules that enroll into it, in step order, and ends with the stop rules', () => {
    const flow = buildSequenceFlow({ id: 'q', steps: [step('b', 2, 48), step('a', 1, 0)] }, [rule({}), rule({ id: 'x', sequenceId: 'other', triggerEvent: 'rsvp.created' }), rule({ id: 'y', enabled: false, triggerEvent: 'booking.created' })])
    expect(flow.map((f) => f.kind)).toEqual(['trigger', 'wait', 'email', 'wait', 'email', 'stop'])
    expect(flow[0]).toMatchObject({ label: 'When someone joins a membership', started: 'trigger' })
    expect(flow[2]).toMatchObject({ n: 1, stepId: 'a' })
    expect(flow[3]).toMatchObject({ label: 'Wait 2 days' })
  })
  it('says when the owner starts it by hand', () => {
    expect(buildSequenceFlow({ id: 'q', steps: [] }, [])[0]).toMatchObject({ started: 'hand' })
  })
})

describe('sequence condition step (EMAIL-167)', () => {
  it('numbers emails around the check and says where a yes goes', () => {
    const steps: SpaceDripStep[] = [step('a', 1, 0), step('b', 2, 48), { ...step('c', 3, 0), kind: 'condition', skipTo: 5 }, step('d', 4, 24), step('e', 5, 24)]
    const flow = buildSequenceFlow({ id: 'q', steps }, [])
    const emails = flow.filter((f) => f.kind === 'email')
    expect(emails.map((f) => (f.kind === 'email' ? f.n : 0))).toEqual([1, 2, 3, 4])
    const check = flow.find((f) => f.kind === 'condition')
    expect(check).toMatchObject({ label: 'If they RSVP to anything', yes: 'Yes: skip to Email 4. No: keep going.' })
  })
})

describe('sequencePeople (EMAIL-181)', () => {
  it('counts live people and the email each waits for', async () => {
    const { sequencePeople } = await import('./sequence-flow')
    const steps = [
      { id: 'a', order: 1, enabled: true },
      { id: 'c', order: 2, enabled: true, kind: 'condition' as const },
      { id: 'b', order: 3, enabled: true },
      { id: 'x', order: 4, enabled: false },
    ]
    const r = sequencePeople(steps, [
      { status: 'enrolled', current_step: 1 },
      { status: 'sending', current_step: 2 },
      { status: 'enrolled', current_step: 3 },
      { status: 'done', current_step: 4 },
      { status: 'stopped', current_step: 1 },
    ])
    expect(r.inIt).toBe(3)
    expect(r.waiting).toEqual({ a: 1, b: 2 })
  })
})
