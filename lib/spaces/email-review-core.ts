// REVIEW AND SEND, THE PURE HALF (EMAIL-193, canvas D5 / P6 and their states). Who it goes to, when it goes, the
// words on the last button and the line under it. Times are the Space's own: "Tomorrow, 8:00 AM" is 8 in the
// Space's zone, and a picked day and time are read in that zone too. No IO, so it is unit-tested. The server still
// re-checks everything on send (consent, caps, email check, footer, unsubscribe, the kill switch).

import { zonedWallClockToInstant } from '@/lib/time/zone'
import { HOME_TZ } from '@/lib/time/home-zone'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import { ALL_CONTACTS_KEY } from '@/lib/spaces/email-audiences-core'

export type WhenChoice = 'now' | 'usual' | 'pick'

/** The undo window before a send is handed off (plan 4.4, D5 "You get 10 seconds to undo"). */
export const UNDO_SECONDS = 10
/** The usual morning hour a scheduled email goes at, in the Space's zone. */
const USUAL_HOUR = 8

const DEFAULT_ZONE = HOME_TZ

function zoneOf(tz: string | null | undefined): string {
  if (!tz) return DEFAULT_ZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return tz
  } catch {
    return DEFAULT_ZONE
  }
}

function dayParts(at: Date, tz: string): { y: number; m: number; d: number } {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at).split('-')
  return { y: Number(p[0]), m: Number(p[1]), d: Number(p[2]) }
}

/** 8:00 AM tomorrow in the Space's zone, as an instant. Pure. */
export function usualTime(nowMs: number, tz: string | null | undefined): Date {
  const zone = zoneOf(tz)
  const { y, m, d } = dayParts(new Date(nowMs + 24 * 3600_000), zone)
  return zonedWallClockToInstant(y, m, d, USUAL_HOUR, 0, 0, zone)
}

/** The picked day (YYYY-MM-DD) and time (HH:MM) read in the Space's zone, or null when either is missing. Pure. */
export function pickedInstant(day: string, time: string, tz: string | null | undefined): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim())
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!dm || !tm) return null
  const at = zonedWallClockToInstant(Number(dm[1]), Number(dm[2]), Number(dm[3]), Number(tm[1]), Number(tm[2]), 0, zoneOf(tz))
  return Number.isFinite(at.getTime()) ? at : null
}

/** The picker's starting day: tomorrow in the Space's zone, as YYYY-MM-DD. Pure. */
export function tomorrowDay(nowMs: number, tz: string | null | undefined): string {
  const { y, m, d } = dayParts(new Date(nowMs + 24 * 3600_000), zoneOf(tz))
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** "Pacific" for the Time label, from the zone's long name. Pure. */
export function zoneWord(tz: string | null | undefined, nowMs: number): string {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zoneOf(tz), timeZoneName: 'long' })
      .formatToParts(new Date(nowMs))
      .find((p) => p.type === 'timeZoneName')?.value
    return (name ?? '').replace(/ (Standard|Daylight|Summer) Time$/, '').replace(/ Time$/, '') || 'your time'
  } catch {
    return 'your time'
  }
}

/** "tomorrow 8:00 AM" when it is the next day, else "Tue, Jan 5, 9:30 AM", in the Space's zone. Pure. */
export function whenWords(at: Date, nowMs: number, tz: string | null | undefined): string {
  const zone = zoneOf(tz)
  const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(at)
  const t = dayParts(new Date(nowMs + 24 * 3600_000), zone)
  const a = dayParts(at, zone)
  if (t.y === a.y && t.m === a.m && t.d === a.d) return `tomorrow ${time}`
  const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(at)
  return `${day}, ${time}`
}

/** "Tue, Jan 5" for the Pick a time row. Pure. */
export function dayWords(at: Date, tz: string | null | undefined): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: zoneOf(tz), weekday: 'short', month: 'short', day: 'numeric' }).format(at)
}

function people(n: number): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`
}

/** The last button says what happens and to how many people (C07). Pure. */
export function sendButtonWords(input: { when: Date | null; count: number | null; nowMs: number; tz: string | null | undefined; phone?: boolean }): string {
  const to = input.count === null ? '' : `, to ${people(input.count)}`
  if (!input.when) return `Send now${to}`
  const words = whenWords(input.when, input.nowMs, input.tz)
  return `Schedule for ${input.phone && words.startsWith('tomorrow') ? 'tomorrow' : words}${to}`
}

/** The line under Goes to: "214 people get it". Pure. */
export function getsItWords(count: number): string {
  return `${people(count)} ${count === 1 ? 'gets' : 'get'} it`
}

/** The phone's one line: "214 people get it, 17 left out". Pure. */
export function phoneGoesToWords(count: number, leftOut: number): string {
  return leftOut > 0 ? `${getsItWords(count)}, ${leftOut.toLocaleString('en-US')} left out` : getsItWords(count)
}

/** How many a preview left out, all reasons together. Pure. */
export function leftOutTotal(excluded: Record<string, number> | null | undefined): number {
  return excluded ? Object.values(excluded).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0) : 0
}

/** The small line beside Send me a test, by state (D5 and its states). Pure. */
export function reviewFootnote(s: { counting: boolean; blocked: boolean; pickMissing: boolean; failed: boolean; nobody: boolean }): string {
  if (s.failed) return 'Nobody has had it yet'
  if (s.counting) return 'A moment while we count'
  if (s.blocked) return 'Fix the checks to turn this on'
  if (s.nobody) return 'Pick a list with people on it'
  if (s.pickMissing) return 'Pick a day and a time'
  return `You get ${UNDO_SECONDS} seconds to undo`
}

/** The Audiences key a stored filter speaks for, so Review can show which list is picked. Pure. */
/** The key a hand-picked audience reads as; it matches no list, so Review names it on its own. */
export const PICKED_KEY = 'picked'

/** The words for a hand-picked audience on Review. Pure. */
export function pickedLabel(n: number): string {
  return n === 1 ? 'One person you picked' : `${n} people you picked`
}

/** EMAIL-221: the key a follow-up audience reads as; like a hand-picked one it matches no list. */
export const FOLLOW_UP_KEY = 'followup'

/** EMAIL-221: the words for a follow-up audience on Review ("Everyone who did not click it"). Pure. */
export function followUpLabel(followUp: { who: 'quiet' | 'clicked' | 'almost'; link?: string | null }): string {
  if (followUp.who === 'quiet') return 'Everyone who did not click the first time'
  if (followUp.who === 'almost') return 'Everyone who clicked and has not booked or said yes'
  return followUp.link ? `Everyone who clicked ${followUp.link}` : 'Everyone who clicked'
}

export function filterKey(filter: AudienceFilter | null | undefined): string {
  if (filter?.followUp) return FOLLOW_UP_KEY
  // LIVE-4960: a hand-picked message is never "everyone" (it would read as the whole list on Review).
  if (Array.isArray(filter?.contacts)) return PICKED_KEY
  if (filter?.memberSegment) return filter.memberSegment
  if (filter?.segmentId) return `seg:${filter.segmentId}`
  if (filter?.tag) return `tag:${filter.tag}`
  return ALL_CONTACTS_KEY
}

/** EMAIL-218: Review's button when the writer cannot approve ("Ask Emily to approve, for tomorrow 8:00 AM"). Pure. */
export function askApprovalWords(who: string, when: string | null, phone: boolean): string {
  return phone || !when ? `Ask ${who} to approve` : `Ask ${who} to approve, for ${when}`
}
