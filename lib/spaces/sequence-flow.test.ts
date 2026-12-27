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
