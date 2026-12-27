// THE AUTOPILOT PAGE ROWS (EMAIL-139, design screen S2). Client-safe and pure: the owner sees six rows, one per
// moment, over the seven starter sequences (the RSVP confirmation and the day-before reminder are one row). A row
// is on when any of its sequences is on; turning it off turns every one of them off. Wording follows the screen,
// trimmed to what the emails really hold today (no map, aftercare or next date yet). No em dashes.

import type { AutopilotKind } from '@/lib/spaces/autopilot-starters'

export interface AutopilotRowDef {
  key: string
  title: string
  when: string
  kinds: readonly AutopilotKind[]
}

export const AUTOPILOT_ROWS: readonly AutopilotRowDef[] = [
  { key: 'welcome', title: 'Welcome new followers', when: 'When someone follows you', kinds: ['welcome_follower'] },
  { key: 'event', title: 'Event confirm and reminder', when: 'Right away, then the day before', kinds: ['event_confirm', 'event_reminder'] },
  { key: 'thanks', title: 'Thanks for coming', when: 'The next morning', kinds: ['event_thanks'] },
  { key: 'followup', title: 'Booking follow-up', when: '2 days after', kinds: ['booking_followup'] },
  { key: 'rebook', title: 'Time to rebook', when: 'When their usual gap has passed', kinds: ['booking_rebook'] },
  { key: 'winback', title: 'Win back quiet people', when: 'After 60 days away', kinds: ['booking_winback'] },
] as const

/** One stored Autopilot sequence, as the page reads it. */
export interface AutopilotSequence {
  id: string
  kind: string
  enabled: boolean
  subject: string
  body: string
}

/** One row as the page shows it: only rows the Space has a sequence for. */
export interface AutopilotRow {
  key: string
  title: string
  when: string
  on: boolean
  sequenceIds: string[]
  /** The emails in this row, in order, for the preview. */
  emails: { subject: string; body: string }[]
}

/** The rows for a Space's stored sequences, in screen order. Pure. */
export function autopilotRows(sequences: readonly AutopilotSequence[]): AutopilotRow[] {
  const out: AutopilotRow[] = []
  for (const def of AUTOPILOT_ROWS) {
    const mine = def.kinds.flatMap((k) => sequences.filter((s) => s.kind === k))
    if (mine.length === 0) continue
    out.push({
      key: def.key,
      title: def.title,
      when: def.when,
      on: mine.some((s) => s.enabled),
      sequenceIds: mine.map((s) => s.id),
      emails: mine.map((s) => ({ subject: s.subject, body: s.body })),
    })
  }
  return out
}

/** The status line under the title: how many emails are on. Pure. */
export function autopilotStatus(rows: readonly AutopilotRow[]): string {
  const on = rows.filter((r) => r.on).length
  if (on === 0) return 'All emails off'
  return on === 1 ? '1 email on' : `${on} emails on`
}
