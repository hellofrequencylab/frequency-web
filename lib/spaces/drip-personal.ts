// PERSONAL DRIP SEQUENCES (LIVE-2930, owner ask 2026-12-02): the PURE half. A personal sequence sends each
// step one to one from a person, through the Space conversation path, so it reads like a note from the
// founder and not a newsletter. Three rules live here, framework-free so the runner and the tests share
// them: the send window (Tue to Thu, 8 to 10am Pacific), the per-Space daily cap, and the footer every
// personal email ends with (the CAN-SPAM postal line plus a plain way to say no). The IO half is the drip
// runner (lib/spaces/drip-runner.ts); the stop rules live in lib/spaces/drip-enroll.ts.

import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { HOME_TZ } from '@/lib/time/home-zone'
import { formatDisplayName } from '@/lib/comms/from-address'
import { FOUNDER_FROM_NAME } from '@/lib/crm/founder-outreach-copy'

/** The two ways a sequence sends. 'marketing' is every sequence made before LIVE-2930. */
export type DripMode = 'marketing' | 'personal'

/** Most personal sends per Space per Pacific day when the sequence names no cap. Owner ruling 2026-12-02:
 *  cold first touches are capped at 30 a day per Space, so 30 is both the default and the ceiling. */
export const PERSONAL_DAILY_CAP_DEFAULT = 30
/** The highest cap an operator can set (the column's check constraint agrees). */
export const PERSONAL_DAILY_CAP_MAX = 30
const FROM_NAME_MAX = 80

/** The window is read in the community's home zone (Pacific, SEC-018: one source for the zone). */
const ZONE = HOME_TZ
/** Tuesday, Wednesday, Thursday (Date#getUTCDay numbering on a calendar date). */
const WINDOW_DAYS = new Set([2, 3, 4])
const WINDOW_START_HOUR = 8
const WINDOW_END_HOUR = 10

/** A weekly send window in the home zone: the weekdays it opens on and its hours, [start, end). */
interface SendWindow {
  days: ReadonlySet<number>
  start: number
  end: number
}
const PERSONAL_WINDOW: SendWindow = { days: WINDOW_DAYS, start: WINDOW_START_HOUR, end: WINDOW_END_HOUR }
/** EMAIL-107 (owner 2026-12-08): the founder lane's Gmail outreach inboxes send Monday to Saturday, 8:00 to
 *  12:00 Pacific (Saturday mornings added by the owner 2026-12-12, "Let's add saturday mornings and track it"),
 *  so the warmed inboxes reach about 100 people a send day. A superset of the personal
 *  window, so a runner that does not yet know its lane may gate on this one first. Resend lanes keep
 *  Tue to Thu, 8 to 10. */
const GMAIL_OUTREACH_WINDOW: SendWindow = { days: new Set([1, 2, 3, 4, 5, 6]), start: 8, end: 12 }
/** The Gmail window's length, for spreading held steps across it. */
export const GMAIL_OUTREACH_WINDOW_MS = (GMAIL_OUTREACH_WINDOW.end - GMAIL_OUTREACH_WINDOW.start) * 3_600_000

/** A stored or proposed mode; anything unknown is 'marketing', so an old row sends as it always did. */
export function normalizeDripMode(raw: unknown): DripMode {
  return raw === 'personal' ? 'personal' : 'marketing'
}

/** A daily cap between 1 and 30, or the default 30 for a missing or unusable value. */
export function normalizeDailyCap(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN
  if (!Number.isFinite(n) || n < 1) return PERSONAL_DAILY_CAP_DEFAULT
  return Math.min(Math.floor(n), PERSONAL_DAILY_CAP_MAX)
}

/** The person a personal email is from, trimmed and capped; null when blank (the Space sender then). */
export function normalizeFromName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.replace(/[\r\n<>"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, FROM_NAME_MAX)
  return s || null
}

/**
 * The From address personal sends go out on (owner ruling 2026-12-02): a SEPARATE outreach sending
 * subdomain, never the main send domain, so cold first touches cannot hurt the reputation every receipt
 * and reply depends on. `raw` is OUTREACH_FROM_DOMAIN: a bare domain (sent from hello@<domain>) or a full
 * address. Null when unset or malformed, and the runner then HOLDS personal steps; it never falls back to
 * the main domain. Pure.
 */
export function outreachFromAddress(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim().toLowerCase()
  if (!v) return null
  const addr = v.includes('@') ? v : `hello@${v}`
  return /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(addr) ? addr : null
}

/**
 * The founder From line (owner ruling 2026-12-02 23:25Z): founder outreach comes from Frequency as
 * "Daniel Tyack" on the outreach address, never as the @frequency Space. `raw` is OUTREACH_FROM_DOMAIN.
 * Null when that is unset or malformed, so callers hold instead of falling back to the main domain. Used by
 * the founder lane of the drip runner and the Deal drawer send. Pure.
 */
export function founderFromLine(raw: string | null | undefined, name: string = FOUNDER_FROM_NAME): string | null {
  const addr = outreachFromAddress(raw)
  if (!addr) return null
  const display = formatDisplayName(name)
  return display ? `${display} <${addr}>` : addr
}

/** The friendly way out every personal email ends with (owner ask 2026-12-02): said plainly, in the sender's
 *  voice, with a reply and a one-click link, so a person who is not interested leaves instead of reporting.
 *  No caps and no "spam": both read as bulk mail and prime the report button. */
export function personalOptOutLine(unsubscribeUrl: string): string {
  return `P.S. I'm a local reaching out by hand, not a mailing list. If this isn't your thing, reply "no thanks" or unsubscribe here and you won't hear from me again: ${unsubscribeUrl}`
}

/** The step body as it goes out: the words, the friendly way out, then the postal line, small, last. */
export function personalEmailBody(body: string, unsubscribeUrl: string): string {
  return `${(body ?? '').trim()}\n\n${personalOptOutLine(unsubscribeUrl)}\n\n--\n${PLATFORM_POSTAL_LINE}`
}

// ── Pacific time, with no date library ──────────────────────────────────────────────────────────────

interface WallParts {
  year: number
  month: number
  day: number
  hour: number
}

const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function wallParts(ms: number): WallParts & { minute: number; second: number } {
  const p: Record<string, number> = {}
  for (const part of fmt.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value)
  }
  return { year: p.year, month: p.month, day: p.day, hour: p.hour % 24, minute: p.minute, second: p.second }
}

/** The UTC instant of a Pacific wall-clock hour. Two passes settle the offset across a DST change. */
function pacificToUtc(year: number, month: number, day: number, hour: number): number {
  const guess = Date.UTC(year, month - 1, day, hour)
  let t = guess
  for (let i = 0; i < 2; i++) {
    const w = wallParts(t)
    const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second)
    t = guess - (asUtc - t)
  }
  return t
}

/** The weekday (0 = Sunday) of a calendar date. */
function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

/** True when `now` is inside the personal send window: Tue to Thu, 8:00 to 10:00 Pacific. */
export function inPersonalSendWindow(now: Date): boolean {
  return inWindow(now, PERSONAL_WINDOW)
}

/** True when `now` is inside the Gmail outreach window: Mon to Sat, 8:00 to 12:00 Pacific (EMAIL-107). */
export function inGmailOutreachWindow(now: Date): boolean {
  return inWindow(now, GMAIL_OUTREACH_WINDOW)
}

function inWindow(now: Date, win: SendWindow): boolean {
  const w = wallParts(now.getTime())
  return win.days.has(weekdayOf(w.year, w.month, w.day)) && w.hour >= win.start && w.hour < win.end
}

/** Midnight Pacific at the start of `now`'s Pacific day: where a day's send count starts. */
export function pacificDayStart(now: Date): Date {
  const w = wallParts(now.getTime())
  return new Date(pacificToUtc(w.year, w.month, w.day, 0))
}

/**
 * When a personal step that is due at `now` may go. Inside the window: `now`. Otherwise the next window's
 * opening, plus `jitterMs` so a batch of held steps spreads across the window instead of all landing at
 * 8:00. `skipToday` (the day's cap is spent, or this contact already had one today) moves to the next
 * window day after today. Pure: the clock and the jitter come in.
 */
export function nextPersonalSendAt(now: Date, opts: { skipToday?: boolean; jitterMs?: number } = {}): Date {
  return nextSendAt(now, PERSONAL_WINDOW, opts)
}

/** nextPersonalSendAt for the Gmail outreach window (EMAIL-107). */
export function nextGmailOutreachSendAt(now: Date, opts: { skipToday?: boolean; jitterMs?: number } = {}): Date {
  return nextSendAt(now, GMAIL_OUTREACH_WINDOW, opts)
}

function nextSendAt(now: Date, win: SendWindow, opts: { skipToday?: boolean; jitterMs?: number }): Date {
  if (!opts.skipToday && inWindow(now, win)) return now
  const w = wallParts(now.getTime())
  for (let i = opts.skipToday ? 1 : 0; i <= 8; i++) {
    const d = new Date(Date.UTC(w.year, w.month - 1, w.day + i))
    const [y, m, day] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]
    if (!win.days.has(d.getUTCDay())) continue
    const open = pacificToUtc(y, m, day, win.start)
    if (open > now.getTime() || i > 0) {
      const span = (win.end - win.start) * 3_600_000 - 60_000
      return new Date(open + Math.max(0, Math.min(opts.jitterMs ?? 0, span)))
    }
  }
  // Unreachable (a window day always falls within eight days); a week out keeps the row moving.
  return new Date(now.getTime() + 7 * 86_400_000)
}

/** How many personal sends a Space has left today. Never negative. */
export function personalCapRemaining(sentToday: number, cap: unknown): number {
  return Math.max(0, normalizeDailyCap(cap) - Math.max(0, Math.floor(sentToday || 0)))
}

/** What a personal step does about the Space's email gates (LIVE-2991). The plan half (email is not a
 *  function of this Space at all) stops, as before. The Space's own email switch being off HOLDS: the
 *  switch is a setting someone turns back on, and stopping would throw away every enrolled person's place
 *  for good on the first pass (the Frequency Space shipped with it off). */
export function personalEmailGate(input: { functionAvailable: boolean; switchOn: boolean }): 'send' | 'hold' | 'stop' {
  if (!input.functionAvailable) return 'stop'
  return input.switchOn ? 'send' : 'hold'
}
