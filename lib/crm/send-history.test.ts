import { describe, expect, it } from 'vitest'
import { mergeSendHistory, sendStreamLabel } from './send-history'

const empty = { campaigns: [], nurture: [], lifecycle: [], launch: [] }

describe('one send history per person (EMAIL-088)', () => {
  it('merges the four logs, newest first, each with a reason and a way to stop', () => {
    const out = mergeSendHistory({
      campaigns: [{ id: 'c1', created_at: '2026-11-17T18:00:00Z', status: 'sent', error: null, subject: 'Founding Year opens', topic: 'launch', segment: 'all_contacts' }],
      nurture: [{ id: 'n1', enrolled_at: '2026-11-10T00:00:00Z', last_sent_at: '2026-11-20T00:00:00Z', status: 'active', next_step_order: 3, persona: 'studio_owner', sequence_name: 'Studio owners' }],
      lifecycle: [{ id: 'l1', kind: 'made_it', sent_at: '2026-11-25T00:00:00Z' }],
      launch: [{ id: 'x1', trigger_kind: 'comeback_1d', sent_at: '2026-11-01T00:00:00Z', message_ref: null }],
    })
    expect(out.map((e) => e.stream)).toEqual(['automatic', 'nurture', 'campaign', 'launch'])
    for (const e of out) {
      expect(e.why.length, e.id).toBeGreaterThan(0)
      expect(e.stop.length, e.id).toBeGreaterThan(0)
    }
    expect(out[1].what).toBe('Studio owners: 2 steps sent')
    expect(out[2].why).toBe('In the all contacts audience, topic launch')
    expect(out[0].what).toBe('Did you make it?')
  })

  it('does not list the cap reservation of a send that has its own line', () => {
    const out = mergeSendHistory({ ...empty, lifecycle: [{ id: 'a', kind: 'campaign', sent_at: '2026-11-25T00:00:00Z' }, { id: 'b', kind: 'nurture_step', sent_at: '2026-11-25T00:00:00Z' }] })
    expect(out).toEqual([])
  })

  it('says failed and skipped plainly', () => {
    const out = mergeSendHistory({
      ...empty,
      campaigns: [{ id: 'c', created_at: '2026-11-17T18:00:00Z', status: 'queued', error: 'bounced', subject: null, topic: null, segment: null }],
      launch: [{ id: 'x', trigger_kind: 'launched', sent_at: '2026-11-18T00:00:00Z', message_ref: 'skipped:opted_out' }],
    })
    expect(out.find((e) => e.stream === 'campaign')?.status).toBe('failed')
    expect(out.find((e) => e.stream === 'campaign')?.what).toBe('A campaign with no subject')
    expect(out.find((e) => e.stream === 'launch')?.status).toBe('skipped: opted out')
  })

  it('leaves out a row with no usable time and names every stream', () => {
    expect(mergeSendHistory({ ...empty, lifecycle: [{ id: 'a', kind: 'made_it', sent_at: 'garbage' }] })).toEqual([])
    expect(sendStreamLabel('automatic')).toBe('Automatic')
  })
})
