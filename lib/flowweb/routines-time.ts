import { resolveZone, zonedWallClockToInstant } from '@/lib/time/zone'

import { routineTimes, type RoutineId } from './routines-catalog'
export { isRoutineId, type Routine, type RoutineId } from './routines-catalog'

// Schedule against the Space's local calendar. Skip missed periods rather than replaying a backlog.
export function nextRoutine(id: RoutineId, zone: string, after: Date): string {
  const timeZone = resolveZone(zone)
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(after)
  const part = (key: string) => Number(parts.find(p => p.type === key)?.value)
  const date = new Date(Date.UTC(part('year'), part('month') - 1, part('day')))
  const { days, hour } = routineTimes[id]
  for (let n = 0; n <= 7; n++) {
    if (days.includes(date.getUTCDay())) {
      const instant = zonedWallClockToInstant(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour, 0, 0, timeZone)
      if (instant > after) return instant.toISOString()
    }
    date.setUTCDate(date.getUTCDate() + 1)
  }
  throw new Error('Unable to find the next review time.')
}
