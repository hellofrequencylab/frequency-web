import 'server-only'
import { z } from 'zod'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getVisibleSpaceBySlug, patchSpacePreferences } from '@/lib/spaces/store'
import { readWebsitePublished } from '@/lib/spaces/website'
import { submitContactForm } from '@/app/(main)/spaces/[slug]/contact-form-actions'
import { readCalendarBlocks, readPublicBookingSetup } from '@/lib/spaces/booking'
import { createAdminClient } from '@/lib/supabase/admin'
import { dayInZone, eventInstant } from '@/lib/time/zone'
import { publishedWebsiteSnapshot } from './editor/state'
import { isShearCollectiveSite } from './shear-collective'
import { runRoomRequest } from './room-reservations'
import { shiftDay, zone, clock } from './room-model'
import { practices, practicePrice, roomRules, type PracticeDay, practitioners, publishedWeek, startsForPractice, validWeek, type BusyPeriod, type Editors } from './collective-week'

const key = z.string().min(1).max(480)
const visit = {
  kind:z.number().int().min(0).max(practices.length-1), day:z.string().regex(/^\d{4}-\d\d-\d\d$/), minutes:z.number().int(),
}
const input = z.discriminatedUnion('op', [
  z.object({ op:z.literal('day'), ...visit }),
  z.object({ op:z.literal('request'), ...visit, key, minute:z.number().int().min(540).max(1050),
    room:z.string().min(1).max(65), name:z.string().trim().min(1).max(100), email:z.string().trim().email().max(254), company:z.string().max(200) }),
  z.object({ op:z.literal('rules'), key, rules:z.array(z.array(z.string().min(1).max(65)).max(2)).length(practices.length) }),

  z.object({ op: z.literal('editors') }),
  z.object({ op: z.literal('link'), key, handle: z.string().trim().max(90), previous: z.string().nullable() }),
  z.object({ op: z.literal('week'), key, hours: z.unknown(), sync: z.boolean().optional() }),
])
type Result = { visit:PracticeDay } | { sent:true } | { error: string } | { editors: Editors } | { saved: true }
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
const assignments = (key:string) => 'practiceRooms_' + key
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
  if (owned.error || !owned.data || owned.data.length >= 50) throw Error('Check connected Spaces')
  // No other active Space left (archived or transferred) means nothing more to block.
  if (!owned.data.length) return busy
  const blocks = await Promise.all(owned.data.map(s => readCalendarBlocks(s.id, from, true)))
  return [...busy, ...blocks.flat()]
}

export async function practiceRequest(raw: unknown): Promise<Result> {
  const parsed = input.safeParse(raw)
  if (!parsed.success) return { error: 'Check the requested schedule.' }
  const request = parsed.data
  const actor = ['day','request'].includes(request.op) ? null : await getCallerProfile()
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
  if (request.op==='day'||request.op==='request'){
    const { day,minutes,kind }=request
    const today=dayInZone(new Date(),zone)
    if(!practices[kind].durations.includes(minutes)||day<today||day>shiftDay(today,90)||
       !Number.isFinite(Date.parse(day))||day!==shiftDay(day,0))return {error:'Check the date and duration.'}
    const midnight=eventInstant(day+'T00:00:00Z',zone)
    const weekday=new Date(day+'T12:00:00Z').getUTCDay()
    if(!midnight||!roster.length||roster.length>30)return {error:'The schedule is unavailable.'}
    const people=roster.map(person=>({person,ids:roomRules(person,prefs[assignments(person.key)])[kind]}))
      .filter(({ids})=>ids.length>0)
    const [schedule,setup,calendars]=await Promise.all([
      runRoomRequest({op:'list',day,duration:60},true),
      kind===1||kind===2?readPublicBookingSetup(site.id):Promise.resolve({services:[]}),
      Promise.all(people.map(async({person})=>{
        const owner=idOf(prefs[binding(person.key)])
        // One person's unreadable diary hides only that person's times, never the whole calendar.
        return owner?conflicts(db,site.id,owner,day,prefs[calendar(person.key,owner)]===true).catch(()=>null):[]
      })),
    ])
    if(!('data' in schedule)||!('rooms' in schedule.data))return {error:'Please try the calendar again.'}
    const rooms=schedule.data.rooms.filter(r=>r.mode==='review')
    const visit:PracticeDay={keys:people.map(({person})=>person.key),starts:{},cents:practicePrice(setup.services,kind,minutes)}
    const now=Date.now()
    people.forEach(({person,ids},index)=>{
      const busy=calendars[index]
      if(!busy)return
      const hours=publishedWeek(prefs[week(person.key)])
      for(const [rank,id] of ids.entries()){
        const room=rooms.find(r=>r.name===id)
        if(!room)continue
        const dates=startsForPractice(hours,weekday,minutes,midnight.getTime(),now,busy,[room])
        for(const time of dates.starts){
          const candidates=visit.starts[time]??=[]
          if(candidates.some(c=>c.key===person.key))continue
          candidates.push({key:person.key,room:room.name,alternate:rank>0})
        }
      }
    })
    for(const candidates of Object.values(visit.starts))candidates.sort((a,b)=>Number(a.alternate)-Number(b.alternate))
    if(request.op==='day')return {visit}
    const practitioner=people.find(p=>p.person.key===request.key)?.person
    const selected=visit.starts[request.minute]?.find(p=>p.key===request.key)
    if(!practitioner||!selected||selected.room!==request.room)return {error:'That session changed. Please check the calendar again.'}
    const result=await submitContactForm({slug:site.slug,name:request.name,email:request.email,
      company:request.company,phone:'',optIn:false,
      message:[practices[kind].name+' request with '+practitioner.name,
        day+' · '+clock(request.minute)+' – '+clock(request.minute+minutes)+' Pacific',
        'Assigned room · '+selected.room,'Please confirm the room, time and price. No payment taken.'].join('\n')})
    return result.ok?{sent:true}:{error:result.error}
  }
  const target = request.op !== 'editors' ? roster.find(p => p.key === request.key) : null
  if (request.op !== 'editors' && !target) return { error: 'Refresh the practitioner list.' }
  const profile = target && idOf(prefs[binding(target.key)])
  if (!actor) return { error: 'Sign in to edit your schedule.' }
  const caps = await getSpaceCapabilities(site, actor.id)
  const manager = !!(caps.canManageMembers && caps.canEditProfile)
  if (request.op === 'editors') {
    const own = roster.filter(p => manager || idOf(prefs[binding(p.key)]) === actor.id)
    const ids = own.flatMap(p => { const id = idOf(prefs[binding(p.key)]); return id ? [id] : [] })
    const accounts = ids.length ? await db.from('profiles').select('id,handle').in('id',ids) : {data:[],error:null}
    if (accounts.error) throw Error('Could not load profiles')
    const inventory=manager?await runRoomRequest({op:'list',duration:60},true):null
    const rooms=inventory&&'data' in inventory&&'rooms' in inventory.data?inventory.data.rooms.filter(r=>r.mode==='review').map(r=>r.name):[]
    return { editors: { manager, rooms, practices: own.map(p => {
      const id = idOf(prefs[binding(p.key)])
      return { ...p, rules:roomRules(p,prefs[assignments(p.key)]), hours: publishedWeek(prefs[week(p.key)]), mine: id === actor.id, linked: !!id,
        sync: id === actor.id && prefs[calendar(p.key,actor.id)] === true,
        handle: accounts.data?.find(a => a.id === id)?.handle ?? null }
    }) } }
  }
  if (!target) return { error:'Select a practitioner.' }
  const patch: Record<string, unknown> = {}
  if(request.op==='rules'&&manager){
    const schedule=await runRoomRequest({op:'list',duration:60},true)
    if(!('data' in schedule)||!('rooms' in schedule.data))return {error:'Could not verify the room inventory.'}
    const names=new Set(schedule.data.rooms.filter(r=>r.mode==='review').map(r=>r.name))
    if(request.rules.some(pair=>new Set(pair).size!==pair.length||pair.some(r=>!names.has(r))))return {error:'Choose distinct, open rooms for each practice.'}
    patch[assignments(target.key)]=request.rules
  } else if (request.op === 'link' && manager) {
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
