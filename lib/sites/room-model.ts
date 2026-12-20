export { formatPriceCents as money } from '@/lib/commerce/types'
import { HOME_TZ } from '@/lib/time/home-zone'

export const roomPath = '/spaces/shearkarma/rooms'
export const zone = HOME_TZ
export type Hours = ([number, number] | null)[]
export type Room = {
  id: string
  name: string
  main: boolean
  mode: 'review' | 'closed'
  revision: number
  hours: Hours | null
  before: number
  after: number
  rate: number
  memberRate: number
  member: boolean
  price: number | null
  times: number[]
}
export type Schedule = { today: string; day: string; rooms: Room[] }
export type Visit = {
  id: string
  name: string
  status: 'requested' | 'confirmed' | 'blocked'
  starts: string
  ends: string
  expires: string | null
  member: boolean
  price: number | null
  own: boolean
  guest: string | null
  headcount?: number | null
  setup?: string | null
}
export type PersonalCalendar = {
  practitioner?: boolean
  feeds?: { provider: 'google' | 'apple' | 'outlook'; checked: string; failed: boolean }[]
  revision: number
  hours: Hours | null
  away: { a: string; b: string }[]
  sessions: { mine?: boolean; id: string; name: string | null; room: string; people: string[]; a: string; b: string; status: 'pending' | 'confirmed' }[]
  practitioners?: { id: string; name: string; ready: boolean }[]
  services?: { id: string; name: string; mode: 'turns' | 'together' | null; people: string[]; rooms: string[] | null }[]
}
export type Agenda = {
  personal?: PersonalCalendar
  manager: boolean
  items: Visit[]
  members?: { handle: string; until: string }[]
}
export type Change = { ok: true; status?: 'requested' | 'confirmed' | 'cancelled'; expires?: string | null }
export type Selection = { day?: string; duration: number; room?: string; minute?: number }
export function shiftDay(day: string, delta: number) {
  const date = new Date(day + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}
export function dateTime(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}
export function clock(n: number) {
  const hour = Math.floor(n / 60) % 24
  return (hour % 12 || 12) + ':' + String(n % 60).padStart(2, '0') + (hour < 12 ? ' am' : ' pm')
}
export function selectionFrom(query: Record<string, string | string[] | undefined>, today: string): Selection {
  const { day, room, minute, duration } = query
  const validDay = typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && day === shiftDay(day, 0) && day >= today && day <= shiftDay(today, 90)
  return {
    room: typeof room === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(room) ? room : undefined,
    day: validDay ? day : undefined,
    minute: validDay && typeof minute === 'string' && /^\d{1,4}$/.test(minute) &&
      +minute % 30 === 0 && +minute < 1440 ? +minute : undefined,
    duration: typeof duration === 'string' && /^(60|120|180|240|300|360|420|480)$/.test(duration) ? +duration : 60,
  }
}
export function selectionUrl(choice: Selection) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(choice)) {
    if (value !== undefined) query.set(key, String(value))
  }
  return roomPath + '?' + query.toString()
}

// Navigation reflects the caller's server-issued capabilities. The URL can select
// a visible page, never change the role. No role simulation ships with the app.
export function roomPages(agenda: Agenda | null) {
  const manager = agenda?.manager === true
  const data = agenda?.personal
  const editsServices = manager && !!data?.services && !!data.practitioners
  const practitioner = !!data && (data.practitioner ?? !manager)
  const pages = [
    ...(manager ? [
      ['requests','Requests','Review room holds before they expire.'],
      ['calendar','Room calendar','Sessions, rentals and closures for the Collective.'],
      ['rooms','Rooms & rates','Set weekly opening hours, setup time and room closures.'],
      ['rates','Member rates','Verify a discounted rate for an existing Frequency profile.'],
    ] : []),
    ...(editsServices ? [['services','Services','Pair each service with eligible practitioners and compatible rooms.']] : []),
    ...(practitioner ? [
      ['schedule','My schedule','Your assigned sessions and room rentals.'],
      ['hours','Working hours','Set weekly availability and time away in Pacific time.'],
      ['connections','Calendars','Only you can manage your personal calendar connections.'],
    ] : []),
    ['rent','Rent a room','Choose a date, a length and a room. Staff review each hold.'],
    ['reservations','My bookings','Your room requests, rentals and sessions.'],
  ]
  return {
    role: editsServices ? 'Admin' : manager ? 'Staff' : practitioner ? 'Practitioner' : 'Client',
    pages, practitioner, editsServices,
  }
}
