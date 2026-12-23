import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { getSpaceById, getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { listPublicOpenSlots } from './booking'
import { routeNotification } from '@/lib/notifications/router'
import { enqueue } from '@/lib/queue/outbox'
import { fail, ok, type ActionResult } from '@/lib/action-result'

type Watch = { id: string; service_id: string; profile_id: string }
type Watches = PromiseLike<{ data: Watch[] | null; error: unknown }> & {
  select(columns: string): Watches
  delete(): Watches
  upsert(row: Record<string, string>, opts: { onConflict: string }): Watches
  eq(column: string, value: string): Watches
  gt(column: string, value: string): Watches
  order(column: string, opts: { ascending: boolean }): Watches
  limit(n: number): Watches
}
function watches() {
  return (createAdminClient() as unknown as { from(table: 'booking_vacancy_alerts'): Watches }).from('booking_vacancy_alerts')
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const key = 'space_id,service_id,profile_id'

export async function vacancyTarget(serviceId: string, caller: string) {
  if (!uuid.test(serviceId)) return null
  const { data, error } = await createAdminClient().from('space_service_types')
    .select('space_id, name').eq('id', serviceId).eq('active', true).maybeSingle()
  if (!data || error) return null
  const space = await getSpaceById(data.space_id)
  if (!space || space.status !== 'active') return null
  const visible = await getVisibleSpaceBySlug(space.slug, caller)
  if (!visible || visible.id !== data.space_id) return null
  return { spaceId: visible.id, slug: visible.slug, name: data.name }
}

export async function myVacancyAlerts(spaceId: string) {
  try {
    const member = await getMyProfileId()
    if (!member) return []
    const { data, error } = await watches().select('service_id').eq('space_id', spaceId)
      .eq('profile_id', member).gt('expires_at', new Date().toISOString())
    return error || !data ? null : data.map(row => row.service_id)
  } catch { return null }
}

export async function setVacancyAlert(spaceId: string, serviceId: string, join: boolean): Promise<ActionResult> {
  const unavailable = 'We could not update this waitlist. Refresh and try again.'
  if (!uuid.test(spaceId) || !uuid.test(serviceId) || typeof join !== 'boolean') return fail(unavailable)
  try {
    const member = await getMyProfileId()
    if (!member) return fail('Sign in to manage your waitlist.')
    // Leaving remains possible even after access to a Space or service has ended.
    if (!join) {
      const { error } = await watches().delete().eq('space_id', spaceId).eq('profile_id', member).eq('service_id', serviceId)
      return error ? fail(unavailable) : ok()
    }
    if ((await vacancyTarget(serviceId, member))?.spaceId !== spaceId) return fail(unavailable)
    const { error } = await watches().upsert({
      space_id: spaceId, service_id: serviceId, profile_id: member,
      expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    }, { onConflict: key })
    return error ? fail(unavailable) : ok()
  } catch { return fail(unavailable) }
}

type Released = {
  id: string; starts_at: string; space_id: string
  service_type_id?: string | null; member_profile_id?: string | null
}

// Suggest only a genuinely available time. No new reservation, payment, email or push.
// A one-time invitation goes to the oldest eligible watchers. Checkout still locks the slot.
export async function offerReleasedTime(row: Released) {
  const service = row.service_type_id
  if (!service || !(Date.parse(row.starts_at) > Date.now())) return
  const { data, error } = await watches().select('id,service_id,profile_id')
    .eq('space_id', row.space_id).eq('service_id', service).gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: true }).limit(10)
  if (error || !data?.length) return
  const slots = await listPublicOpenSlots(row.space_id, service)
  if (!slots.some(slot => Date.parse(slot.startsAt) === Date.parse(row.starts_at))) return
  await Promise.allSettled(data.map(async watch => {
    if (watch.profile_id === row.member_profile_id) return
    const target = await vacancyTarget(service, watch.profile_id)
    if (target?.spaceId !== row.space_id) return
    await routeNotification('booking.vacancy', { profileId: watch.profile_id }, {
      serviceId: service, serviceName: target.name,
    }, { only: ['inapp'] }, {
      enqueueJob: async (kind, payload) => {
        const check = await watches().select('id').eq('id', watch.id)
          .eq('profile_id', watch.profile_id).gt('expires_at', new Date().toISOString())
        if (check.error || !check.data?.length) return
        await enqueue(kind, payload, { dedupeKey: 'booking_vacancy:' + watch.id })
        await watches().delete().eq('id', watch.id).eq('profile_id', watch.profile_id)
      },
    })
  }))
}
