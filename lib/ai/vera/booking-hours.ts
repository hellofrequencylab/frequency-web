// VERA SETS BOOKING HOURS FROM PLAIN WORDS (BOOK-021). Booking setup was three forms, and BOOK-001 showed what
// happens when an owner has to type a technical value. Here the owner says "I see clients Tuesday to Thursday
// 10 to 4, hour sessions, nothing before noon on Fridays" and Vera PROPOSES it with the set_booking_hours tool,
// in the small closed grammar below. This module checks that proposal and writes the words on the confirm
// card, which shows the hours back in full. Nothing is saved until the owner taps it, and the tap runs the
// Availability page's own guarded actions (./booking-hours-commit.ts).
//
// The grammar, one string: parts separated by ";", each "<days> <HH:MM>-<HH:MM>" on a 24 hour clock.
//   days: a day (tue), a range (tue-thu), or a list (mon,wed,fri).
//   "tue-thu 10:00-16:00; fri 12:00-16:00"
//
// Pure: no I/O. Vera writes no copy here: every word on the card is built from the checked numbers.

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
/** The session lengths the Availability form offers. */
const SESSION_MINUTES: readonly number[] = [15, 20, 30, 45, 60, 75, 90, 120]
/** The minimum notices the Scheduling rules form offers, in hours. */
const NOTICE_HOURS: readonly number[] = [0, 1, 2, 4, 12, 24, 48]
const MAX_PARTS = 14

interface VeraHoursWindow {
  weekday: number
  startMinute: number
  endMinute: number
}

interface VeraBookingHours {
  windows: VeraHoursWindow[]
  sessionMinutes: number
  /** Null when the owner did not ask to change the minimum notice. */
  noticeHours: number | null
}

function dayIndex(word: string): number {
  return (DAYS as readonly string[]).indexOf(word.trim().toLowerCase().slice(0, 3))
}

/** The weekdays a days word names, in week order from Monday; null when it names none. */
function daysOf(word: string): number[] | null {
  const out = new Set<number>()
  for (const piece of word.split(',')) {
    const [from, to, extra] = piece.split('-')
    if (extra !== undefined || !from) return null
    const a = dayIndex(from)
    const b = to === undefined ? a : dayIndex(to)
    if (a < 0 || b < 0) return null
    // A range walks forward through the week and may wrap (fri-mon).
    for (let d = a, n = 0; n < 7; d = (d + 1) % 7, n++) {
      out.add(d)
      if (d === b) break
    }
  }
  return out.size ? [...out] : null
}

function minuteOf(clock: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(clock.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) return null
  return h * 60 + min
}

/**
 * Check a proposal. Null for anything outside the grammar, a session length or a notice the forms do not offer,
 * a window too short for one session, or two windows on one day that overlap. Total.
 */
export function veraBookingHours(hours: unknown, sessionMinutes: unknown, noticeHours?: unknown): VeraBookingHours | null {
  if (typeof hours !== 'string' || typeof sessionMinutes !== 'number' || !SESSION_MINUTES.includes(sessionMinutes)) return null
  let notice: number | null = null
  if (noticeHours !== undefined && noticeHours !== null) {
    if (typeof noticeHours !== 'number' || !NOTICE_HOURS.includes(noticeHours)) return null
    notice = noticeHours
  }
  const parts = hours.split(';').map((p) => p.trim()).filter(Boolean)
  if (parts.length === 0 || parts.length > MAX_PARTS) return null
  const windows: VeraHoursWindow[] = []
  for (const part of parts) {
    const m = /^([a-z,\- ]+?)\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/i.exec(part)
    if (!m) return null
    const days = daysOf(m[1].replace(/\s+/g, ''))
    const start = minuteOf(m[2])
    const end = minuteOf(m[3])
    if (!days || start === null || end === null || start > 1439 || end - start < sessionMinutes) return null
    for (const weekday of days) windows.push({ weekday, startMinute: start, endMinute: end })
  }
  // Week order from Monday, then by start, so the card reads the way a week does.
  const order = (d: number) => (d + 6) % 7
  windows.sort((a, b) => order(a.weekday) - order(b.weekday) || a.startMinute - b.startMinute)
  for (let i = 1; i < windows.length; i++) {
    const prev = windows[i - 1]
    if (prev.weekday === windows[i].weekday && windows[i].startMinute < prev.endMinute) return null
  }
  return { windows, sessionMinutes, noticeHours: notice }
}

function clock(minute: number): string {
  const h24 = Math.floor(minute / 60) % 24
  const m = minute % 60
  const h = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h24 < 12 ? 'AM' : 'PM'}`
}

/** "Tuesday to Thursday" for a run of days with the same hours, "Friday" for one. */
function dayRun(days: number[]): string {
  const order = (d: number) => (d + 6) % 7
  const runs: number[][] = []
  for (const d of days) {
    const last = runs[runs.length - 1]
    if (last && order(d) === order(last[last.length - 1]) + 1) last.push(d)
    else runs.push([d])
  }
  return runs
    .map((r) => (r.length === 1 ? DAY_NAMES[r[0]] : r.length === 2 ? `${DAY_NAMES[r[0]]} and ${DAY_NAMES[r[1]]}` : `${DAY_NAMES[r[0]]} to ${DAY_NAMES[r[r.length - 1]]}`))
    .join(', ')
}

/** The hours in plain words: days that share the same windows are said together. */
export function veraHoursWords(windows: readonly VeraHoursWindow[]): string {
  const byDay = new Map<number, string>()
  for (const w of windows) {
    const span = `${clock(w.startMinute)} to ${clock(w.endMinute)}`
    byDay.set(w.weekday, byDay.has(w.weekday) ? `${byDay.get(w.weekday)} and ${span}` : span)
  }
  const bySpan = new Map<string, number[]>()
  for (const [day, span] of byDay) bySpan.set(span, [...(bySpan.get(span) ?? []), day])
  return [...bySpan].map(([span, days]) => `${dayRun(days)} ${span}`).join('; ')
}

/** The confirm card, or null for a proposal that does not check. Every hour is shown back before the tap. */
export function veraBookingHoursCard(hours: unknown, sessionMinutes: unknown, noticeHours?: unknown): string | null {
  const checked = veraBookingHours(hours, sessionMinutes, noticeHours)
  if (!checked) return null
  const notice =
    checked.noticeHours === null ? '' : checked.noticeHours === 0 ? ' No minimum notice.' : ` At least ${checked.noticeHours} ${checked.noticeHours === 1 ? 'hour' : 'hours'} notice.`
  return `Take bookings ${veraHoursWords(checked.windows)}, in ${checked.sessionMinutes} minute sessions?${notice} This replaces the hours you have now.`
}

/** The guide lines for an owner or admin whose Space has bookings on: the tool, the grammar and the hours now. */
export function veraBookingHoursGuide(slug: string, now: readonly VeraHoursWindow[]): string {
  return [
    `You can also PROPOSE this Space's weekly booking hours with the set_booking_hours tool (space "${slug}"). When they describe when they see people, turn it into hours like "tue-thu 10:00-16:00; fri 12:00-16:00" (24 hour clock, parts separated by ";", days as a day, a range or a list), with session_minutes one of ${SESSION_MINUTES.join(', ')}. Add notice_hours (one of ${NOTICE_HOURS.join(', ')}) only if they ask for a minimum notice. The card shows the hours back; nothing changes until they tap it, and it replaces every hour they have now, so include the days they want to keep. If anything is unclear, ask before proposing.`,
    `- Booking hours now: ${now.length ? veraHoursWords(now) : 'none set'}. Where: /spaces/${slug}/settings/offerings#availability`,
  ].join('\n')
}
