import 'server-only'
import { z } from 'zod'
import { getCallerProfile } from '@/lib/auth'
import { expandPencilSeries, type SeriesMaster } from '@/lib/calendar/pencil-series'
import { escapeHtml } from '@/lib/email'
import { routeNotification } from '@/lib/notifications/router'
import { rateLimitOk } from '@/lib/rate-limit'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { readWebsitePublished } from '@/lib/spaces/website'
import { createAdminClient } from '@/lib/supabase/admin'
import { eventInstant } from '@/lib/time/zone'
import { publishedWebsiteSnapshot } from './editor/state'
import { appOrigin } from './host'
import { dateTime, money, roomPath, shiftDay, type Agenda, type Change, type PersonalCalendar, type Schedule } from './room-model'
import { isShearCollectiveSite } from './shear-collective'

const id = z.string().uuid()
const day = z.string().regex(/^\d{4}-\d\d-\d\d$/).refine(d =>
  Number.isFinite(Date.parse(d)) && shiftDay(d, 0) === d)
const minute = z.number().int().min(0).max(1439)
const duration = z.number().int().min(60).max(480).multipleOf(60)
const revision = z.number().int().positive()
const rate = z.number().int().min(100).max(1000000)
const buffer = z.number().int().min(0).max(120)
const input = z.discriminatedUnion('op', [
  z.object({ op: z.literal('feed'), provider: z.enum(['google','apple','outlook']), address: z.string().trim().min(12).max(4096).nullable() }),
  z.object({ op: z.literal('assign'), service: id, mode: z.enum(['turns','together']),
    rooms: z.array(id).max(32), people: z.array(id).min(1).max(20) }),
  z.object({ op: z.literal('hours'), revision: z.number().int().nonnegative(),
    hours: z.array(z.tuple([minute, z.number().int().min(1).max(1440)]).nullable()).length(7) }),
  z.object({ op: z.literal('away'), revision, day, minute, end: z.number().int().min(1).max(1440) }),
  z.object({ op: z.literal('return'), revision, a: z.string().datetime({ offset: true }), b: z.string().datetime({ offset: true }) }),
  z.object({ op: z.literal('list'), day: day.optional(), duration }),
  z.object({ op: z.literal('agenda') }),
  z.object({ op: z.literal('book'), room: id, day, minute, duration, price: z.number().int().positive(), revision,
    headcount: z.number().int().min(1).max(999).optional(), setup: z.string().trim().max(400).optional() }),
  z.object({ op: z.literal('cancel'), id }),
  z.object({ op: z.literal('approve'), id }),
  z.object({ op: z.literal('block'), room: id.nullable(), day, minute, duration: z.number().int().min(1).max(1440) }),
  z.object({ op: z.literal('rate'), handle: z.string().trim().min(1).max(80), day, remove: z.boolean() }),
  z.object({
    op: z.literal('save'), room: id.optional(), revision: revision.optional(), name: z.string().trim().min(1).max(65),
    mode: z.enum(['review', 'closed']), rate, memberRate: rate, before: buffer, after: buffer,
    hours: z.array(z.tuple([minute, z.number().int().min(60).max(1440)]).nullable()).length(7).nullable(),
  }),
])

type Db = ReturnType<typeof createAdminClient>
type Master = SeriesMaster & { time_zone: string; hold_expires_at: string | null; status: string }
type Notice = Change & { renter: string | null; room: string; starts: string; ends: string; price: number }
type Rpc = {
  rpc(name: 'room_rental_action' | 'booking_calendar_action', args: Record<string, unknown>): Promise<{
    data: unknown; error: { message: string; code: string } | null
  }>
}

// Expand from authoritative calendar rows, including skipped dates. Cover every possible
// approval date, even if the browser did not send a day. Never expose the reasons for busy time.
async function repeatingBlocks(db: Db, spaceId: string) {
  const { data, error } = await db.from('space_calendar_entries')
    .select('starts_at,ends_at,recurrence_rule,exception_dates,time_zone,status,hold_expires_at')
    .eq('space_id', spaceId).eq('blocks_time', true).is('removed_at', null)
    .is('published_event_id', null).not('recurrence_rule', 'is', null).limit(1000)
  if (error || !data || data.length >= 1000) throw new Error('Calendar unavailable')
  const today = new Date().toISOString().slice(0, 10)
  const range = { fromDay: shiftDay(today, -2), toDay: shiftDay(today, 94) }
  return (data as unknown as Master[]).flatMap(row => {
    if (row.status === 'cancelled' || (row.hold_expires_at && Date.parse(row.hold_expires_at) <= Date.now())) return []
    return expandPencilSeries(row, range).map(occurrence => {
      const a = eventInstant(occurrence.starts_at, row.time_zone)
      const b = eventInstant(occurrence.ends_at, row.time_zone)
      if (!a || !b) throw new Error('Missing calendar time')
      return { a: a.toISOString(), b: b.toISOString() }
    })
  })
}

async function sendNotices(db: Db, owner: string | null, receipt: Notice) {
  if (!receipt.renter || !receipt.status) return
  const status = receipt.status === 'requested' ? 'On hold' : receipt.status === 'confirmed' ? 'Confirmed' : 'Cancelled'
  const subject = 'Shear Karma · ' + status
  const link = appOrigin() + roomPath
  const lines = [
    receipt.room + ' · ' + status,
    dateTime(receipt.starts) + ' – ' + dateTime(receipt.ends) + ' Pacific',
    ...(receipt.status === 'cancelled' ? [] : [money(receipt.price) + ' · Payment handled separately.']),
    ...(receipt.status === 'requested' && receipt.expires
      ? ['Staff must confirm this request by ' + dateTime(receipt.expires) + ' Pacific.'] : []),
  ]
  const recipients = new Set(owner ? [receipt.renter, owner] : [receipt.renter])
  await Promise.all(Array.from(recipients, async profileId => {
    const { data, error } = await db.from('profiles').select('auth_user_id').eq('id', profileId).maybeSingle()
    const profile = data as { auth_user_id: string | null } | null
    if (error || !profile?.auth_user_id) throw new Error('No account')
    const account = await db.auth.admin.getUserById(profile.auth_user_id)
    const email = account.data.user?.email
    if (!email || !account.data.user?.email_confirmed_at) return
    await routeNotification('booking.room', { profileId, email }, { email: {
      to: email, subject, text: [...lines, link].join('\n'),
      html: lines.map(line => '<p>' + escapeHtml(line) + '</p>').join('') +
        '<p><a href="' + escapeHtml(link) + '">Manage reservations</a></p>',
    } })
  }))
}

type Result = { error: string } | { data: Schedule | Agenda | Change }
export async function runRoomRequest(raw: unknown, publicView: boolean): Promise<Result> {
  const parsed = input.safeParse(raw)
  if (!parsed.success) return { error: 'Check the date, time and required fields.' }
  const action = parsed.data
  const { op } = action
  if (publicView && op !== 'list') return { error: 'Sign in to manage reservations.' }
  const person = publicView ? null : await getCallerProfile()
  if (!publicView && !person) return { error: 'Sign in again to continue.' }
  const space = await getVisibleSpaceBySlug('shearkarma', person?.id ?? null)
  if (!space || !readWebsitePublished(space.preferences) ||
      !isShearCollectiveSite(space.slug, publishedWebsiteSnapshot(space.preferences))) {
    return { error: 'Room reservations are currently unavailable.' }
  }
  const caps = person ? await getSpaceCapabilities(space, person.id) : null
  const manager = !!caps?.canManageMembers
  const admin = manager && !!caps?.canEditProfile
  if (!manager && !['list', 'agenda', 'book', 'cancel', 'hours', 'away', 'return', 'feed'].includes(op)) return { error: 'Staff access required.' }
  if (op === 'book' && person && !await rateLimitOk('room_reserve', person.id, 12, '1 h')) {
    return { error: 'Too many requests. Please try again later.' }
  }
  const db = createAdminClient()
  const calendar = (p_input: Record<string, unknown>) =>
    (db as unknown as Rpc).rpc('booking_calendar_action', {
      p_space: space.id, p_actor: person?.id, p_admin: admin, p_input,
    })
  if (op === 'feed' && person) {
    if (action.address !== null) {
      const { envFlag } = await import('@/lib/env/string')
      if (!envFlag('PRACTITIONER_CALENDAR_FEEDS_ENABLED') || !envFlag('CALENDAR_SYNC_CRON_ENABLED')) {
        return { error: 'Personal calendar connections are currently paused.' }
      }
      const allowed = await calendar({ op: 'read' })
      if (allowed.error || !(allowed.data as PersonalCalendar | null)?.practitioner ||
         !await rateLimitOk('person_calendar', person.id, 10, '1 h')) return { error: 'Cannot connect this calendar right now.' }
    }
    const { editPersonalFeed } = await import('@/lib/calendar-sync/practitioner-sync')
    const saved = await editPersonalFeed(db, space.id, person.id, 'America/Los_Angeles', action.provider, action.address)
    return saved ? { data: { ok: true } } : { error: 'Could not verify the calendar. Check its read-only export link.' }
  }
  if (op === 'assign' || op === 'hours' || op === 'away' || op === 'return') {
    if (op === 'assign' && !admin) return { error: 'Service manager access required.' }
    if (op === 'away' && action.end <= action.minute) return { error: 'Choose an end time after the start.' }
    const { error } = await calendar(action)
    if (error?.message === 'unassigned appointments') return { error: 'Review this service’s existing appointments before assigning rooms.' }
    if (error?.message === 'changed') return { error: 'Check for an existing appointment, time away or a change to your calendar.' }
    if (error) return { error: 'Could not save this schedule. Check your times and permissions.' }
    return { data: { ok: true } }
  }
  const busy = ['list', 'book', 'approve'].includes(op) ? await repeatingBlocks(db, space.id) : []
  const { data, error } = await (db as unknown as Rpc).rpc('room_rental_action', {
    p_space: space.id, p_person: person?.id ?? null, p_manager: manager, p_input: action, p_busy: busy,
  })
  if (error) {
    if (error.message === 'request limit') return { error: 'You already have three pending requests. Cancel one or wait for staff to review them.' }
    if (error.code === '23P01' || error.message === 'changed') return { error: 'That time, rate or reservation changed. Check the updated calendar.' }
    if (error.message === 'invalid practitioner') return { error: 'Check the Frequency handle and end date.' }
    if (error.message === 'hours invalid') return { error: 'Each open day needs at least one hour between opening and closing.' }
    if (error.code === '23505') return { error: 'Choose a different room name.' }
    if (error.message.startsWith('bad ')) return { error: 'Choose a valid date and time.' }
    console.error('Room reservation unavailable')
    return { error: 'Could not check the calendar. Please try again.' }
  }
  if (op === 'list') return { data: data as Schedule }
  if (op === 'agenda') {
    // roomStaff is derived here, never forwarded from the client.
    const personal = await calendar({ op: 'read', roomStaff: manager })
    if (personal.error) return { error: 'Could not read the practitioner calendar.' }
    const profile = personal.data as Partial<PersonalCalendar> | null
    return { data: { ...(data as Agenda), ...(profile?.revision !== undefined ? { personal: profile as PersonalCalendar } : {}) } }
  }
  const result = data as Notice
  if (result.renter) {
    await sendNotices(db, space.ownerProfileId, result).catch(() => console.error('Room notification unavailable'))
  }
  return { data: { ok: true, status: result.status, expires: result.expires } }
}
