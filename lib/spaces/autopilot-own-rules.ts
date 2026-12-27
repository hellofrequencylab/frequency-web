// SEND ON ITS OWN, THE LIMITS (EMAIL-140, design screens S2a, S2b, S2d). Pure. When an owner lets Autopilot send
// without asking, its emails still keep three promises the switch sheet makes: up to 25 a day for the Space, never
// between 8 PM and 7 AM in the Space's own time zone, and it stops itself (back to Ask me first) when too many of
// its recent emails bounced (4 of the last 20). The runner (lib/spaces/drip-runner.ts) asks ownWait before each
// such send; the IO lives in lib/spaces/autopilot-own.ts.

import { dayInZone, hourInZone, resolveZone, zonedWallClockToInstant } from '@/lib/time/zone'

export const OWN_DAILY_CAP = 25
export const QUIET_FROM_HOUR = 20
export const QUIET_UNTIL_HOUR = 7
export const BOUNCE_WINDOW = 20
export const BOUNCE_LIMIT = 4

/** 7 AM on the given local day, `addDays` after `now`'s local day, in `tz`. Pure. */
function localMorning(now: Date, tz: string, addDays: number): Date {
  const [y, m, d] = dayInZone(now, tz).split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d + addDays))
  return zonedWallClockToInstant(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), QUIET_UNTIL_HOUR, 0, 0, tz)
}

/** Midnight that starts `now`'s day in `tz`: sends since then count toward today's 25. Pure. */
export function localDayStart(now: Date, timeZone: string | null | undefined): Date {
  const tz = resolveZone(timeZone)
  const [y, m, d] = dayInZone(now, tz).split('-').map(Number)
  return zonedWallClockToInstant(y, m, d, 0, 0, 0, tz)
}

/**
 * When an email that may send on its own should wait, or null when it may go now. Inside quiet hours it waits for
 * 7 AM; with today's 25 already sent it waits for 7 AM tomorrow. `jitterMs` spreads a held batch over the morning.
 * Pure.
 */
export function ownWait(input: { now: Date; timeZone: string | null | undefined; sentToday: number; jitterMs?: number }): Date | null {
  const tz = resolveZone(input.timeZone)
  const jitter = Math.max(0, input.jitterMs ?? 0)
  const hour = hourInZone(input.now, tz)
  if (hour >= QUIET_FROM_HOUR) return new Date(localMorning(input.now, tz, 1).getTime() + jitter)
  if (hour < QUIET_UNTIL_HOUR) return new Date(localMorning(input.now, tz, 0).getTime() + jitter)
  if (input.sentToday >= OWN_DAILY_CAP) return new Date(localMorning(input.now, tz, 1).getTime() + jitter)
  return null
}

/** True when too many of the most recent emails bounced: BOUNCE_LIMIT of the last BOUNCE_WINDOW. `recent` is newest
 *  first; `bounced` says whether an address bounced. Fewer than BOUNCE_WINDOW sends still count. Pure. */
export function tooManyBounces(recent: readonly string[], bounced: (email: string) => boolean): boolean {
  return recent.slice(0, BOUNCE_WINDOW).filter(bounced).length >= BOUNCE_LIMIT
}

/** How many of the owner's answers were a yes, from Autopilot enrollment contexts (the approval answer stamps
 *  `answered`: 'yes' on a Send, 'skip' on a Skip, EMAIL-140). Feeds "You have said yes to N of the last M". Pure. */
export function yesTally(contexts: readonly unknown[]): { yes: number; answered: number } {
  let yes = 0
  let answered = 0
  for (const c of contexts) {
    const a = c && typeof c === 'object' ? (c as Record<string, unknown>).answered : undefined
    if (a === 'yes') yes++
    if (a === 'yes' || a === 'skip') answered++
  }
  return { yes, answered }
}
