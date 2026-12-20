import 'server-only'
import { z } from 'zod'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getVisibleSpaceBySlug, patchSpacePreferences } from '@/lib/spaces/store'
import { readWebsitePublished } from '@/lib/spaces/website'
import { readCalendarBlocks } from '@/lib/spaces/booking'
import { createAdminClient } from '@/lib/supabase/admin'
import { dayInZone, eventInstant } from '@/lib/time/zone'
import { publishedWebsiteSnapshot } from './editor/state'
import { isShearCollectiveSite } from './shear-collective'
import { runRoomRequest } from './room-reservations'
import { shiftDay, zone } from './room-model'
import { practitioners, publishedWeek, startsForPractice, validWeek, lengths, type BusyPeriod, type Editors, type PracticeTimes } from './collective-week'

const key = z.string().min(1).max(480)
const input = z.discriminatedUnion('op', [
  z.object({ op: z.literal('times'), key, day: z.string().regex(/^\d{4}-\d\d-\d\d$/), minutes: z.number().int() }),
  z.object({ op: z.literal('editors') }),
  z.object({ op: z.literal('link'), key, handle: z.string().trim().max(90), previous: z.string().nullable() }),
  z.object({ op: z.literal('week'), key, hours: z.unknown(), sync: z.boolean().optional() }),
])
type Result = { error: string } | { editors: Editors } | { times: PracticeTimes } | { saved: true }
type Db = ReturnType<typeof createAdminClient>
// The generated Supabase snapshot predates room reservations and host_profile_id.
type CalendarRead<T> = {
  select(columns: string): CalendarRead<T>
  eq(column: string, value: string): CalendarRead<T>
  in(column: string, values: string[]): CalendarRead<T>
  lt(column: string, value: string): CalendarRead<T>
  gt(column: string, value: string): CalendarRead<T>
  limit(n: number): PromiseLike<{ data: T[] | null; error: unknown }>
}
type AvailabilityDb = {
  from(table:'space_bookings'): CalendarRead<{starts_at:string; ends_at:string}>
  from(table:'space_room_reservations'): CalendarRead<{occupied_from:string; occupied_to:string; expires_at:string|null}>
}

// A link grants only the ability to set this listing's hours. It confers no Space or member role.
const binding = (key: string) => 'practiceProfile_' + key
const week = (key: string) => 'practiceWeek_' + key
const calendar = (key: string, id: string) => 'practiceCalendar_' + key + '_' + id
const idOf = (value: unknown) => z.string().uuid().safeParse(value).data ?? null

async function conflicts(db: Db, space: string, owner: string, day: string, sync: boolean): Promise<BusyPeriod[]> {
  const parts = eventInstant(day + 'T00:00:00Z', zone)
  if (!parts) throw Error('Invalid day')
  const from = parts.toISOString()
  const until = new Date(parts.getTime() + 86400000).toISOString()
  const availability = db as unknown as AvailabilityDb
  const rows = await availability.from('space_bookings').select('starts_at,ends_at')
    .eq('host_profile_id', owner).in('status', ['confirmed','pending'])
    .gt('ends_at', from).lt('starts_at', until).limit(500)
  const rentals = await availability.from('space_room_reservations').select('occupied_from,occupied_to,expires_at')
    .eq('renter_id', owner).in('state',['requested','confirmed'])
    .gt('occupied_to', from).lt('occupied_from', until).limit(500)
  if (rows.error || rentals.error || !rows.data || !rentals.data || rows.data.length >= 500 || rentals.data.length >= 500) {
    throw Error('Schedule unavailable')
  }
  const busy = rows.data.map(row => ({ startMs: Date.parse(row.starts_at), endMs: Date.parse(row.ends_at) }))
  for (const row of rentals.data) {
    if (!row.expires_at || Date.parse(row.expires_at) > Date.now()) busy.push({
      startMs: Date.parse(row.occupied_from), endMs: Date.parse(row.occupied_to),
    })
  }
  if (!sync) return busy
  // Only the linked person can enable this. Source IDs are derived on the server.
  const owned = await db.from('spaces').select('id').eq('owner_profile_id',owner)
    .eq('status','active').neq('id',space).limit(50)
  if (owned.error || !owned.data?.length || owned.data.length >= 50) throw Error('Check connected Spaces')
  const blocks = await Promise.all(owned.data.map(s => readCalendarBlocks(s.id, from, true)))
  return [...busy, ...blocks.flat()]
}

export async function practiceRequest(raw: unknown): Promise<Result> {
  const parsed = input.safeParse(raw)
  if (!parsed.success) return { error: 'Check the requested schedule.' }
  const request = parsed.data
  const actor = request.op === 'times' ? null : await getCallerProfile()
  const site = await getVisibleSpaceBySlug('shearkarma', actor?.id ?? null)
  const snapshot = site && publishedWebsiteSnapshot(site.preferences)
  if (!site || !snapshot || !readWebsitePublished(site.preferences) || !isShearCollectiveSite(site.slug, snapshot)) {
    return { error: 'This calendar is unavailable.' }
  }
  const people = snapshot.pages.find(p => p.slug === 'practitioners')?.doc.content
    .find(b => b.type === 'RolePeople' && b.props.id === 'hc-practitioners-1')
  const roster = practitioners(people?.props.items)
  const prefs = site.preferences as Record<string, unknown>
  const db = createAdminClient()
  const target = request.op !== 'editors' ? roster.find(p => p.key === request.key) : null
  if (request.op !== 'editors' && !target) return { error: 'Refresh the practitioner list.' }
  const profile = target && idOf(prefs[binding(target.key)])
  if (request.op === 'times' && target) {
    const today = dayInZone(new Date(), zone)
    const { day, minutes } = request
    if (!lengths.includes(minutes) || day < today || day > shiftDay(today,90) ||
        !Number.isFinite(Date.parse(day)) || day !== shiftDay(day,0)) return { error: 'Choose a date in the next 90 days.' }
    const hours = publishedWeek(prefs[week(target.key)])
    const wd = new Date(day + 'T12:00:00Z').getUTCDay()
    if (!hours[wd]) return { times: { starts: [], rooms: {} } }
    const start = eventInstant(day + 'T00:00:00Z', zone)
    const [schedule, busy] = await Promise.all([
      runRoomRequest({ op:'list', day, duration:60 }, true),
      profile ? conflicts(db, site.id, profile, day, prefs[calendar(target.key,profile)] === true) : [],
    ])
    if (!start || !('data' in schedule) || !('rooms' in schedule.data)) return { error: 'Please try the calendar again.' }
    return { times: startsForPractice(hours,wd,minutes,start.getTime(),Date.now(),busy,
      schedule.data.rooms.filter(r => r.mode === 'review')) }
  }
  if (!actor) return { error: 'Sign in to edit your schedule.' }
  const caps = await getSpaceCapabilities(site, actor.id)
  const manager = !!(caps.canManageMembers && caps.canEditProfile)
  if (request.op === 'editors') {
    const own = roster.filter(p => manager || idOf(prefs[binding(p.key)]) === actor.id)
    const ids = own.flatMap(p => { const id = idOf(prefs[binding(p.key)]); return id ? [id] : [] })
    const accounts = ids.length ? await db.from('profiles').select('id,handle').in('id',ids) : {data:[],error:null}
    if (accounts.error) throw Error('Could not load profiles')
    return { editors: { manager, practices: own.map(p => {
      const id = idOf(prefs[binding(p.key)])
      return { ...p, hours: publishedWeek(prefs[week(p.key)]), mine: id === actor.id, linked: !!id,
        sync: id === actor.id && prefs[calendar(p.key,actor.id)] === true,
        handle: accounts.data?.find(a => a.id === id)?.handle ?? null }
    }) } }
  }
  if (!target) return { error:'Select a practitioner.' }
  const patch: Record<string, unknown> = {}
  if (request.op === 'link' && manager) {
    const old = profile ? await db.from('profiles').select('handle').eq('id',profile).maybeSingle() : null
    if (old?.error || (old?.data?.handle ?? null) !== request.previous) return { error:'This link changed. Refresh and try again.' }
    const handle = request.handle.replace(/^@/, '').toLowerCase()
    if (request.handle && !handle) return { error:'Check the Frequency handle.' }
    if (handle) {
      const account = await db.from('profiles').select('id').eq('handle',handle).eq('is_active',true)
        .eq('is_system',false).not('auth_user_id','is',null).maybeSingle()
      const id = account.data?.id
      if (!id || account.error) return { error:'Check the active Frequency handle.' }
      if (roster.some(p => p.key !== target.key && prefs[binding(p.key)] === id)) return {error:'That account is already linked.'}
      patch[binding(target.key)] = id
    } else patch[binding(target.key)] = null
    if (profile) patch[calendar(target.key,profile)] = null
  } else if (request.op === 'week' && (manager || profile === actor.id)) {
    if (!validWeek(request.hours)) return { error:'Use 9 am to 6 pm Monday through Saturday, or close a day.' }
    patch[week(target.key)] = request.hours
    if (request.sync !== undefined) {
      if (profile !== actor.id) return { error:'Only the practitioner can connect their calendar.' }
      if (request.sync) {
        const spaces = await db.from('spaces').select('id').eq('owner_profile_id',actor.id)
          .eq('status','active').neq('id',site.id).limit(1)
        if (!spaces.data?.length || spaces.error) return { error:'No active Frequency Space found on your account. Use weekly hours instead.' }
      }
      patch[calendar(target.key,actor.id)] = request.sync || null
    }
  } else return { error:'Only the linked practitioner or a manager can update these hours.' }
  // Preferences contain published hours and ownership references only. No busy rows, feeds or contact data.
  return await patchSpacePreferences(site.id, patch) ? { saved: true } : { error:'Could not save the schedule.' }
}
