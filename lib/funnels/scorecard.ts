// THE WEEKLY FUNNEL SCORECARD (LIVE-3238). One small table for staff on the Automations page: each step
// a person takes from first visit to a claimed Event or a walkthrough, counted for the last 7 days beside
// the 7 days before, and where the new people came from. Before it, the only way to see whether a funnel
// moved was a hand-written query.
//
// PURE. This module takes timestamps and returns rows; the reads live in lib/spaces/automation.ts
// (loadFunnelScorecard), beside the flows list it sits above. Nothing here names a person: every input is
// a time or a channel, so the card can never show an address.

import { CHANNEL_LABEL, isChannel } from '@/lib/attribution/channels'

const DAY_MS = 24 * 60 * 60 * 1000
/** Days in one column of the card. */
export const SCORECARD_DAYS = 7

export type ScorecardStepKey =
  | 'started'
  | 'joined'
  | 'member_rsvps'
  | 'guest_rsvps'
  | 'this_week_sent'
  | 'walkthroughs_picked'
  | 'walkthroughs_confirmed'
  | 'events_claimed'

export interface ScorecardRow {
  key: string
  label: string
  /** Count in the last 7 days. */
  now: number
  /** Count in the 7 days before that. */
  before: number
}

export interface FunnelScorecard {
  /** ISO start of the "before" column: the earliest moment the card counts. */
  since: string
  steps: ScorecardRow[]
  /** New people by the channel that first brought them, busiest first. */
  channels: ScorecardRow[]
}

export interface ScorecardInput {
  /** People who started joining: when, and the acquisition channel on the lead (may be blank). */
  leads: { at: string; channel: string | null }[]
  joined: string[]
  memberRsvps: string[]
  guestRsvps: string[]
  thisWeekSent: string[]
  walkthroughsPicked: string[]
  walkthroughsConfirmed: string[]
  eventsClaimed: string[]
}

const STEP_LABELS: Record<ScorecardStepKey, string> = {
  started: 'Started joining',
  joined: 'Joined',
  member_rsvps: 'RSVPs from Members',
  guest_rsvps: 'RSVPs from guests',
  this_week_sent: '"This week" emails sent',
  walkthroughs_picked: 'Walkthrough times picked',
  walkthroughs_confirmed: 'Walkthroughs confirmed',
  events_claimed: 'Events claimed',
}

/** The earliest moment the card counts: two columns back from now. */
export function scorecardSince(now: Date = new Date()): string {
  return new Date(now.getTime() - 2 * SCORECARD_DAYS * DAY_MS).toISOString()
}

/** Which column a moment falls in: 'now' (last 7 days), 'before' (the 7 before), or null (neither). */
export function scorecardBucket(at: string, now: Date): 'now' | 'before' | null {
  const t = Date.parse(at)
  if (!Number.isFinite(t)) return null
  const age = now.getTime() - t
  if (age < 0 || age >= 2 * SCORECARD_DAYS * DAY_MS) return null
  return age < SCORECARD_DAYS * DAY_MS ? 'now' : 'before'
}

function count(times: readonly string[], now: Date): { now: number; before: number } {
  const out = { now: 0, before: 0 }
  for (const at of times) {
    const b = scorecardBucket(at, now)
    if (b) out[b] += 1
  }
  return out
}

export function buildFunnelScorecard(input: ScorecardInput, now: Date = new Date()): FunnelScorecard {
  const step = (key: ScorecardStepKey, times: readonly string[]): ScorecardRow => ({ key, label: STEP_LABELS[key], ...count(times, now) })

  const byChannel = new Map<string, { now: number; before: number }>()
  for (const lead of input.leads) {
    const b = scorecardBucket(lead.at, now)
    if (!b) continue
    const label = lead.channel && isChannel(lead.channel) ? CHANNEL_LABEL[lead.channel] : 'Not recorded'
    const row = byChannel.get(label) ?? { now: 0, before: 0 }
    row[b] += 1
    byChannel.set(label, row)
  }
  const channels = [...byChannel.entries()]
    .map(([label, c]) => ({ key: label, label, ...c }))
    .sort((a, b) => b.now - a.now || b.before - a.before || a.label.localeCompare(b.label))

  return {
    since: scorecardSince(now),
    steps: [
      step('started', input.leads.map((l) => l.at)),
      step('joined', input.joined),
      step('member_rsvps', input.memberRsvps),
      step('guest_rsvps', input.guestRsvps),
      step('this_week_sent', input.thisWeekSent),
      step('walkthroughs_picked', input.walkthroughsPicked),
      step('walkthroughs_confirmed', input.walkthroughsConfirmed),
      step('events_claimed', input.eventsClaimed),
    ],
    channels,
  }
}
