import { describe, expect, it } from 'vitest'
import { AUTOPILOT_STARTERS } from './autopilot-starters'
import { AUTOPILOT_ROWS, autopilotRows, autopilotStatus, type AutopilotSequence } from './autopilot-rows'

// EMAIL-139: the Autopilot page rows (design screen S2).
const seq = (kind: string, enabled = true): AutopilotSequence => ({ id: `id-${kind}`, kind, enabled, subject: `S ${kind}`, body: 'B' })

describe('Autopilot page rows (EMAIL-139)', () => {
  it('covers every starter exactly once', () => {
    const kinds = AUTOPILOT_ROWS.flatMap((r) => r.kinds)
    expect(new Set(kinds).size).toBe(kinds.length)
    expect([...kinds].sort()).toEqual(AUTOPILOT_STARTERS.map((s) => s.kind).sort())
  })

  it('shows only rows the Space has, in screen order, with the confirm and reminder as one row', () => {
    const rows = autopilotRows([seq('event_reminder'), seq('welcome_follower'), seq('event_confirm', false)])
    expect(rows.map((r) => r.key)).toEqual(['welcome', 'event'])
    expect(rows[1]).toMatchObject({ on: true, sequenceIds: ['id-event_confirm', 'id-event_reminder'] })
    expect(rows[1].emails.map((e) => e.subject)).toEqual(['S event_confirm', 'S event_reminder'])
  })

  it('a row is off only when every one of its emails is off, and the status counts rows that are on', () => {
    const rows = autopilotRows([seq('event_confirm', false), seq('event_reminder', false), seq('booking_winback')])
    expect(rows.find((r) => r.key === 'event')?.on).toBe(false)
    expect(autopilotStatus(rows)).toBe('1 email on')
    expect(autopilotStatus(autopilotRows([seq('booking_winback', false)]))).toBe('All emails off')
    expect(autopilotStatus([])).toBe('All emails off')
  })
})
