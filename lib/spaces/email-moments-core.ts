// MOMENTS, PURE HALF (EMAIL-158, plan 3.2, screens S1 / S1a / S1b). Good moments to write, read from what
// is happening in the Space. v1 has one kind: an event this Space hosts in the next 14 days that still has
// room. "Not now" is remembered per moment on the Space's preferences (no migration), so the same moment is
// never offered twice. No I/O, so the rules are tested on their own.

export const MOMENT_WINDOW_DAYS = 14
/** At most this many moments at once (the screen offers one to three). */
export const MOMENTS_MAX = 3
/** The key on `spaces.preferences` that holds the moments the owner said "Not now" to. */
export const MOMENTS_NOT_NOW_KEY = 'emailMomentsNotNow'
/** How many "Not now" answers are kept. The oldest fall off; their events have long passed by then. */
export const NOT_NOW_KEEP = 60

const DAY_MS = 86_400_000

export interface MomentEvent {
  id: string
  title: string
  startsAt: string
  capacity: number | null
  cancelled: boolean
}

export interface EmailMoment {
  /** Stable id for "Not now": the kind and the thing it is about. */
  key: string
  kind: 'event'
  /** "Sunday circle, in 8 days" */
  title: string
  /** "6 seats left" or "4 going so far" */
  detail: string
  /** The sentence handed to Vera when the owner taps Review and send. */
  ask: string
}

/** The moments the owner said "Not now" to, read off the Space's preferences. Total. */
export function readNotNow(preferences: unknown): string[] {
  const raw = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>)[MOMENTS_NOT_NOW_KEY] : null
  return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 80) : []
}

/** The preferences patch for one "Not now" (or its undo). Only this key changes. Total. */
export function notNowPatch(current: readonly string[], key: string, notNow: boolean): Record<string, unknown> {
  const rest = current.filter((k) => k !== key)
  const next = notNow ? [...rest, key].slice(-NOT_NOW_KEEP) : rest
  return { [MOMENTS_NOT_NOW_KEY]: next }
}

function inDays(startsAt: number, nowMs: number): string {
  const days = Math.round((startsAt - nowMs) / DAY_MS)
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

/** Event moments: hosted, not cancelled, starting within the window, with room left. Soonest first. Pure. */
export function buildEventMoments(
  events: readonly MomentEvent[],
  going: Readonly<Record<string, number>>,
  notNow: readonly string[],
  nowMs: number,
): EmailMoment[] {
  const skip = new Set(notNow)
  const end = nowMs + MOMENT_WINDOW_DAYS * DAY_MS
  return events
    .map((e) => ({ e, at: Date.parse(e.startsAt) }))
    .filter(({ e, at }) => !e.cancelled && Number.isFinite(at) && at > nowMs && at <= end && !skip.has(`event:${e.id}`))
    .sort((a, b) => a.at - b.at)
    .map(({ e, at }) => {
      const count = going[e.id] ?? 0
      const left = e.capacity && e.capacity > 0 ? e.capacity - count : null
      return { e, at, count, left }
    })
    .filter(({ left }) => left === null || left > 0)
    .slice(0, MOMENTS_MAX)
    .map(({ e, at, count, left }) => {
      const when = inDays(at, nowMs)
      const detail =
        left !== null
          ? `${left.toLocaleString()} ${left === 1 ? 'seat' : 'seats'} left`
          : count > 0
            ? `${count.toLocaleString()} going so far`
            : 'Nobody has said yes yet'
      return {
        key: `event:${e.id}`,
        kind: 'event' as const,
        title: `${e.title}, ${when}`,
        detail,
        ask: `Invite people to ${e.title}, ${when}. ${detail}. Keep it short and warm, and link to the event.`,
      }
    })
}
