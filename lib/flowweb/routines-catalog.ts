export const routineTimes = {
  today: { days: [1, 2, 3, 4, 5], hour: 9, label: 'Weekdays at 9 am' },
  'local-pulse': { days: [1], hour: 8, label: 'Mondays at 8 am' },
  'site-improvement': { days: [5], hour: 12, label: 'Fridays at noon' },
}
export type RoutineId = keyof typeof routineTimes
export function isRoutineId(value: unknown): value is RoutineId {
  return typeof value === 'string' && Object.hasOwn(routineTimes, value)
}
export type Routine = {
  id: RoutineId
  enabled: boolean
  revision: string
  due: string
  zone: string
  report: { title: string; lines: string[]; at: string } | null
  issue: string | null
}
