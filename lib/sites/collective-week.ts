import { clock, type Hours } from './room-model'

export type Practitioner = { key: string; name: string; role: string; photo: string }
export type PracticeEditor = Practitioner & {
  hours: Hours; mine: boolean; linked: boolean; sync: boolean; handle: string | null
}
export type Editors = { manager: boolean; practices: PracticeEditor[] }
export type PracticeTimes = { starts: number[]; rooms: Record<number, string[]> }
export const lengths = [15, 30, 45, 60, 75, 90, 120, 180]
export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function businessHours(): Hours {
  return weekdays.map((_, day) => day === 0 ? null : [540, 1080])
}

export function validWeek(week: unknown): week is Hours {
  return Array.isArray(week) && week.length === 7 && week.every((pair, i) =>
    pair === null || (i !== 0 && Array.isArray(pair) && pair.length === 2 &&
      pair.every(Number.isInteger) && pair[0] >= 540 && pair[1] <= 1080 && pair[1] > pair[0]))
}
export function publishedWeek(value: unknown): Hours {
  if (value === undefined || value === null) return businessHours()
  return validWeek(value) ? value : weekdays.map(() => null)
}

export function practitioners(items: unknown): Practitioner[] {
  if (!Array.isArray(items)) return []
  const roster: Practitioner[] = []
  for (const item of items) {
    if (!item || typeof item.name !== 'string') continue
    const name = item.name.trim()
    if (!name || name.length > 110) continue
    const key = encodeURIComponent(name.normalize('NFC').toLowerCase())
    const photo = typeof item.photo === 'string' && /^(?:https:\/\/|\/(?!\/))/.test(item.photo) ? item.photo : ''
    roster.push({ key, name, role: typeof item.role === 'string' ? item.role : '', photo })
  }
  // Duplicate names are ambiguous. Never let two listings edit the same diary.
  return roster.filter(x => roster.filter(y => x.key === y.key).length === 1)
}

export function windowLabel(hours: Hours, day: number) {
  const bounds = hours[day]
  return bounds ? clock(bounds[0]) + ' – ' + clock(bounds[1]) : 'Closed'
}

export type BusyPeriod = { startMs: number; endMs: number }
export function startsForPractice(hours: Hours, day: number, minutes: number, midnight: number, now: number,
  blocked: BusyPeriod[], rooms: { name: string; times: number[] }[]): PracticeTimes {
  const result: PracticeTimes = { starts: [], rooms: {} }
  const bounds = publishedWeek(hours)[day]
  if (!bounds || !lengths.includes(minutes) || !Number.isFinite(midnight)) return result
  for (let t = Math.ceil(bounds[0] / 30) * 30; t + minutes <= bounds[1]; t += 30) {
    const start = midnight + t * 60000
    const end = start + minutes * 60000
    if (start <= now || blocked.some(b => start < b.endMs && b.startMs < end)) continue
    // Rental inventories have hourly lengths, starting every half hour.
    // For a 90-minute visit both overlapping hours must fit in the same room.
    const last = Math.min(1020, t + Math.max(0, Math.ceil((minutes - 60) / 30)) * 30)
    const open = rooms.filter(room => {
      for (let m = Math.min(t, 1020); m <= last; m += 30) if (!room.times.includes(m)) return false
      return true
    })
    if (!open.length) continue
    result.starts.push(t)
    result.rooms[t] = open.map(r => r.name)
  }
  return result
}
